import { expect, test } from 'vitest';
import { corrected, rotation, type Camera } from '@viewmeter/core/survey';
import { PerspectiveCamera, Vector3, Quaternion, Euler } from 'three';
import { poseToSphereCorrection } from '@viewmeter/core/survey';
test('20 zoom and pose changes preserve ray projections within one CSS px', () => {
  const camera = new PerspectiveCamera(55, 1.5, 0.1, 1000);
  const fixed = new Vector3(0.1, 0.2, 1).normalize();
  for (let i = 1; i <= 20; i++) {
    camera.fov = 20 + ((i * 29) % 70);
    camera.lookAt(fixed.clone().add(new Vector3(Math.sin(i) * 0.08, Math.cos(i) * 0.09, 0)));
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    const point = fixed.clone().project(camera);
    const heading = i * 13,
      rad = Math.PI / 180;
    const yaw = Math.atan2(-fixed.x, fixed.z),
      pitch = Math.asin(fixed.y);
    const ray = corrected(
      {
        imageId: 'test',
        sphere: { yaw: yaw - heading * rad, pitch },
        bearingDeg: 0,
        elevationDeg: 0,
        sigmaDeg: 0.1,
      },
      { heading, rotation: rotation(heading) } as Camera,
    );
    const h = ray.bearingDeg * rad,
      vAngle = ray.elevationDeg * rad;
    const marker = new Vector3(
      -Math.sin(h) * Math.cos(vAngle),
      Math.sin(vAngle),
      Math.cos(h) * Math.cos(vAngle),
    ).project(camera);
    expect(Math.hypot((marker.x - point.x) * 450, (marker.y - point.y) * 300)).toBeLessThan(1);
    const q = new Quaternion().setFromEuler(new Euler(0.4 * Math.sin(i), 0.5 * Math.cos(i), i));
    const c = poseToSphereCorrection([q.x, q.y, q.z, q.w]);
    const v = new Vector3(0.2, 0.7, 0.3).normalize(),
      world = v.clone().applyQuaternion(q);
    const view = new Vector3(-v.x, v.z, v.y).applyEuler(new Euler(c.tilt, c.pan, c.roll, 'YXZ'));
    expect((view.angleTo(new Vector3(-world.x, world.z, world.y)) * 180) / Math.PI).toBeLessThan(
      0.01,
    );
  }
});
