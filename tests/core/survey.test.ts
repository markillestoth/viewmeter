import { test, expect } from 'vitest';
import {
  rotation,
  poseToSphereCorrection,
  solve,
  register,
  bearing,
  type Survey,
  type Camera,
} from '@viewmeter/core/survey';
import { enuToLatLng, DEG_TO_RAD as rad } from '@viewmeter/core/geo';
const origin = { lat: 37, lng: -122 };
function camera(e: number): Camera {
  return {
    heading: 0,
    rotation: rotation(0),
    enu: { e, n: 0, z: 0 },
    positionSigmaM: 0.1,
    tiltSigmaDeg: 0.1,
    headingSigmaDeg: 0.1,
    poseSource: 'gps-track',
    sequenceId: '1',
    capturedAt: '',
  };
}
function scene(): Survey {
  const cameras = { a: camera(-5), b: camera(5), c: camera(0) };
  return {
    origin,
    cameras,
    lines: [{ a: 0, b: 1, height: true }],
    paths: [],
    cameraHeight: 2,
    accuracy: 1,
    points: [-2, 6].map((z) => ({
      ground: z < 0,
      rays: Object.entries(cameras).map(([imageId, c]) => ({
        imageId,
        bearingDeg: bearing(c.enu, { e: 0, n: 10 }),
        elevationDeg: Math.atan2(z, Math.hypot(c.enu.e, 10)) / rad,
        sigmaDeg: 0.05,
      })),
    })),
  };
}
test('triangulates from three rays and propagates camera uncertainty', () => {
  const s = scene(),
    r = solve(s).results[0]!;
  expect(r.length).toBeCloseTo(8);
  s.cameras.a.tiltSigmaDeg = 4;
  expect(solve(s).results[0]!.sigma).toBeGreaterThan(r.sigma);
  s.points[0].anchor = enuToLatLng(0, 10, origin);
  const a = solve(s).results[0]!;
  expect(a.length).toBeCloseTo(8);
  expect(a.tri?.length).toBeCloseTo(8);
});
test('PSV pan round trips 20 sphere headings', () => {
  for (let i = 0; i < 20; i++) {
    const angle = i * 17.3 * rad;
    const { pan } = poseToSphereCorrection(rotation(angle / rad));
    expect(Math.sin(pan + angle)).toBeCloseTo(0, 10);
    expect(Math.cos(pan + angle)).toBeCloseTo(1, 10);
  }
});
test('registers heading and horizontal position and rejects excessive shift', () => {
  const s = scene();
  s.cameras.c.enu.e = 1;
  s.points = [
    [0, 10],
    [10, 0],
    [-8, 4],
    [4, 9],
  ].map(([e, n]) => ({
    ground: true,
    anchor: enuToLatLng(e, n, origin),
    rays: [
      {
        imageId: 'c',
        sigmaDeg: 0.05,
        bearingDeg: 0,
        elevationDeg: 0,
        sphere: { yaw: Math.atan2(e, n) - 0.1, pitch: 0 },
      },
    ],
  }));
  const c = register(s, 'c');
  expect(c.heading).toBeCloseTo(0.1 / rad);
  expect(c.enu.e).toBeCloseTo(0);
  s.cameras.c.enu.e = 3;
  expect(() => register(s, 'c')).toThrow(/rejected/);
});

test('camera calibration is independent of the altitude datum', () => {
  const s = scene();
  s.cameraHeight = 1.75;
  for (const c of Object.values(s.cameras)) c.enu.z = 82;
  for (const ray of s.points[0].rays)
    ray.elevationDeg = Math.atan2(-2.6, Math.hypot(s.cameras[ray.imageId].enu.e, 10)) / rad;
  const result = solve(s).calibration;
  expect(result.source).toBe('calibrated');
  expect(result.value).toBeCloseTo(2.6);
  s.cameras.a.sequenceId = 'different';
  expect(solve(s).calibration.value).toBe(1.75);
});
