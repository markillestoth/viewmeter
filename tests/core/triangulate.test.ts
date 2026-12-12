import { describe, expect, it } from 'vitest';
import { DEG_TO_RAD, RAD_TO_DEG, normalizeHeadingDeg } from '@viewmeter/core/geo';
import { triangulatePoint, type TriangulationObs } from '@viewmeter/core/triangulate';
import type { EnuPoint } from '@viewmeter/core/types';

function makeObs(camera: EnuPoint, target: EnuPoint, dHdg = 0, dPitch = 0): TriangulationObs {
  const de = target.e - camera.e;
  const dn = target.n - camera.n;
  const dz = target.z - camera.z;
  const dH = Math.hypot(de, dn);
  const headingDeg = normalizeHeadingDeg(Math.atan2(de, dn) * RAD_TO_DEG + dHdg);
  const pitchDeg = Math.atan2(dz, dH) * RAD_TO_DEG + dPitch;
  return { camera, headingDeg, pitchDeg };
}

describe('triangulate', () => {
  it('recovers exact 3D point within 1e-6 m from 2 and 3 noise-free views', () => {
    const target: EnuPoint = { e: 12, n: 18, z: -2.4 };
    const c1: EnuPoint = { e: 0, n: 0, z: 0 };
    const c2: EnuPoint = { e: 10, n: 0, z: 0.1 };
    const c3: EnuPoint = { e: 20, n: 2, z: -0.05 };

    const res2 = triangulatePoint([makeObs(c1, target), makeObs(c2, target)]);
    expect(res2.ok).toBe(true);
    if (!res2.ok) return;
    expect(res2.enu.e).toBeCloseTo(target.e, 6);
    expect(res2.enu.n).toBeCloseTo(target.n, 6);
    expect(res2.enu.z).toBeCloseTo(target.z, 6);
    expect(res2.quality).toBe('good');
    expect(res2.residualH).toBeLessThan(1e-6);

    const res3 = triangulatePoint([
      makeObs(c1, target),
      makeObs(c2, target),
      makeObs(c3, target),
    ]);
    expect(res3.ok).toBe(true);
    if (!res3.ok) return;
    expect(res3.enu.e).toBeCloseTo(target.e, 6);
    expect(res3.enu.n).toBeCloseTo(target.n, 6);
    expect(res3.quality).toBe('good');
  });

  it('stays accurate within analytic bounds under 0.05 deg observation noise', () => {
    const target: EnuPoint = { e: 5, n: 16, z: -2.5 };
    const c1: EnuPoint = { e: -6, n: 0, z: 0 };
    const c2: EnuPoint = { e: 8, n: 0, z: 0 };
    const res = triangulatePoint([
      makeObs(c1, target, 0.05, -0.05),
      makeObs(c2, target, -0.05, 0.05),
    ]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const errH = Math.hypot(res.enu.e - target.e, res.enu.n - target.n);
    expect(errH).toBeLessThan(0.1);
    expect(Math.abs(res.enu.z - target.z)).toBeLessThan(0.1);
    expect(res.quality).toBe('good');
  });

  it('rejects fewer than 2 views, parallel rays, and points behind a camera', () => {
    const c1: EnuPoint = { e: 0, n: 0, z: 0 };
    const c2: EnuPoint = { e: 10, n: 0, z: 0 };

    expect(triangulatePoint([{ camera: c1, headingDeg: 0, pitchDeg: -5 }])).toEqual({
      ok: false,
      reason: 'too_few_obs',
    });

    // Near-parallel (< 5 deg) converging in front
    const parallel = triangulatePoint([
      { camera: c1, headingDeg: 0, pitchDeg: -5 },
      { camera: c2, headingDeg: 358.5, pitchDeg: -5 },
    ]);
    expect(parallel).toEqual({ ok: false, reason: 'parallel_rays' });

    // Behind camera
    const behind = triangulatePoint([
      { camera: { e: 0, n: 0, z: 0 }, headingDeg: 45, pitchDeg: 0 },
      { camera: { e: 10, n: 0, z: 0 }, headingDeg: 135, pitchDeg: 0 },
    ]);
    expect(behind).toEqual({ ok: false, reason: 'behind_camera' });
  });

  it('flags fair and poor quality when angle is narrow or residuals are large', () => {
    const target: EnuPoint = { e: 0, n: 30, z: -2.4 };
    const c1: EnuPoint = { e: -2.5, n: 0, z: 0 };
    const c2: EnuPoint = { e: 2.5, n: 0, z: 0 };
    // Angle ≈ 9.5 deg -> fair
    const fair = triangulatePoint([makeObs(c1, target), makeObs(c2, target)]);
    expect(fair.ok).toBe(true);
    if (fair.ok) {
      expect(fair.quality).toBe('fair');
    }

    // Large vertical mismatch -> poor
    const poor = triangulatePoint([
      makeObs({ e: -8, n: 0, z: 0 }, target, 0, 0),
      makeObs({ e: 8, n: 0, z: 0 }, target, 0, 4.0),
    ]);
    expect(poor.ok).toBe(true);
    if (poor.ok) {
      expect(poor.quality).toBe('poor');
    }
  });

  it('rejects collinear identical rays as ill-conditioned', () => {
    const ill = triangulatePoint([
      { camera: { e: 0, n: 0, z: 0 }, headingDeg: 0, pitchDeg: 0 },
      { camera: { e: 0, n: 5, z: 0 }, headingDeg: 0, pitchDeg: 0 },
    ]);
    expect(ill).toEqual({ ok: false, reason: 'ill_conditioned' });
  });
});

// silence unused import if tree-shaken
void DEG_TO_RAD;
