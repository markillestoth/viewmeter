export interface LatLng {
  lat: number;
  lng: number;
}

export interface EnuPoint {
  e: number;
  n: number;
  z: number;
}

export interface StartLocation {
  pano?: string;
  lat?: number;
  lng?: number;
  heading: number;
  pitch: number;
  zoom: number;
}

export type FovModel = 'webgl' | 'atan' | 'linear';
export type FovAxis = 'horizontal' | 'vertical';
export type Units = 'metric' | 'imperial';
export type UiMode = 'simple' | 'advanced';
export type Quality = 'good' | 'fair' | 'poor';
export type SegmentMode = 'auto' | 'horizontal' | 'vertical' | '3d';

export interface PanoLink {
  pano: string;
  heading?: number;
}

export interface PanoRecord {
  panoId: string;
  latLng: LatLng;
  enu: EnuPoint;
  imageDate?: string;
  copyright?: string;
  pose?: import('./rays').CameraPose;
  isGoogle: boolean;
  links: PanoLink[];
}

export interface Observation {
  panoId: string;
  heading: number;
  pitch: number;
  sigmaDeg: number;
  createdAt: number;
  /** Pixels per degree near the screen centre at click time (for px residuals). */
  pxPerDeg?: number;
  /** Viewer heading/pitch at click time. */
  viewHeading?: number;
  viewPitch?: number;
  /**
   * Raw click in screen space. Lets heading/pitch be recomputed when the view calibration
   * changes, and lets the ± model focal-length error exactly.
   */
  raw?: RawClick;
}

export interface RawClick {
  px: number;
  py: number;
  width: number;
  height: number;
  zoom: number;
}

export interface PointEstimate {
  enu: EnuPoint;
  method: 'ground' | 'vertical' | 'triangulated';
  quality: Quality;
  residualH?: number;
  spreadV?: number;
  maxAngleDeg?: number;
  /** Worst reprojection error across observations, in screen px at click zoom. */
  reprojPx?: number;
  /** Number of panoramas this estimate was solved from. */
  views?: number;
  /** Seen in 3+ panoramas and they all agree (quality good). */
  verified?: boolean;
  warnings: string[];
}

export interface Point {
  id: string;
  label: string;
  color: string;
  onGround: boolean;
  observations: Observation[];
  estimate?: PointEstimate;
  /** Why the point has no estimate (e.g. triangulation rejected). */
  solveError?: string;
}

export interface SegmentResult {
  resolvedMode: 'horizontal' | 'vertical' | '3d';
  lengthHorizontal: number;
  heightDiff: number;
  length3D: number;
  length: number;
  sigma: number;
  sigmaHorizontal: number;
  sigmaHeight: number;
  sigma3D: number;
  status: 'ground' | 'triangulated';
  quality: Quality;
  /** Fewest panoramas behind either endpoint. */
  views: number;
  /** Worst reprojection error (px) of either endpoint, when triangulated. */
  reprojPx?: number;
  verified: boolean;
}

export interface Segment {
  id: string;
  a: string;
  b: string;
  mode: SegmentMode;
  result?: SegmentResult;
}

export interface CameraHeightState {
  value: number;
  source: 'default' | 'calibrated';
  samples: number[];
  /** Samples ignored because they fell outside the plausible camera-height range. */
  rejected?: number[];
  lockedDefault?: boolean;
}

export interface FocalCalibrationSample {
  zoom: number;
  /** Multiplier on the measured focal length (1 = measured model is exact). */
  scale: number;
  rmsPx: number;
  clicks: number;
  width: number;
  height: number;
  at: number;
}

export interface Session {
  id: string;
  createdAt: number;
  updatedAt: number;
  originLatLng: LatLng | null;
  cameraHeight: CameraHeightState;
  panos: Record<string, PanoRecord>;
  points: Point[];
  segments: Segment[];
}

export interface UncertaintySettings {
  /** Monte Carlo sample count for ± uncertainty estimation. */
  samples: number;
  /** Standard deviation of click placement in CSS pixels. */
  clickPxSigma: number;
  /** Standard deviation of Street View panorama heading metadata in degrees. */
  headingDegSigma: number;
  /** Standard deviation of Street View panorama pitch/tilt metadata in degrees. */
  pitchDegSigma: number;
  /** Standard deviation of panorama GPS/ENU horizontal position in meters. */
  positionMSigma: number;
  /** Standard deviation of assumed default camera height in meters. */
  cameraHeightDefaultSigma: number;
  /** Standard deviation of calibrated camera height in meters. */
  cameraHeightCalibratedSigma: number;
  /** Per-point uncertainty (m) of a one-view ground point's base level vs the road under the camera (curbs, plinths, slope). */
  groundLevelSigmaM: number;
  /** Relative focal-length error before the view has been calibrated (systematic). */
  focalRelSigmaDefault: number;
  /** Relative focal-length error after view calibration (systematic). */
  focalRelSigmaCalibrated: number;
}

export interface ThresholdSettings {
  /** Minimum downward pitch (degrees) required for ground-plane estimation. */
  minGroundPitchDeg: number;
  /** Horizontal distance (meters) beyond which ground-plane estimates show a range warning. */
  groundWarnDistM: number;
  /** Minimum intersection angle (degrees) between rays required for triangulation. */
  minTriangulateAngleDeg: number;
  /** Intersection angle (degrees) required for "good" quality triangulation. */
  goodAngleDeg: number;
  /** Maximum reprojection error (px) for "good" quality triangulation. */
  goodReprojPx: number;
  /** Maximum reprojection error (px) for "fair" quality triangulation. */
  fairReprojPx: number;
  /** Minimum distance (meters) a triangulated point must lie in front of every camera. */
  minFrontDistM: number;
  /** Camera-height samples below this (meters) are rejected, not clamped. */
  cameraHeightAcceptMin: number;
  /** Camera-height samples above this (meters) are rejected, not clamped. */
  cameraHeightAcceptMax: number;
  /** A one-view "top" point must be within this heading (deg) of its base. */
  verticalHeadingTolDeg: number;
  /** A 2nd-view click must land within this many px (at zoom 1) of the guide line. */
  refineGuideTolPx: number;
}

export interface Settings {
  settingsVersion: number;
  units: Units;
  uiMode: UiMode;
  defaultCameraHeight: number;
  fovModel: FovModel;
  fovAxis: FovAxis;
  /** Multiplier on the measured focal length when not calibrated (normally 1). */
  focalScale: number;
  /** Per-zoom focal scales fitted by the optional in-app view calibration. */
  focalCalibration: FocalCalibrationSample[];
  minZoom: number;
  maxZoom: number;
  snapToGuide: boolean;
  clickPxThreshold: number;
  clickMsThreshold: number;
  markerHitPx: number;
  guideHitPx: number;
  uncertainty: UncertaintySettings;
  thresholds: ThresholdSettings;
}
