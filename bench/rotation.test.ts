import { expect, test } from 'vitest';
import { Vector3 } from 'three';
import { bearing } from '@viewmeter/core/survey';
import { latLngToEnu, shortestAngleDiffDeg } from '@viewmeter/core/geo';
import sf from './mapillary.json';
import widths from './widths.json';
import am from './amsterdam.json';

// Research only. Keep the candidate pose out of user measurements until independent controls pass.
function azimuth(rotation: number[], x: number, y: number) {
  const u = (x / 2048 - 0.5) * 2 * Math.PI,
    v = ((512 - y) * 2 * Math.PI) / 2048;
  const axis = new Vector3().fromArray(rotation);
  const angle = axis.length();
  const ray = new Vector3(Math.cos(v) * Math.sin(u), -Math.sin(v), Math.cos(v) * Math.cos(u));
  ray.applyAxisAngle(axis.normalize(), -angle);
  return (Math.atan2(ray.x, ray.y) * 180) / Math.PI;
}
function error(
  camera: { lat: number; lng: number },
  corner: { lat: number; lng: number },
  angle: number,
) {
  return Math.abs(
    shortestAngleDiffDeg(angle, bearing({ e: 0, n: 0, z: 0 }, latLngToEnu(corner, camera))),
  );
}
test('OpenSfM candidate vs independent footprint bearings', () => {
  const city = sf.map((f) =>
    error(f, widths[0].a, azimuth(f.computedRotation, f.observedX, f.projected[0][1])),
  );
  const palace = am.photos.flatMap((f) =>
    f.pixels.map(([x, top, base], i) => error(f, am.targets[i], azimuth(f.rotation, x, base))),
  );
  for (const [name, values] of [
    ['SF', city],
    ['Amsterdam', palace],
  ] as const) {
    console.log(
      name,
      'absolute error °',
      values.map((e) => e.toFixed(2)).join(', '),
      'within 1°',
      values.filter((e) => e <= 1).length,
      'of',
      values.length,
    );
    expect(values.every(Number.isFinite)).toBe(true);
    const sorted = [...values].sort((a, b) => a - b);
    const median =
      (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
    expect(median).toBeLessThanOrEqual(1.2 * (name === 'SF' ? 2.72 : 0.725));
  }
});
