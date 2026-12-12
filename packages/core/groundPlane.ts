import type { EnuPoint, ThresholdSettings } from './types';
import { DEG_TO_RAD } from './geo';

export type GroundPlaneResult =
  | {
      ok: true;
      enu: EnuPoint;
      horizontalDist: number;
      warnings: string[];
    }
  | {
      ok: false;
      reason: 'above_horizon' | 'invalid_height';
    };

/**
 * Approach 2: Intersect a downward sight line with the assumed horizontal ground plane
 * at z = cameraPos.z - cameraHeight.
 */
export function estimateGroundPoint(
  cameraPos: EnuPoint,
  headingDeg: number,
  pitchDeg: number,
  cameraHeight: number,
  thresholds: Pick<
    ThresholdSettings,
    'minGroundPitchDeg' | 'groundWarnDistM'
  > = { minGroundPitchDeg: -2, groundWarnDistM: 25 }
): GroundPlaneResult {
  if (!Number.isFinite(cameraHeight) || cameraHeight <= 0) {
    return { ok: false, reason: 'invalid_height' };
  }
  if (pitchDeg >= thresholds.minGroundPitchDeg) {
    return { ok: false, reason: 'above_horizon' };
  }

  const th = headingDeg * DEG_TO_RAD;
  const downRad = -pitchDeg * DEG_TO_RAD;
  const horizontalDist = cameraHeight / Math.tan(downRad);

  const enu: EnuPoint = {
    e: cameraPos.e + horizontalDist * Math.sin(th),
    n: cameraPos.n + horizontalDist * Math.cos(th),
    z: cameraPos.z - cameraHeight,
  };

  const warnings: string[] = [];
  if (horizontalDist > thresholds.groundWarnDistM) {
    // d = h / tan(down): a base 10 cm off the road level moves d by 0.1/h of itself, and a
    // 0.1° tilt by about d·0.1°/h. Both get worse with range; triangulate far points.
    const curbM = (horizontalDist * 0.1) / cameraHeight;
    const tiltM = (horizontalDist * horizontalDist * 0.1 * DEG_TO_RAD) / cameraHeight;
    warnings.push(
      `One-view ground point ${horizontalDist.toFixed(0)} m away: a 10 cm curb shifts it ~${curbM.toFixed(1)} m and a 0.1° tilt ~${tiltM.toFixed(1)} m. Add a view from another panorama to triangulate it.`
    );
  }

  return { ok: true, enu, horizontalDist, warnings };
}

export type VerticalAboveResult =
  | { ok: true; enu: EnuPoint }
  | { ok: false; reason: 'invalid' };

/**
 * Estimate a 3D point above a known base point, seen from the same camera: it is placed on
 * the upper click's own sight line, at the base's horizontal distance. (It used to be placed
 * at the base's exact position, so its marker never sat where the user clicked.)
 */
export function estimateVerticalPointAbove(
  cameraPos: EnuPoint,
  baseGroundEnu: EnuPoint,
  headingDeg: number,
  pitchDeg: number
): VerticalAboveResult {
  const dH = Math.hypot(
    baseGroundEnu.e - cameraPos.e,
    baseGroundEnu.n - cameraPos.n
  );
  if (!Number.isFinite(dH) || dH <= 0.1 || Math.abs(pitchDeg) >= 89) {
    return { ok: false, reason: 'invalid' };
  }
  const th = headingDeg * DEG_TO_RAD;
  return {
    ok: true,
    enu: {
      e: cameraPos.e + dH * Math.sin(th),
      n: cameraPos.n + dH * Math.cos(th),
      z: cameraPos.z + dH * Math.tan(pitchDeg * DEG_TO_RAD),
    },
  };
}
