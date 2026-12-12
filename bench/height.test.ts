import { test, expect } from 'vitest';
import data from './amsterdam.json';
import { latLngToEnu, DEG_TO_RAD as rad } from '@viewmeter/core/geo';
import { rotation, solve, type Survey } from '@viewmeter/core/survey';

function palace(target: number, indices: number[], anchor: boolean): Survey {
  const origin = data.targets[0];
  const photos = indices.map((i) => data.photos[i]);
  return {
    origin,
    accuracy: 1,
    cameraHeight: 2,
    paths: [],
    lines: [{ a: 0, b: 1, height: true }],
    cameras: Object.fromEntries(
      photos.map((f) => [
        f.id,
        {
          heading: f.heading,
          rotation: rotation(f.heading),
          enu: { ...latLngToEnu(f, origin), z: f.z },
          poseSource: 'gps-track',
          headingSigmaDeg: 3,
          tiltSigmaDeg: 2,
          positionSigmaM: 4,
          sequenceId: f.sequence,
          capturedAt: f.date,
        },
      ]),
    ),
    points: [true, false].map((ground) => ({
      ground,
      anchor: anchor && ground ? data.targets[target] : undefined,
      rays: photos.map((f) => {
        const [x, top, base] = f.pixels[target];
        const yaw = (x / data.width - 0.5) * 2 * Math.PI,
          pitch = (0.25 - (ground ? base : top) / data.width) * 2 * Math.PI;
        return {
          imageId: f.id,
          sphere: { yaw, pitch },
          bearingDeg: f.heading + yaw / rad,
          elevationDeg: pitch / rad,
          sigmaDeg: 360 / data.width,
        };
      }),
    })),
  };
}
const triples = [
  [0, 1, 3],
  [0, 1, 4],
  [0, 2, 4],
  [0, 3, 4],
  [1, 2, 4],
];
for (const anchor of [true, false])
  test('Mapillary · ' + (anchor ? 'anchored height' : '3-view height'), () => {
    const errors: number[] = [];
    let within = 0;
    data.targets.forEach(({ height }, target) => {
      for (let i = 0; i < 5; i++) {
        const solution = solve(palace(target, anchor ? [i] : triples[i], anchor));
        const result = solution.results[0];
        if (!result || (!anchor && result.method !== 'Triangulation')) {
          console.log(
            'Unresolved',
            target,
            i,
            solution.points.map((p) => p.warnings),
          );
          continue;
        }
        const error = Math.abs(result.length - height);
        console.log(
          target,
          i,
          result.length.toFixed(2),
          '+/-',
          result.sigma.toFixed(2),
          ((error / height) * 100).toFixed(2) + '%',
        );
        if (error <= result.sigma) within++;
        errors.push((error / height) * 100);
      }
    });
    errors.sort((a, b) => a - b);
    const median = (errors[4] + errors[5]) / 2;
    console.log('median %', median, 'within sigma', within);
    expect(errors).toHaveLength(10);
    expect(median).toBeLessThanOrEqual(1.2 * (anchor ? 4.18317 : 3.01725));
    expect(within).toBeGreaterThanOrEqual(8);
  });
