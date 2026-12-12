import { describe, expect, it } from 'vitest';
import {
  distance2D,
  distance3D,
  enuToLatLng,
  latLngToEnu,
  normalizeHeadingDeg,
  shortestAngleDiffDeg,
} from '@viewmeter/core/geo';

describe('geo', () => {
  const origin = { lat: 37.7793, lng: -122.4182 };

  it('round-trips latLng <-> ENU within 1e-4 m within 2 km', () => {
    const target = { lat: 37.7883, lng: -122.4068 };
    const enu = latLngToEnu(target, origin);
    expect(Math.hypot(enu.e, enu.n)).toBeGreaterThan(1000);
    expect(Math.hypot(enu.e, enu.n)).toBeLessThan(2000);

    const back = enuToLatLng(enu.e, enu.n, origin);
    const backEnu = latLngToEnu(back, origin);
    expect(backEnu.e).toBeCloseTo(enu.e, 4);
    expect(backEnu.n).toBeCloseTo(enu.n, 4);
  });

  it('computes 2D and 3D Euclidean distances', () => {
    expect(distance2D({ e: 1, n: 2 }, { e: 4, n: 6 })).toBeCloseTo(5, 8);
    expect(
      distance3D({ e: 0, n: 0, z: 0 }, { e: 3, n: 4, z: 12 })
    ).toBeCloseTo(13, 8);
  });

  it('normalizes headings and computes shortest signed diffs', () => {
    expect(normalizeHeadingDeg(-30)).toBe(330);
    expect(normalizeHeadingDeg(725)).toBe(5);
    expect(shortestAngleDiffDeg(5, 355)).toBe(10);
    expect(shortestAngleDiffDeg(355, 5)).toBe(-10);
    expect(shortestAngleDiffDeg(180, 0)).toBe(180);
  });
});
