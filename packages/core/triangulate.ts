import type { EnuPoint, Quality, ThresholdSettings } from './types';
import { DEFAULT_SETTINGS } from './settings';
import { DEG_TO_RAD, RAD_TO_DEG } from './geo';

export interface TriangulationObs {
  camera: EnuPoint;
  headingDeg: number;
  pitchDeg: number;
  /** Screen px per degree at click time; residuals are reported in these px. */
  pxPerDeg?: number;
}

/** Fallback px/deg (zoom 1 in a ~1600 px wide viewer). */
export const DEFAULT_PX_PER_DEG = 18;

export type TriangulationResult =
  | {
      ok: true;
      enu: EnuPoint;
      quality: Quality;
      residualH: number;
      spreadV: number;
      maxAngleDeg: number;
      /** Worst angular reprojection error across observations, in screen px. */
      reprojPx: number;
      views: number;
      warnings: string[];
    }
  | {
      ok: false;
      reason: 'too_few_obs' | 'ill_conditioned' | 'behind_camera' | 'parallel_rays';
    };

/** Angle (deg) between a unit sight line and the direction from `camera` to `p`. */
function angularErrorDeg(
  camera: EnuPoint,
  headingDeg: number,
  pitchDeg: number,
  p: EnuPoint
): number {
  const th = headingDeg * DEG_TO_RAD;
  const ph = pitchDeg * DEG_TO_RAD;
  const de = p.e - camera.e;
  const dn = p.n - camera.n;
  const dz = p.z - camera.z;
  const len = Math.hypot(de, dn, dz);
  if (len < 1e-9) return 0;
  const dot =
    (Math.sin(th) * Math.cos(ph) * de +
      Math.cos(th) * Math.cos(ph) * dn +
      Math.sin(ph) * dz) /
    len;
  return Math.acos(Math.max(-1, Math.min(1, dot))) * RAD_TO_DEG;
}

/**
 * Approach 1: Multi-panorama triangulation solving horizontal (E, N) via 2D least squares
 * and vertical (Z) via inverse-distance-squared weighted mean so sloped roads stay robust.
 *
 * Quality is judged by reprojection error in screen px: how far the solved point lands from
 * each click when projected back into that view. With two views the horizontal rays always
 * cross exactly, so the old horizontal residual was always 0 and two views always looked
 * "good"; the reprojection error still catches clicks that disagree in height.
 */
export function triangulatePoint(
  observations: TriangulationObs[],
  thresholds: ThresholdSettings = DEFAULT_SETTINGS.thresholds
): TriangulationResult {
  if (observations.length < 2) {
    return { ok: false, reason: 'too_few_obs' };
  }

  let s00 = 0;
  let s01 = 0;
  let s11 = 0;
  let b0 = 0;
  let b1 = 0;

  const dirs2D: Array<{ ae: number; an: number; me: number; mn: number }> = [];

  for (const obs of observations) {
    const th = obs.headingDeg * DEG_TO_RAD;
    const ae = Math.sin(th);
    const an = Math.cos(th);
    const me = Math.cos(th);
    const mn = -Math.sin(th);
    dirs2D.push({ ae, an, me, mn });

    s00 += me * me;
    s01 += me * mn;
    s11 += mn * mn;

    const dot = me * obs.camera.e + mn * obs.camera.n;
    b0 += me * dot;
    b1 += mn * dot;
  }

  const det = s00 * s11 - s01 * s01;
  if (Math.abs(det) < 1e-6) {
    return { ok: false, reason: 'ill_conditioned' };
  }

  const pe = (s11 * b0 - s01 * b1) / det;
  const pn = (-s01 * b0 + s00 * b1) / det;

  // Check front-of-camera constraint and compute horizontal residuals
  let sumSqRes = 0;
  let sumWZ = 0;
  let sumW = 0;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < observations.length; i++) {
    const obs = observations[i];
    const { ae, an, me, mn } = dirs2D[i];
    const de = pe - obs.camera.e;
    const dn = pn - obs.camera.n;

    const forwardDist = de * ae + dn * an;
    if (forwardDist <= thresholds.minFrontDistM) {
      return { ok: false, reason: 'behind_camera' };
    }

    const perp = de * me + dn * mn;
    sumSqRes += perp * perp;

    const dH = Math.hypot(de, dn);
    const zi = obs.camera.z + dH * Math.tan(obs.pitchDeg * DEG_TO_RAD);
    const w = 1 / Math.max(0.25, dH * dH);
    sumWZ += w * zi;
    sumW += w;
    if (zi < minZ) minZ = zi;
    if (zi > maxZ) maxZ = zi;
  }

  // Largest pairwise horizontal sight-line angle (undirected rays use |cos|, or directed dot)
  let maxAngleDeg = 0;
  for (let i = 0; i < dirs2D.length; i++) {
    for (let j = i + 1; j < dirs2D.length; j++) {
      const dot = Math.max(
        -1,
        Math.min(1, dirs2D[i].ae * dirs2D[j].ae + dirs2D[i].an * dirs2D[j].an)
      );
      const angleDeg = Math.acos(dot) * RAD_TO_DEG;
      // If rays are nearly anti-parallel (~180°), effective triangulation angle is 180 - angle
      const foldedDeg = angleDeg > 90 ? 180 - angleDeg : angleDeg;
      if (foldedDeg > maxAngleDeg) {
        maxAngleDeg = foldedDeg;
      }
    }
  }

  if (maxAngleDeg < thresholds.minTriangulateAngleDeg) {
    return { ok: false, reason: 'parallel_rays' };
  }

  const residualH = Math.sqrt(sumSqRes / observations.length);
  const spreadV = maxZ - minZ;
  const z = sumWZ / sumW;
  const solved: EnuPoint = { e: pe, n: pn, z };

  let reprojPx = 0;
  for (const obs of observations) {
    const errDeg = angularErrorDeg(obs.camera, obs.headingDeg, obs.pitchDeg, solved);
    const px = errDeg * (obs.pxPerDeg ?? DEFAULT_PX_PER_DEG);
    if (px > reprojPx) reprojPx = px;
  }

  let quality: Quality;
  if (
    maxAngleDeg >= thresholds.goodAngleDeg &&
    reprojPx <= thresholds.goodReprojPx
  ) {
    quality = 'good';
  } else if (reprojPx <= thresholds.fairReprojPx) {
    quality = 'fair';
  } else {
    quality = 'poor';
  }

  const warnings: string[] = [];
  if (maxAngleDeg < thresholds.goodAngleDeg) {
    // Sight lines from cameras b apart, seen side-on from d away, cross at about b/d rad.
    let meanDist = 0;
    for (const obs of observations) {
      meanDist += Math.hypot(pe - obs.camera.e, pn - obs.camera.n);
    }
    meanDist /= observations.length;
    const neededM = meanDist * thresholds.goodAngleDeg * DEG_TO_RAD;
    warnings.push(
      `Narrow ray angle (${maxAngleDeg.toFixed(1)}° < ${thresholds.goodAngleDeg}°). This point is ~${meanDist.toFixed(0)} m away: add a view from a panorama ~${Math.ceil(neededM / 5) * 5} m from the others, off to the side of the object.`
    );
  }
  if (reprojPx > thresholds.goodReprojPx) {
    warnings.push(
      `Clicks disagree by up to ${reprojPx.toFixed(0)} px; check they are on exactly the same spot.`
    );
  }
  if (observations.length < 3) {
    warnings.push('Only 2 views: confirm in a 3rd panorama to verify.');
  }

  return {
    ok: true,
    enu: solved,
    quality,
    residualH,
    spreadV,
    maxAngleDeg,
    reprojPx,
    views: observations.length,
    warnings,
  };
}
