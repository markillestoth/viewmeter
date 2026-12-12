import { describe, expect, it } from 'vitest';
import { DEG_TO_RAD, RAD_TO_DEG, normalizeHeadingDeg } from '@viewmeter/core/geo';
import {
  computeSegmentUncertainties,
  scoreBestNeighbour,
} from '@viewmeter/core/uncertainty';
import { DEFAULT_SETTINGS } from '@viewmeter/core/settings';
import type { EnuPoint, PanoRecord, Point, Segment } from '@viewmeter/core/types';

function obsAngles(cam: EnuPoint, target: EnuPoint) {
  const de = target.e - cam.e;
  const dn = target.n - cam.n;
  const dz = target.z - cam.z;
  return {
    heading: normalizeHeadingDeg(Math.atan2(de, dn) * RAD_TO_DEG),
    pitch: Math.atan2(dz, Math.hypot(de, dn)) * RAD_TO_DEG,
  };
}

describe('uncertainty & neighbour scoring', () => {
  const p1: PanoRecord = {
    panoId: 'P1',
    latLng: { lat: 37.78, lng: -122.42 },
    enu: { e: -6, n: 0, z: 0 },
    imageDate: '2025-05',
    copyright: '© Google',
    isGoogle: true,
    links: [],
  };
  const p2: PanoRecord = {
    panoId: 'P2',
    latLng: { lat: 37.78, lng: -122.4198 },
    enu: { e: 6, n: 0, z: 0 },
    imageDate: '2025-05',
    copyright: '© Google',
    isGoogle: true,
    links: [],
  };

  it('produces deterministic Monte Carlo uncertainty for triangulated and ground segments', () => {
    const aPos: EnuPoint = { e: -5, n: 15, z: -2.5 };
    const bPos: EnuPoint = { e: 5, n: 15, z: -2.5 };

    const a1 = obsAngles(p1.enu, aPos);
    const a2 = obsAngles(p2.enu, aPos);
    const b1 = obsAngles(p1.enu, bPos);
    const b2 = obsAngles(p2.enu, bPos);

    const triPoints: Point[] = [
      {
        id: 'A',
        label: 'A',
        color: '#38bdf8',
        onGround: true,
        observations: [
          { panoId: 'P1', ...a1, sigmaDeg: 0.08, createdAt: 1 },
          { panoId: 'P2', ...a2, sigmaDeg: 0.08, createdAt: 2 },
        ],
        estimate: { enu: aPos, method: 'triangulated', quality: 'good', warnings: [] },
      },
      {
        id: 'B',
        label: 'B',
        color: '#34d399',
        onGround: true,
        observations: [
          { panoId: 'P1', ...b1, sigmaDeg: 0.08, createdAt: 3 },
          { panoId: 'P2', ...b2, sigmaDeg: 0.08, createdAt: 4 },
        ],
        estimate: { enu: bPos, method: 'triangulated', quality: 'good', warnings: [] },
      },
    ];
    const segs: Segment[] = [{ id: 'S1', a: 'A', b: 'B', mode: 'horizontal' }];
    const panos = { P1: p1, P2: p2 };

    const r1 = computeSegmentUncertainties(
      panos,
      triPoints,
      segs,
      { value: 2.5, source: 'calibrated', samples: [2.5] },
      DEFAULT_SETTINGS,
      42
    );
    const r2 = computeSegmentUncertainties(
      panos,
      triPoints,
      segs,
      { value: 2.5, source: 'calibrated', samples: [2.5] },
      DEFAULT_SETTINGS,
      42
    );
    expect(r1).toEqual(r2);
    expect(r1.S1.lengthHorizontal).toBeCloseTo(10, 0);
    expect(r1.S1.sigmaHorizontal).toBeGreaterThan(0.05);
    expect(r1.S1.sigmaHorizontal).toBeLessThan(1.0);

    // Ground-mode uncertainty shrinks after camera height calibration
    const groundPoints: Point[] = [
      {
        ...triPoints[0],
        observations: [triPoints[0].observations[0]],
        estimate: { enu: aPos, method: 'ground', quality: 'fair', warnings: [] },
      },
      {
        ...triPoints[1],
        observations: [triPoints[1].observations[0]],
        estimate: { enu: bPos, method: 'ground', quality: 'fair', warnings: [] },
      },
    ];
    const uncal = computeSegmentUncertainties(
      panos,
      groundPoints,
      segs,
      { value: 2.5, source: 'default', samples: [] },
      DEFAULT_SETTINGS,
      42
    );
    const cal = computeSegmentUncertainties(
      panos,
      groundPoints,
      segs,
      { value: 2.5, source: 'calibrated', samples: [2.5] },
      DEFAULT_SETTINGS,
      42
    );
    expect(cal.S1.sigmaHorizontal).toBeLessThan(uncal.S1.sigmaHorizontal);
  });

  it('scores neighbouring panoramas preferring 25-70 deg angle and matching image date', () => {
    const firstCam: EnuPoint = { e: 0, n: 0, z: 0 };
    // Looking due north at ~15m depth -> target at (0, 15, -2.5)
    const candidates: PanoRecord[] = [
      {
        panoId: 'NARROW',
        latLng: { lat: 0, lng: 0 },
        enu: { e: 1.5, n: 0, z: 0 },
        imageDate: '2025-05',
        isGoogle: true,
        links: [],
      },
      {
        panoId: 'IDEAL_SAME_DATE',
        latLng: { lat: 0, lng: 0 },
        enu: { e: 12, n: 0, z: 0 },
        imageDate: '2025-05',
        isGoogle: true,
        links: [],
      },
      {
        panoId: 'DIFF_DATE',
        latLng: { lat: 0, lng: 0 },
        enu: { e: 13, n: 0, z: 0 },
        imageDate: '2021-01',
        isGoogle: true,
        links: [],
      },
    ];
    const best = scoreBestNeighbour(
      firstCam,
      0,
      -9.46,
      15,
      new Set(['P_FIRST']),
      '2025-05',
      candidates
    );
    expect(best).not.toBeNull();
    expect(best!.panoId).toBe('IDEAL_SAME_DATE');
    expect(best!.sameDate).toBe(true);
    expect(best!.angleDeg).toBeGreaterThan(25);
    expect(best!.angleDeg).toBeLessThan(70);
  });

  it('computes honest uncertainty for a 1-view vertical lamp height measurement', () => {
    const basePos: EnuPoint = { e: -6, n: 10, z: -2.5 };
    const topPos: EnuPoint = { e: -6, n: 10, z: 4.5 }; // 7.0 m tall lamp
    const baseObs = obsAngles(p1.enu, basePos);
    const topObs = obsAngles(p1.enu, topPos);

    const pts: Point[] = [
      {
        id: 'A',
        label: 'A',
        color: '#38bdf8',
        onGround: true,
        observations: [{ panoId: 'P1', ...baseObs, sigmaDeg: 0.08, createdAt: 1 }],
        estimate: { enu: basePos, method: 'ground', quality: 'fair', warnings: [] },
      },
      {
        id: 'B',
        label: 'B',
        color: '#34d399',
        onGround: false,
        observations: [{ panoId: 'P1', ...topObs, sigmaDeg: 0.08, createdAt: 2 }],
        estimate: { enu: topPos, method: 'vertical', quality: 'fair', warnings: [] },
      },
    ];
    const segs: Segment[] = [{ id: 'S_LAMP', a: 'A', b: 'B', mode: 'auto' }];
    const res = computeSegmentUncertainties(
      { P1: p1 },
      pts,
      segs,
      { value: 2.5, source: 'default', samples: [] },
      DEFAULT_SETTINGS,
      99
    );
    expect(res.S_LAMP).toBeDefined();
    expect(res.S_LAMP.heightDiff).toBeCloseTo(7.0, 0);
    expect(res.S_LAMP.sigmaHeight).toBeGreaterThan(0.1);
    expect(res.S_LAMP.sigmaHeight).toBeLessThan(1.5);
  });
});

void DEG_TO_RAD;
