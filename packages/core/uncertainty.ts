export type Projection = (
  raw: NonNullable<Observation['raw']>,
  heading: number,
  pitch: number,
  settings: Settings,
  scale?: number,
) => { headingDeg: number; pitchDeg: number };
import type {
  CameraHeightState,
  EnuPoint,
  Observation,
  PanoRecord,
  Point,
  Quality,
  Segment,
  Settings,
} from './types';
import { DEG_TO_RAD, RAD_TO_DEG, distance2D, distance3D } from './geo';
import { estimateGroundPoint, estimateVerticalPointAbove } from './groundPlane';
import { triangulatePoint } from './triangulate';

export interface SegmentUncertainty {
  lengthHorizontal: number;
  sigmaHorizontal: number;
  heightDiff: number;
  sigmaHeight: number;
  length3D: number;
  sigma3D: number;
  status: 'ground' | 'triangulated';
  quality: Quality;
}

/** Seeded PRNG (Mulberry32) for deterministic Monte Carlo runs. */
function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard normal sample via Box-Muller transform. */
function nextGaussian(rng: () => number): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const idx = p * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  const frac = idx - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

function summarizeSamples(values: number[]): { median: number; sigma: number } {
  if (values.length === 0) return { median: 0, sigma: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const med = percentile(sorted, 0.5);
  const p16 = percentile(sorted, 0.16);
  const p84 = percentile(sorted, 0.84);
  return {
    median: med,
    sigma: Math.max(0, (p84 - p16) / 2),
  };
}

function qualityRank(q: Quality): number {
  if (q === 'good') return 0;
  if (q === 'fair') return 1;
  return 2;
}

function worstQuality(a: Quality, b: Quality): Quality {
  return qualityRank(a) >= qualityRank(b) ? a : b;
}

/**
 * Run Monte Carlo uncertainty propagation across all solved segments.
 * Perturbs per-panorama pose/position (shared by observations in that pano),
 * per-observation click noise, and camera height.
 */
export function computeSegmentUncertainties(
  panos: Record<string, PanoRecord>,
  points: Point[],
  segments: Segment[],
  cameraHeight: CameraHeightState,
  settings: Settings,
  seed = 1337,
  rayFromRawClick?: Projection,
): Record<string, SegmentUncertainty> {
  const pointById = new Map<string, Point>(points.map((p) => [p.id, p]));
  const activeSegments = segments.filter((seg) => {
    const pa = pointById.get(seg.a);
    const pb = pointById.get(seg.b);
    return Boolean(pa?.estimate && pb?.estimate);
  });

  const out: Record<string, SegmentUncertainty> = {};
  if (activeSegments.length === 0) {
    return out;
  }

  // Collect points referenced by active segments
  const neededPointIds = new Set<string>();
  for (const seg of activeSegments) {
    neededPointIds.add(seg.a);
    neededPointIds.add(seg.b);
  }

  // Collect panos referenced by needed points
  const neededPanoIds = new Set<string>();
  for (const pid of neededPointIds) {
    const pt = pointById.get(pid);
    if (!pt) continue;
    for (const obs of pt.observations) {
      if (panos[obs.panoId]) {
        neededPanoIds.add(obs.panoId);
      }
    }
  }

  const rng = createRng(seed);
  const nSamples = settings.uncertainty.samples;
  const u = settings.uncertainty;
  const heightSigma =
    cameraHeight.source === 'calibrated'
      ? u.cameraHeightCalibratedSigma
      : u.cameraHeightDefaultSigma;
  // Systematic error in the screen projection (focal length): one draw per sample, shared by
  // every click, because a wrong focal length biases all clicks the same way.
  const focalSigma =
    settings.focalCalibration && settings.focalCalibration.length > 0
      ? u.focalRelSigmaCalibrated
      : u.focalRelSigmaDefault;
  let focalScale = 1;
  const baseRay = (obs: Observation): { heading: number; pitch: number } => {
    if (
      rayFromRawClick &&
      obs.raw &&
      typeof obs.viewHeading === 'number' &&
      typeof obs.viewPitch === 'number'
    ) {
      const r = rayFromRawClick(obs.raw, obs.viewHeading, obs.viewPitch, settings, focalScale);
      return { heading: r.headingDeg, pitch: r.pitchDeg };
    }
    return { heading: obs.heading, pitch: obs.pitch };
  };

  const horizBuckets = new Map<string, number[]>();
  const heightBuckets = new Map<string, number[]>();
  const d3Buckets = new Map<string, number[]>();
  for (const seg of activeSegments) {
    horizBuckets.set(seg.id, []);
    heightBuckets.set(seg.id, []);
    d3Buckets.set(seg.id, []);
  }

  const panoPerturb = new Map<
    string,
    { de: number; dn: number; dHeading: number; dPitch: number }
  >();
  const solvedPoints = new Map<string, EnuPoint>();

  // Map each single-view 'vertical' point to its paired base ground point in an active segment
  const verticalBaseByPoint = new Map<string, string>();
  for (const seg of activeSegments) {
    const pa = pointById.get(seg.a);
    const pb = pointById.get(seg.b);
    if (!pa?.estimate || !pb?.estimate) continue;
    if (pa.estimate.method === 'vertical' && pb.estimate.method !== 'vertical') {
      verticalBaseByPoint.set(pa.id, pb.id);
    } else if (pb.estimate.method === 'vertical' && pa.estimate.method !== 'vertical') {
      verticalBaseByPoint.set(pb.id, pa.id);
    }
  }

  for (let s = 0; s < nSamples; s++) {
    for (const panoId of neededPanoIds) {
      panoPerturb.set(panoId, {
        de: nextGaussian(rng) * (panos[panoId].pose?.positionSigmaM ?? u.positionMSigma),
        dn: nextGaussian(rng) * (panos[panoId].pose?.positionSigmaM ?? u.positionMSigma),
        dHeading: nextGaussian(rng) * (panos[panoId].pose?.headingSigmaDeg ?? u.headingDegSigma),
        dPitch: nextGaussian(rng) * (panos[panoId].pose?.tiltSigmaDeg ?? u.pitchDegSigma),
      });
    }
    focalScale = 1 + nextGaussian(rng) * focalSigma;
    const sampleHeight = Math.max(0.5, cameraHeight.value + nextGaussian(rng) * heightSigma);

    solvedPoints.clear();
    // Pass A: triangulated & ground points
    for (const pid of neededPointIds) {
      const pt = pointById.get(pid);
      if (!pt || !pt.estimate || pt.estimate.method === 'vertical') continue;

      if (pt.estimate.method === 'triangulated' && pt.observations.length >= 2) {
        const obsList = [];
        for (const obs of pt.observations) {
          const pano = panos[obs.panoId];
          const pp = panoPerturb.get(obs.panoId);
          if (!pano || !pp) continue;
          const clickSigma = obs.sigmaDeg > 0 ? obs.sigmaDeg : 0.08;
          const r = baseRay(obs);
          obsList.push({
            camera: {
              e: pano.enu.e + pp.de,
              n: pano.enu.n + pp.dn,
              z: pano.enu.z,
            },
            headingDeg: r.heading + pp.dHeading + nextGaussian(rng) * clickSigma,
            pitchDeg: r.pitch + pp.dPitch + nextGaussian(rng) * clickSigma,
          });
        }
        const res = triangulatePoint(obsList, settings.thresholds);
        if (res.ok) {
          solvedPoints.set(pid, res.enu);
        }
      } else if (pt.observations.length >= 1) {
        const obs = pt.observations[0];
        const pano = panos[obs.panoId];
        const pp = panoPerturb.get(obs.panoId);
        if (!pano || !pp) continue;
        const clickSigma = obs.sigmaDeg > 0 ? obs.sigmaDeg : 0.08;
        const r = baseRay(obs);
        const gp = estimateGroundPoint(
          {
            e: pano.enu.e + pp.de,
            n: pano.enu.n + pp.dn,
            z: pano.enu.z,
          },
          r.heading + pp.dHeading + nextGaussian(rng) * clickSigma,
          r.pitch + pp.dPitch + nextGaussian(rng) * clickSigma,
          Math.max(0.3, sampleHeight + nextGaussian(rng) * (u.groundLevelSigmaM ?? 0)),
          settings.thresholds,
        );
        if (gp.ok) {
          solvedPoints.set(pid, gp.enu);
        }
      }
    }

    // Pass B: single-view vertical points above a ground point
    for (const pid of neededPointIds) {
      const pt = pointById.get(pid);
      if (!pt || !pt.estimate || pt.estimate.method !== 'vertical') continue;
      const baseId = verticalBaseByPoint.get(pid);
      const baseEnu = baseId ? solvedPoints.get(baseId) : undefined;
      const obs = pt.observations[0];
      const pano = obs ? panos[obs.panoId] : undefined;
      const pp = obs ? panoPerturb.get(obs.panoId) : undefined;
      if (!baseEnu || !obs || !pano || !pp) continue;
      const clickSigma = obs.sigmaDeg > 0 ? obs.sigmaDeg : 0.08;
      const r = baseRay(obs);
      const vp = estimateVerticalPointAbove(
        {
          e: pano.enu.e + pp.de,
          n: pano.enu.n + pp.dn,
          z: pano.enu.z,
        },
        baseEnu,
        r.heading + pp.dHeading + nextGaussian(rng) * clickSigma,
        r.pitch + pp.dPitch + nextGaussian(rng) * clickSigma,
      );
      if (vp.ok) {
        solvedPoints.set(pid, vp.enu);
      }
    }

    for (const seg of activeSegments) {
      const pa = solvedPoints.get(seg.a);
      const pb = solvedPoints.get(seg.b);
      if (!pa || !pb) continue;
      horizBuckets.get(seg.id)?.push(distance2D(pa, pb));
      heightBuckets.get(seg.id)?.push(Math.abs(pb.z - pa.z));
      d3Buckets.get(seg.id)?.push(distance3D(pa, pb));
    }
  }

  for (const seg of activeSegments) {
    const pa = pointById.get(seg.a)!.estimate!;
    const pb = pointById.get(seg.b)!.estimate!;
    const detHoriz = distance2D(pa.enu, pb.enu);
    const detHeight = Math.abs(pb.enu.z - pa.enu.z);
    const det3D = distance3D(pa.enu, pb.enu);

    // Web GPS poses may reject most draws. Never report a false ±0 in that case.
    if (
      panos[pointById.get(seg.a)!.observations[0]?.panoId]?.pose &&
      horizBuckets.get(seg.id)!.length < nSamples / 2
    )
      continue;
    const hStats = summarizeSamples(horizBuckets.get(seg.id) ?? []);
    const zStats = summarizeSamples(heightBuckets.get(seg.id) ?? []);
    const d3Stats = summarizeSamples(d3Buckets.get(seg.id) ?? []);

    const status: 'ground' | 'triangulated' =
      pa.method === 'triangulated' && pb.method === 'triangulated' ? 'triangulated' : 'ground';

    // Report the actual solution; Monte Carlo only supplies the spread.
    out[seg.id] = {
      lengthHorizontal: detHoriz,
      sigmaHorizontal: hStats.sigma,
      heightDiff: detHeight,
      sigmaHeight: zStats.sigma,
      length3D: det3D,
      sigma3D: d3Stats.sigma,
      status,
      quality: worstQuality(pa.quality, pb.quality),
    };
  }

  return out;
}

export interface NeighbourRecommendation {
  panoId: string;
  angleDeg: number;
  distanceM: number;
  sameDate: boolean;
  score: number;
}

/**
 * Score candidate neighbouring panoramas for triangulating a single-view point.
 * Prefers 25-70° sight-line angle, same capture date, and camera distance < 30 m.
 */
export function scoreBestNeighbour(
  firstCamera: EnuPoint,
  firstHeadingDeg: number,
  firstPitchDeg: number,
  estimatedDepthM: number,
  existingPanoIds: Set<string>,
  referenceDate: string | undefined,
  candidates: PanoRecord[],
): NeighbourRecommendation | null {
  const th = firstHeadingDeg * DEG_TO_RAD;
  const ph = firstPitchDeg * DEG_TO_RAD;
  const target: EnuPoint = {
    e: firstCamera.e + estimatedDepthM * Math.sin(th) * Math.cos(ph),
    n: firstCamera.n + estimatedDepthM * Math.cos(th) * Math.cos(ph),
    z: firstCamera.z + estimatedDepthM * Math.sin(ph),
  };

  const v1e = target.e - firstCamera.e;
  const v1n = target.n - firstCamera.n;
  const len1 = Math.hypot(v1e, v1n);
  if (len1 < 0.5) return null;

  let best: NeighbourRecommendation | null = null;
  for (const cand of candidates) {
    if (existingPanoIds.has(cand.panoId)) continue;
    if (!cand.isGoogle) continue;

    const v2e = target.e - cand.enu.e;
    const v2n = target.n - cand.enu.n;
    const len2 = Math.hypot(v2e, v2n);
    if (len2 < 0.5) continue;

    const dot = Math.max(-1, Math.min(1, (v1e * v2e + v1n * v2n) / (len1 * len2)));
    const angleDeg = Math.acos(dot) * RAD_TO_DEG;
    if (angleDeg < 8 || angleDeg > 130) continue;

    const camStep = distance2D(firstCamera, cand.enu);
    if (camStep < 1.5 || camStep > 45) continue;

    let score = 0;
    if (angleDeg >= 25 && angleDeg <= 70) {
      score += 100 - Math.abs(angleDeg - 45) * 0.6;
    } else if (angleDeg >= 15 && angleDeg < 25) {
      score += 65 + (angleDeg - 15) * 2;
    } else if (angleDeg > 70 && angleDeg <= 105) {
      score += 75 - (angleDeg - 70) * 1.2;
    } else {
      score += 30;
    }

    const sameDate = Boolean(referenceDate && cand.imageDate && referenceDate === cand.imageDate);
    if (sameDate) score += 35;
    if (len2 <= 30) score += 15;
    else score -= (len2 - 30) * 0.8;

    if (!best || score > best.score) {
      best = {
        panoId: cand.panoId,
        angleDeg,
        distanceM: len2,
        sameDate,
        score,
      };
    }
  }

  return best;
}
