import { describe, expect, it } from 'vitest';
import {
  estimateGroundPoint,
  estimateVerticalPointAbove,
} from '@viewmeter/core/groundPlane';

describe('groundPlane', () => {
  const cam = { e: 0, n: 0, z: 0 };

  it('intersects ground plane accurately from downward pitch', () => {
    // At -45 deg pitch and 2.5 m camera height, horizontal distance == 2.5 m
    const res = estimateGroundPoint(cam, 90, -45, 2.5);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.horizontalDist).toBeCloseTo(2.5, 6);
    expect(res.enu.e).toBeCloseTo(2.5, 6);
    expect(res.enu.n).toBeCloseTo(0, 6);
    expect(res.enu.z).toBeCloseTo(-2.5, 6);
    expect(res.warnings).toHaveLength(0);
  });

  it('rejects rays at or above -2 deg horizon', () => {
    expect(estimateGroundPoint(cam, 0, 0, 2.5)).toEqual({
      ok: false,
      reason: 'above_horizon',
    });
    expect(estimateGroundPoint(cam, 0, -1.9, 2.5)).toEqual({
      ok: false,
      reason: 'above_horizon',
    });
    expect(estimateGroundPoint(cam, 0, 12, 2.5)).toEqual({
      ok: false,
      reason: 'above_horizon',
    });
  });

  it('warns when ground distance exceeds 25 m', () => {
    // pitch = -3 deg -> 2.5 / tan(3 deg) ≈ 47.7 m
    const res = estimateGroundPoint(cam, 0, -3, 2.5);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.horizontalDist).toBeGreaterThan(25);
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('estimates a vertical point directly above a ground base point', () => {
    const base = { e: 0, n: 10, z: -2.5 };
    const top = estimateVerticalPointAbove(cam, base, 0, 25);
    expect(top.ok).toBe(true);
    if (!top.ok) return;
    expect(top.enu.e).toBe(0);
    expect(top.enu.n).toBe(10);
    const expectedZ = 10 * Math.tan((25 * Math.PI) / 180);
    expect(top.enu.z).toBeCloseTo(expectedZ, 6);
    expect(top.enu.z - base.z).toBeCloseTo(2.5 + expectedZ, 6);
  });
});
