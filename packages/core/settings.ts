import type { FocalCalibrationSample, Settings, Units } from './types';

export const CURRENT_SETTINGS_VERSION = 5;

/** Default extension settings; all tunable constants live here. */
export const DEFAULT_SETTINGS: Settings = {
  /** Schema version for migrating older persisted settings. */
  settingsVersion: CURRENT_SETTINGS_VERSION,
  /** Display units: 'metric' (m) or 'imperial' (ft). */
  units: 'metric',
  /** Side panel presentation mode: 'simple' (default) or 'advanced'. */
  uiMode: 'simple',
  /** Assumed camera lens height above ground (meters) before calibration. */
  defaultCameraHeight: 2.5,
  /**
   * Zoom-to-FOV model:
   * - 'webgl' (default): F = (2/3) * max(W, H) * 2^(max(1, z) - 1)
   * - 'atan': 2 * atan(2^(1 - z))
   * - 'linear': 180 / 2^z
   */
  fovModel: 'webgl',
  /** Whether atan/linear models describe horizontal or vertical FOV ('webgl' handles W/H directly). */
  fovAxis: 'horizontal',
  /**
   * Multiplier on the measured Street View focal length F = max(W·2^(z−2), H/2)
   * (see core/camera.ts). 1 = use the measured model as is.
   */
  focalScale: 1,
  /** Per-zoom scales fitted by the optional view calibration (empty = not calibrated). */
  focalCalibration: [],
  /** Minimum zoom allowed in measurement viewer (0 = Google's widest view). */
  minZoom: 0,
  /** Maximum zoom allowed in measurement viewer. */
  maxZoom: 4.0,
  /** Snap clicks near a guide line onto the epipolar line by default. */
  snapToGuide: false,
  /** Maximum pointer movement (px) to classify pointerup as a click vs drag. */
  clickPxThreshold: 5,
  /** Maximum pointer duration (ms) to classify pointerup as a click vs drag. */
  clickMsThreshold: 350,
  /** Screen-space hit radius (px) for selecting an existing point marker. */
  markerHitPx: 12,
  /** Screen-space hit radius (px) for snapping a click onto an epipolar guide line. */
  guideHitPx: 25,
  uncertainty: {
    /** Number of Monte Carlo draws per uncertainty update. */
    samples: 300,
    /** Click precision in CSS px (converted to degrees per click zoom). */
    clickPxSigma: 1.0,
    /** Per-panorama heading uncertainty (deg). */
    headingDegSigma: 0.3,
    /** Per-panorama pitch uncertainty (deg). */
    pitchDegSigma: 0.3,
    /** Per-panorama horizontal position uncertainty (m). */
    positionMSigma: 0.25,
    /** Uncalibrated camera height uncertainty (m). */
    cameraHeightDefaultSigma: 0.15,
    /** Calibrated camera height uncertainty (m). */
    cameraHeightCalibratedSigma: 0.05,
    /**
     * One-view ground points assume the object's base is exactly as low as the road under
     * the camera. Curbs (~0.15 m), plinths and gentle slopes break that; every 10 cm is
     * 4% of distance at a 2.5 m camera height, at any range.
     */
    groundLevelSigmaM: 0.15,
    /** Systematic relative focal-length error of the measured model (agreed within 0.3%). */
    focalRelSigmaDefault: 0.005,
    /** Systematic relative focal-length error after view calibration. */
    focalRelSigmaCalibrated: 0.004,
  },
  thresholds: {
    /** Pitch must be below -2 deg to intersect the ground plane reliably. */
    minGroundPitchDeg: -2,
    /** Ground-plane estimates beyond 25 m carry a distance warning. */
    groundWarnDistM: 25,
    /** Reject triangulation if max pairwise sight-line angle is below 5 deg. */
    minTriangulateAngleDeg: 5,
    /** Require at least 15 deg intersection angle for "good" quality. */
    goodAngleDeg: 15,
    /**
     * Worst reprojection error <= 4 px for "good" quality. With two views the horizontal
     * rays always cross, so this is the only real consistency check.
     */
    goodReprojPx: 4,
    /** Worst reprojection error <= 10 px for "fair" quality. */
    fairReprojPx: 10,
    /** Triangulated point must be at least 0.5 m in front of each camera. */
    minFrontDistM: 0.5,
    /** Camera-height samples outside [2.0, 3.2] m are rejected as not-really-ground. */
    cameraHeightAcceptMin: 2.0,
    cameraHeightAcceptMax: 3.2,
    /** A one-view top point must be within 3° heading of its base to count as "above" it. */
    verticalHeadingTolDeg: 3,
    /** 2nd-view clicks must be within 40 px (scaled with zoom) of the guide line. */
    refineGuideTolPx: 40,
  },
};

export const POINT_COLORS = [
  '#38bdf8',
  '#34d399',
  '#fbbf24',
  '#f472b6',
  '#a78bfa',
  '#fb7185',
  '#2dd4bf',
  '#facc15',
];

const METERS_TO_FEET = 3.280839895013123;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function numOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export const FOCAL_SCALE_MIN = 0.8;
export const FOCAL_SCALE_MAX = 1.25;

function clampScale(c: number): number {
  return Math.max(FOCAL_SCALE_MIN, Math.min(FOCAL_SCALE_MAX, c));
}

function parseFocalCalibration(raw: unknown): FocalCalibrationSample[] {
  if (!Array.isArray(raw)) return [];
  const out: FocalCalibrationSample[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const zoom = item.zoom;
    const scale = item.scale;
    if (
      typeof zoom !== 'number' ||
      !Number.isFinite(zoom) ||
      typeof scale !== 'number' ||
      !Number.isFinite(scale) ||
      scale < FOCAL_SCALE_MIN ||
      scale > FOCAL_SCALE_MAX
    ) {
      continue;
    }
    out.push({
      zoom,
      scale,
      rmsPx: numOr(item.rmsPx, 0),
      clicks: numOr(item.clicks, 0),
      width: numOr(item.width, 0),
      height: numOr(item.height, 0),
      at: numOr(item.at, 0),
    });
  }
  return out;
}

export function mergeSettings(partial: unknown): Settings {
  if (!isRecord(partial)) {
    return {
      ...DEFAULT_SETTINGS,
      focalCalibration: [],
      uncertainty: { ...DEFAULT_SETTINGS.uncertainty },
      thresholds: { ...DEFAULT_SETTINGS.thresholds },
    };
  }
  const u = isRecord(partial.uncertainty) ? partial.uncertainty : {};
  const t = isRecord(partial.thresholds) ? partial.thresholds : {};
  const incomingVersion =
    typeof partial.settingsVersion === 'number' ? partial.settingsVersion : 1;
  const needsV3Migration = incomingVersion < 3;
  // v5: projection model replaced by the measured one; older calibrations, the old
  // focal coefficient and the zoom >= 1 clamp no longer apply.
  const needsV5Migration = incomingVersion < 5;

  const parsedModel =
    partial.fovModel === 'linear' ||
    partial.fovModel === 'atan' ||
    partial.fovModel === 'webgl'
      ? partial.fovModel
      : DEFAULT_SETTINGS.fovModel;

  return {
    settingsVersion: CURRENT_SETTINGS_VERSION,
    units: partial.units === 'imperial' ? 'imperial' : DEFAULT_SETTINGS.units,
    uiMode:
      partial.uiMode === 'advanced' ? 'advanced' : DEFAULT_SETTINGS.uiMode,
    defaultCameraHeight: numOr(
      partial.defaultCameraHeight,
      DEFAULT_SETTINGS.defaultCameraHeight
    ),
    fovAxis: needsV3Migration
      ? DEFAULT_SETTINGS.fovAxis
      : partial.fovAxis === 'vertical'
        ? 'vertical'
        : DEFAULT_SETTINGS.fovAxis,
    fovModel: needsV3Migration || needsV5Migration ? DEFAULT_SETTINGS.fovModel : parsedModel,
    focalScale: needsV5Migration
      ? DEFAULT_SETTINGS.focalScale
      : clampScale(numOr(partial.focalScale, DEFAULT_SETTINGS.focalScale)),
    focalCalibration: needsV5Migration
      ? []
      : parseFocalCalibration(partial.focalCalibration),
    minZoom: needsV5Migration
      ? DEFAULT_SETTINGS.minZoom
      : numOr(partial.minZoom, DEFAULT_SETTINGS.minZoom),
    maxZoom: numOr(partial.maxZoom, DEFAULT_SETTINGS.maxZoom),
    snapToGuide: needsV3Migration
      ? DEFAULT_SETTINGS.snapToGuide
      : typeof partial.snapToGuide === 'boolean'
        ? partial.snapToGuide
        : DEFAULT_SETTINGS.snapToGuide,
    clickPxThreshold: numOr(
      partial.clickPxThreshold,
      DEFAULT_SETTINGS.clickPxThreshold
    ),
    clickMsThreshold: numOr(
      partial.clickMsThreshold,
      DEFAULT_SETTINGS.clickMsThreshold
    ),
    markerHitPx: numOr(partial.markerHitPx, DEFAULT_SETTINGS.markerHitPx),
    guideHitPx: numOr(partial.guideHitPx, DEFAULT_SETTINGS.guideHitPx),
    uncertainty: {
      samples: Math.max(
        50,
        Math.round(numOr(u.samples, DEFAULT_SETTINGS.uncertainty.samples))
      ),
      clickPxSigma: numOr(
        u.clickPxSigma,
        DEFAULT_SETTINGS.uncertainty.clickPxSigma
      ),
      headingDegSigma: numOr(
        u.headingDegSigma,
        DEFAULT_SETTINGS.uncertainty.headingDegSigma
      ),
      pitchDegSigma: numOr(
        u.pitchDegSigma,
        DEFAULT_SETTINGS.uncertainty.pitchDegSigma
      ),
      positionMSigma: numOr(
        u.positionMSigma,
        DEFAULT_SETTINGS.uncertainty.positionMSigma
      ),
      cameraHeightDefaultSigma: numOr(
        u.cameraHeightDefaultSigma,
        DEFAULT_SETTINGS.uncertainty.cameraHeightDefaultSigma
      ),
      cameraHeightCalibratedSigma: numOr(
        u.cameraHeightCalibratedSigma,
        DEFAULT_SETTINGS.uncertainty.cameraHeightCalibratedSigma
      ),
      groundLevelSigmaM: numOr(
        u.groundLevelSigmaM,
        DEFAULT_SETTINGS.uncertainty.groundLevelSigmaM
      ),
      focalRelSigmaDefault: needsV5Migration
        ? DEFAULT_SETTINGS.uncertainty.focalRelSigmaDefault
        : numOr(u.focalRelSigmaDefault, DEFAULT_SETTINGS.uncertainty.focalRelSigmaDefault),
      focalRelSigmaCalibrated: needsV5Migration
        ? DEFAULT_SETTINGS.uncertainty.focalRelSigmaCalibrated
        : numOr(
            u.focalRelSigmaCalibrated,
            DEFAULT_SETTINGS.uncertainty.focalRelSigmaCalibrated
          ),
    },
    thresholds: {
      minGroundPitchDeg: numOr(
        t.minGroundPitchDeg,
        DEFAULT_SETTINGS.thresholds.minGroundPitchDeg
      ),
      groundWarnDistM: numOr(
        t.groundWarnDistM,
        DEFAULT_SETTINGS.thresholds.groundWarnDistM
      ),
      minTriangulateAngleDeg: numOr(
        t.minTriangulateAngleDeg,
        DEFAULT_SETTINGS.thresholds.minTriangulateAngleDeg
      ),
      goodAngleDeg: numOr(
        t.goodAngleDeg,
        DEFAULT_SETTINGS.thresholds.goodAngleDeg
      ),
      goodReprojPx: numOr(
        t.goodReprojPx,
        DEFAULT_SETTINGS.thresholds.goodReprojPx
      ),
      fairReprojPx: numOr(
        t.fairReprojPx,
        DEFAULT_SETTINGS.thresholds.fairReprojPx
      ),
      minFrontDistM: numOr(
        t.minFrontDistM,
        DEFAULT_SETTINGS.thresholds.minFrontDistM
      ),
      cameraHeightAcceptMin: numOr(
        t.cameraHeightAcceptMin,
        DEFAULT_SETTINGS.thresholds.cameraHeightAcceptMin
      ),
      cameraHeightAcceptMax: numOr(
        t.cameraHeightAcceptMax,
        DEFAULT_SETTINGS.thresholds.cameraHeightAcceptMax
      ),
      verticalHeadingTolDeg: numOr(
        t.verticalHeadingTolDeg,
        DEFAULT_SETTINGS.thresholds.verticalHeadingTolDeg
      ),
      refineGuideTolPx: numOr(
        t.refineGuideTolPx,
        DEFAULT_SETTINGS.thresholds.refineGuideTolPx
      ),
    },
  };
}

export function formatLength(meters: number, units: Units): string {
  if (!Number.isFinite(meters)) return '—';
  if (units === 'imperial') {
    const totalInches = Math.round(meters * METERS_TO_FEET * 12);
    const feet = Math.floor(totalInches / 12);
    const inches = Math.abs(totalInches % 12);
    if (feet >= 30) {
      return `${(meters * METERS_TO_FEET).toFixed(1)} ft`;
    }
    return `${feet}' ${inches}"`;
  }
  return meters >= 100 ? `${meters.toFixed(1)} m` : `${meters.toFixed(2)} m`;
}

export function formatSigma(sigmaMeters: number, units: Units): string {
  if (!Number.isFinite(sigmaMeters)) return '—';
  if (units === 'imperial') {
    const ft = sigmaMeters * METERS_TO_FEET;
    return ft < 1 ? `${Math.round(ft * 12)} in` : `${ft.toFixed(1)} ft`;
  }
  return `${sigmaMeters.toFixed(2)} m`;
}

export function formatLengthWithSigma(
  meters: number,
  sigmaMeters: number,
  units: Units,
  isEstimate: boolean
): string {
  const prefix = isEstimate ? '≈ ' : '';
  const main = formatLength(meters, units);
  if (!Number.isFinite(sigmaMeters) || sigmaMeters <= 0) {
    return `${prefix}${main}`;
  }
  return `${prefix}${main} ± ${formatSigma(sigmaMeters, units)}`;
}
