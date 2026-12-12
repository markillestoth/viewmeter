import type { CameraHeightState, Point, PanoRecord } from './types';
import { DEFAULT_SETTINGS } from './settings';

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Derive camera height from triangulated ground points of good quality.
 * Each point yields camera elevation minus ground elevation. Samples outside [acceptMin, acceptMax] are
 * rejected rather than clamped: a 1.5 m "camera height" almost always means the point was not
 * really on the ground, and clamping it would silently rescale every one-view measurement.
 */
export function calibrateCameraHeight(
  points: Point[],
  defaultHeight: number,
  acceptMin = DEFAULT_SETTINGS.thresholds.cameraHeightAcceptMin,
  acceptMax = DEFAULT_SETTINGS.thresholds.cameraHeightAcceptMax,
  panos?: Record<string, PanoRecord>,
): CameraHeightState {
  const samples: number[] = [];
  const rejected: number[] = [];
  for (const pt of points) {
    if (
      pt.onGround &&
      pt.estimate &&
      pt.estimate.method === 'triangulated' &&
      pt.estimate.quality === 'good'
    ) {
      // The extension uses camera-relative Z. Web cameras can have nonzero altitudes.
      // Use one sample per ground point so additional views do not overweight it.
      const cameras = pt.observations
        .map((o) => panos?.[o.panoId])
        .filter((c): c is PanoRecord => !!c?.pose);
      if (cameras.length && new Set(cameras.map((c) => c.pose!.sequenceId)).size > 1) continue;
      const h = (cameras.length ? median(cameras.map((c) => c.enu.z)) : 0) - pt.estimate.enu.z;
      if (!Number.isFinite(h)) continue;
      if (h >= acceptMin && h <= acceptMax) {
        samples.push(h);
      } else {
        rejected.push(h);
      }
    }
  }

  if (samples.length === 0) {
    return {
      value: defaultHeight,
      source: 'default',
      samples: [],
      ...(rejected.length ? { rejected } : {}),
    };
  }

  return {
    value: median(samples),
    source: 'calibrated',
    samples,
    ...(rejected.length ? { rejected } : {}),
  };
}
