import { expect, test } from 'vitest';
import widths from './widths.json';
import { distance } from '@viewmeter/core/survey';
test('map widths against WGS84 reference distances', () => {
  const errors = widths
    .map(({ a, b, meters, source }) => {
      const measured = distance(a, b);
      const error = (Math.abs(measured - meters) / meters) * 100;
      console.log(source, measured.toFixed(2), 'm', error.toFixed(3) + '%');
      expect(error).toBeLessThan(2);
      return error;
    })
    .sort((a, b) => a - b);
  console.log('Median map error (%)', errors[1]);
  expect(errors[1]).toBeLessThanOrEqual(0.172266 * 1.2);
});

import images from './mapillary.json';
import { bearing, corrected, rotation, type Camera } from '@viewmeter/core/survey';
import { latLngToEnu, shortestAngleDiffDeg } from '@viewmeter/core/geo';
test('Mapillary compass-only bearing to City Hall northeast corner', () => {
  const errors = images
    .map((f) => {
      const expected = bearing({ e: 0, n: 0, z: 0 }, latLngToEnu(widths[0].a, f));
      const ray = corrected(
        {
          imageId: f.imageId,
          bearingDeg: 0,
          elevationDeg: 0,
          sigmaDeg: 1,
          sphere: { yaw: (f.observedX / 2048 - 0.5) * 2 * Math.PI, pitch: 0 },
        },
        { heading: f.heading, rotation: rotation(f.heading) } as Camera,
      );
      return Math.abs(shortestAngleDiffDeg(ray.bearingDeg, expected));
    })
    .sort((a, b) => a - b);
  console.log(
    'Mapillary compass absolute errors (degrees)',
    errors.map((n) => n.toFixed(2)),
  );
  expect(errors[2]).toBeLessThanOrEqual(2.66 * 1.2);
});
