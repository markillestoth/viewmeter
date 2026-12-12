import {
  DEG_TO_RAD as rad,
  RAD_TO_DEG as deg,
  EARTH_RADIUS_M,
  latLngToEnu,
  distance2D,
  shortestAngleDiffDeg as diff,
  normalizeHeadingDeg as wrap,
} from './geo';
import type { EnuPoint, LatLng, Session } from './types';
import { fromRay, type RayObservation, type CameraPose, type Quat } from './rays';
import { recomputeSession } from './solver';
import { DEFAULT_SETTINGS } from './settings';

export type Location = LatLng & { snap?: boolean; px?: number };
export type Camera = CameraPose & { heading: number; residual?: number };
export type Target = { rays: RayObservation[]; anchor?: Location; ground: boolean };
export type Survey = {
  origin: LatLng;
  cameras: Record<string, Camera>;
  points: Target[];
  lines: { a: number; b: number; height: boolean }[];
  paths: Location[][];
  accuracy: number;
  cameraHeight: number;
};
export function distance(a: LatLng, b: LatLng) {
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(Math.min(1, h)));
}
export function ruler(a: Location, b: Location, accuracy: number) {
  return {
    length: distance(a, b),
    sigma: Math.hypot(accuracy, a.px ?? 0, b.px ?? 0, a.snap ? 0.5 : 0, b.snap ? 0.5 : 0),
  };
}
export function bearing(a: EnuPoint, b: Pick<EnuPoint, 'e' | 'n'>) {
  return wrap(Math.atan2(b.e - a.e, b.n - a.n) * deg);
}
export function rotation(heading: number): Quat {
  return [0, 0, -Math.sin((heading * rad) / 2), Math.cos((heading * rad) / 2)];
}
// Change basis from ENU to PSV (-east, up, north), then decompose YXZ.
export function poseToSphereCorrection([e, n, u, w]: Quat) {
  const x = -e,
    y = u,
    z = n;
  return {
    pan: Math.atan2(2 * (x * z + y * w), 1 - 2 * (x * x + y * y)),
    tilt: Math.asin(Math.max(-1, Math.min(1, 2 * (x * w - y * z)))),
    roll: Math.atan2(2 * (x * y + z * w), 1 - 2 * (x * x + z * z)),
  };
}
export function corrected(r: RayObservation, c: Camera) {
  return r.sphere
    ? { ...r, bearingDeg: wrap(c.heading + r.sphere.yaw * deg), elevationDeg: r.sphere.pitch * deg }
    : r;
}
export function register(s: Survey, id: string) {
  const camera = s.cameras[id];
  const pairs = s.points.flatMap((p) => {
    const ray = p.rays.find((r) => r.imageId === id);
    return ray?.sphere && p.anchor
      ? [{ pos: latLngToEnu(p.anchor, s.origin), yaw: ray.sphere.yaw * deg }]
      : [];
  });
  if (pairs.length < 2) throw Error('Anchor two different corners in this view first.');
  if (!pairs.some((p) => distance2D(p.pos, pairs[0].pos) > 1))
    throw Error('Choose separate corners.');
  const at = { ...camera.enu };
  let heading = camera.heading;
  // Eliminate heading by centering each Jacobian column, then solve the 2x2 normal equations.
  for (let i = 0; i < 12; i++) {
    const rows = pairs.map(({ pos, yaw }) => {
      const d = distance2D(at, pos);
      if (d < 1) throw Error('Choose corners farther from the camera.');
      return [
        (-(pos.n - at.n) * deg) / d ** 2,
        ((pos.e - at.e) * deg) / d ** 2,
        diff(bearing(at, pos), heading + yaw),
      ];
    });
    const mean = [0, 1, 2].map((k) => rows.reduce((sum, r) => sum + r[k], 0) / pairs.length);
    let de = 0,
      dn = 0;
    if (pairs.length >= 3) {
      let xx = 0,
        xy = 0,
        yy = 0,
        xr = 0,
        yr = 0;
      for (const row of rows) {
        const [x, y, r] = row.map((v, k) => v - mean[k]);
        xx += x * x;
        xy += x * y;
        yy += y * y;
        xr += x * r;
        yr += y * r;
      }
      const det = xx * yy - xy * xy;
      if (det < 1e-8) throw Error('Choose more widely separated corners.');
      de = (xy * yr - yy * xr) / det;
      dn = (xy * xr - xx * yr) / det;
    }
    at.e += de;
    at.n += dn;
    heading = wrap(heading + mean[2] + mean[0] * de + mean[1] * dn);
  }
  const residual = Math.sqrt(
    pairs.reduce((sum, p) => sum + diff(bearing(at, p.pos), heading + p.yaw) ** 2, 0) /
      pairs.length,
  );
  const shift = distance2D(at, camera.enu);
  if (!(residual <= 1.5 && shift <= 2))
    throw Error(
      'Fit rejected · ' +
        residual.toFixed(1) +
        '° residual, ' +
        shift.toFixed(1) +
        ' m shift. Check the corners.',
    );
  return {
    ...camera,
    enu: at,
    heading,
    rotation: rotation(heading),
    residual,
    poseSource: 'user-registered' as const,
    headingSigmaDeg: Math.max(0.3, residual),
  };
}
export function solve(s: Survey) {
  const session: Session = {
    id: 'web',
    createdAt: 0,
    updatedAt: 0,
    originLatLng: s.origin,
    cameraHeight: { value: s.cameraHeight, source: 'default', samples: [] },
    panos: {},
    points: s.points.map((p, i) => ({
      id: String(i),
      label: String(i + 1),
      color: '',
      onGround: p.ground,
      observations: p.rays.map((r) => fromRay(corrected(r, s.cameras[r.imageId]))),
    })),
    segments: s.lines.map((l, i) => ({
      id: String(i),
      a: String(l.a),
      b: String(l.b),
      mode: l.height ? 'vertical' : 'horizontal',
    })),
  };
  const mixed = s.points.map(
    (p) =>
      new Set(
        p.rays.map((r) => {
          const c = s.cameras[r.imageId];
          return c.sequenceId + '/' + (c.cluster ?? '');
        }),
      ).size > 1,
  );
  for (const [id, c] of Object.entries(s.cameras)) {
    const extra = s.points.some((p, i) => mixed[i] && p.rays.some((r) => r.imageId === id));
    session.panos[id] = {
      panoId: id,
      latLng: s.origin,
      enu: c.enu,
      links: [],
      isGoogle: false,
      pose: extra
        ? { ...c, positionSigmaM: c.positionSigmaM * 1.5, headingSigmaDeg: c.headingSigmaDeg * 1.5 }
        : c,
    };
  }
  recomputeSession(session, { ...DEFAULT_SETTINGS, defaultCameraHeight: s.cameraHeight });
  const points = s.points.map((p, i) => {
    const { estimate, solveError } = session.points[i];
    const warnings = [...(estimate?.warnings ?? [])];
    if (solveError && !warnings.includes(solveError)) warnings.push(solveError);
    if (mixed[i]) warnings.push('Different sequences or reconstructions may disagree.');
    const ray = p.rays[0],
      c = s.cameras[ray.imageId],
      r = corrected(ray, c);
    const tri = estimate?.method === 'triangulated' ? estimate.enu : undefined;
    const xy = p.anchor && latLngToEnu(p.anchor, s.origin);
    const d = xy ? distance2D(c.enu, xy) : 0;
    const angle = xy ? Math.abs(diff(bearing(c.enu, xy), r.bearingDeg)) : 0;
    if (angle > 2 * c.headingSigmaDeg)
      warnings.push(
        'Street and map disagree by ' +
          angle.toFixed(1) +
          '°. Check the corner or register this image.',
      );
    const enu = xy ? { ...xy, z: c.enu.z + d * Math.tan(r.elevationDeg * rad) } : estimate?.enu;
    const delta = tri && xy ? distance2D(tri, xy) : undefined;
    const range = enu ? distance2D(enu, c.enu) : 20;
    const sigma =
      Math.hypot(c.positionSigmaM, range * rad * c.headingSigmaDeg) /
      Math.max(0.05, Math.sin((estimate?.maxAngleDeg ?? 90) * rad));
    return { enu, tri, delta, sigma, warnings, quality: estimate?.quality, angle, range };
  });
  const results = s.lines.map(({ a, b, height }, i) => {
    const street = session.segments[i].result;
    if (street && (!Number.isFinite(street.sigma) || street.sigma <= 0)) return undefined;
    const start = s.points[a],
      end = s.points[b];
    const tri = points[a].tri && points[b].tri ? street : undefined;
    if (!height && start.anchor && end.anchor)
      return { ...ruler(start.anchor, end.anchor, s.accuracy), method: 'Anchors', tri };
    if (height && start.anchor) {
      const first = start.rays.find((r) => end.rays.some((t) => r.imageId === t.imageId));
      if (first) {
        const c = s.cameras[first.imageId],
          bottom = corrected(first, c),
          top = corrected(
            end.rays.find((t) => t.imageId === first.imageId)!,
            c,
          );
        const d = distance2D(c.enu, latLngToEnu(start.anchor, s.origin));
        const k = Math.tan(top.elevationDeg * rad) - Math.tan(bottom.elevationDeg * rad);
        const slope = (r: RayObservation) => (d * rad) / Math.cos(r.elevationDeg * rad) ** 2;
        const sigma = Math.hypot(
          k * Math.hypot(c.positionSigmaM, s.accuracy),
          slope(top) * top.sigmaDeg,
          slope(bottom) * bottom.sigmaDeg,
          (slope(top) - slope(bottom)) * c.tiltSigmaDeg,
        );
        if (k > 0 && d > 0) return { length: d * k, sigma, method: 'Map + street', tri };
      }
    }
    return street
      ? {
          length: street.length,
          sigma: street.sigma,
          method: street.status === 'ground' ? 'Ground estimate' : 'Triangulation',
          tri: undefined,
        }
      : undefined;
  });
  return { points, results, calibration: session.cameraHeight };
}
