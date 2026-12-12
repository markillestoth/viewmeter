import { describe, expect, it } from 'vitest';
import { calibrateCameraHeight } from '@viewmeter/core/calibration';
import type { Point } from '@viewmeter/core/types';

function makePoint(
  id: string,
  z: number,
  onGround: boolean,
  method: 'ground' | 'triangulated',
  quality: 'good' | 'fair' | 'poor'
): Point {
  return {
    id,
    label: id,
    color: '#fff',
    onGround,
    observations: [],
    estimate: {
      enu: { e: 0, n: 10, z },
      method,
      quality,
      warnings: [],
    },
  };
}

describe('calibration', () => {
  it('returns default height when no qualifying triangulated ground points exist', () => {
    const pts = [
      makePoint('A', -2.2, true, 'ground', 'fair'),
      makePoint('B', -1.8, false, 'triangulated', 'good'),
      makePoint('C', -2.9, true, 'triangulated', 'poor'),
    ];
    const res = calibrateCameraHeight(pts, 2.5);
    expect(res).toEqual({
      value: 2.5,
      source: 'default',
      samples: [],
    });
  });

  it('takes the median of good triangulated ground points only', () => {
    const pts = [
      makePoint('A', -2.4, true, 'triangulated', 'good'),
      makePoint('B', -2.6, true, 'triangulated', 'fair'),
      makePoint('C', -2.52, true, 'triangulated', 'good'),
    ];
    const res = calibrateCameraHeight(pts, 2.5);
    expect(res.source).toBe('calibrated');
    expect(res.value).toBeCloseTo(2.46, 6);
    expect(res.samples).toHaveLength(2);
  });

  it('rejects implausible camera heights instead of clamping them', () => {
    // A "ground" point that is really 1.0 m up implies a 1.5 m camera: reject, don't clamp.
    const low = calibrateCameraHeight(
      [makePoint('Y', -1.5, true, 'triangulated', 'good')],
      2.5
    );
    expect(low.source).toBe('default');
    expect(low.value).toBe(2.5);
    expect(low.rejected).toEqual([1.5]);

    const mixed = calibrateCameraHeight(
      [
        makePoint('X', -5.0, true, 'triangulated', 'good'),
        makePoint('Z', -2.55, true, 'triangulated', 'good'),
      ],
      2.5
    );
    expect(mixed.value).toBeCloseTo(2.55, 6);
    expect(mixed.rejected).toEqual([5.0]);
  });
});
