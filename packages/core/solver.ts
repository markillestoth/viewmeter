import { calibrateCameraHeight } from './calibration';
import type { Projection } from './uncertainty';
import { toRay } from './rays';
import { RAD_TO_DEG, normalizeHeadingDeg, shortestAngleDiffDeg } from './geo';
import { estimateGroundPoint, estimateVerticalPointAbove } from './groundPlane';
import { DEFAULT_PX_PER_DEG, triangulatePoint, type TriangulationObs } from './triangulate';
import { computeSegmentUncertainties } from './uncertainty';
import type { Observation, Point, Session, Settings } from './types';

/** Screen px per degree recorded for an observation (older sessions: derived from sigma). */
function obsPxPerDeg(obs: Observation, settings: Settings): number {
  if (obs.pxPerDeg && obs.pxPerDeg > 0) return obs.pxPerDeg;
  if (obs.sigmaDeg > 0) return settings.uncertainty.clickPxSigma / obs.sigmaDeg;
  return DEFAULT_PX_PER_DEG;
}

/**
 * Recompute all point estimates (triangulation -> camera height calibration -> ground estimates)
 * and all segment lengths + Monte Carlo uncertainties in-place.
 */
export function recomputeSession(
  session: Session,
  settings: Settings,
  rayFromRawClick?: Projection,
): void {
  // Pass 0: re-derive sight lines from raw clicks so a new view calibration applies to
  // points that were placed before it.
  for (const point of session.points) {
    for (const obs of point.observations) {
      if (
        rayFromRawClick &&
        obs.raw &&
        typeof obs.viewHeading === 'number' &&
        typeof obs.viewPitch === 'number'
      ) {
        const ray = rayFromRawClick(obs.raw, obs.viewHeading, obs.viewPitch, settings);
        obs.heading = ray.headingDeg;
        obs.pitch = ray.pitchDeg;
      }
    }
  }

  // Pass 1: solve points with >= 2 valid observations via multi-view triangulation
  for (const point of session.points) {
    point.solveError = undefined;
    if (point.observations.length < 2) {
      point.estimate = undefined;
      continue;
    }
    const obsInputs: TriangulationObs[] = [];
    for (const obs of point.observations) {
      const pano = session.panos[obs.panoId];
      if (!pano) continue;
      const ray = toRay(obs);
      obsInputs.push({
        camera: pano.enu,
        headingDeg: ray.bearingDeg,
        pitchDeg: ray.elevationDeg,
        pxPerDeg: obsPxPerDeg(obs, settings),
      });
    }
    const tri = triangulatePoint(obsInputs, settings.thresholds);
    if (tri.ok) {
      const dates = new Set(
        point.observations
          .map((o) => session.panos[o.panoId]?.imageDate)
          .filter((d): d is string => !!d),
      );
      if (dates.size > 1) {
        tri.warnings.push(
          `Views come from different capture dates (${[...dates].sort().join(', ')}). Camera alignments may differ across dates. Prefer panoramas from one sequence.`,
        );
      }
      point.estimate = {
        enu: tri.enu,
        method: 'triangulated',
        quality: tri.quality,
        residualH: tri.residualH,
        spreadV: tri.spreadV,
        maxAngleDeg: tri.maxAngleDeg,
        reprojPx: tri.reprojPx,
        views: tri.views,
        verified: tri.views >= 3 && tri.quality === 'good',
        warnings: tri.warnings,
      };
      continue;
    }

    const reasonMap: Record<typeof tri.reason, string> = {
      too_few_obs: 'Need at least 2 views.',
      ill_conditioned: 'Sight lines are nearly identical; move farther sideways.',
      behind_camera:
        'The two clicks cannot be the same spot (their sight lines meet behind a camera).',
      parallel_rays: `Sight lines cross at under ${settings.thresholds.minTriangulateAngleDeg}°; use a panorama farther to the side.`,
    };
    point.solveError = reasonMap[tri.reason];
    point.estimate = undefined;

    // A ground point can still fall back to its one-view ground estimate, labelled as such.
    // Anything else gets no estimate rather than a made-up one.
    const firstObs = point.observations[0];
    const firstPano = firstObs ? session.panos[firstObs.panoId] : undefined;
    if (point.onGround && firstObs && firstPano) {
      const gp = estimateGroundPoint(
        firstPano.enu,
        firstObs.heading,
        firstObs.pitch,
        session.cameraHeight.value,
        settings.thresholds,
      );
      if (gp.ok) {
        point.estimate = {
          enu: gp.enu,
          method: 'ground',
          quality: 'poor',
          views: 1,
          warnings: [point.solveError, ...gp.warnings],
        };
      }
    }
  }

  // Pass 2: calibrate camera height from good triangulated ground points
  if (!session.cameraHeight.lockedDefault) {
    session.cameraHeight = calibrateCameraHeight(
      session.points,
      settings.defaultCameraHeight,
      settings.thresholds.cameraHeightAcceptMin,
      settings.thresholds.cameraHeightAcceptMax,
      session.panos,
    );
  } else {
    session.cameraHeight = {
      value: settings.defaultCameraHeight,
      source: 'default',
      samples: [],
      lockedDefault: true,
    };
  }

  // Pass 3: solve single-view ground points using the active camera height
  for (const point of session.points) {
    if (point.observations.length !== 1) continue;
    const obs = point.observations[0];
    const pano = session.panos[obs.panoId];
    if (!pano || !point.onGround) {
      point.estimate = undefined;
      continue;
    }
    const gp = estimateGroundPoint(
      pano.enu,
      obs.heading,
      obs.pitch,
      session.cameraHeight.value,
      settings.thresholds,
    );
    if (gp.ok) {
      point.estimate = {
        enu: gp.enu,
        method: 'ground',
        quality: gp.warnings.length > 0 ? 'poor' : 'fair',
        views: 1,
        warnings: gp.warnings,
      };
    } else {
      point.estimate = undefined;
    }
  }

  // Pass 3b: estimate one-view "top" points directly above a paired base point (one-view
  // ground estimate or triangulated) when the top was clicked straight above the base.
  const pointById = new Map<string, Point>(session.points.map((p) => [p.id, p]));
  for (const seg of session.segments) {
    const pa = pointById.get(seg.a);
    const pb = pointById.get(seg.b);
    if (!pa || !pb) continue;

    const pairs: Array<[Point, Point]> = [
      [pa, pb],
      [pb, pa],
    ];
    for (const [basePt, topPt] of pairs) {
      if (
        !basePt.estimate ||
        basePt.estimate.method === 'vertical' ||
        topPt.observations.length !== 1 ||
        topPt.estimate
      ) {
        continue;
      }
      const obsTop = topPt.observations[0];
      const pano = session.panos[obsTop.panoId];
      if (!pano) continue;
      const base = basePt.estimate.enu;
      const bearingToBase = normalizeHeadingDeg(
        Math.atan2(base.e - pano.enu.e, base.n - pano.enu.n) * RAD_TO_DEG,
      );
      const dH = Math.hypot(base.e - pano.enu.e, base.n - pano.enu.n);
      const pitchToBase = Math.atan2(base.z - pano.enu.z, dH) * RAD_TO_DEG;
      if (
        Math.abs(shortestAngleDiffDeg(obsTop.heading, bearingToBase)) >
          settings.thresholds.verticalHeadingTolDeg ||
        obsTop.pitch <= pitchToBase
      ) {
        continue;
      }
      const vp = estimateVerticalPointAbove(pano.enu, base, obsTop.heading, obsTop.pitch);
      if (vp.ok) {
        topPt.estimate = {
          enu: vp.enu,
          method: 'vertical',
          quality: basePt.estimate.quality,
          views: 1,
          warnings: [],
        };
      }
    }
  }

  // Pass 4: compute segment lengths & Monte Carlo uncertainties
  const uncertainties = computeSegmentUncertainties(
    session.panos,
    session.points,
    session.segments,
    session.cameraHeight,
    settings,
    1337,
    rayFromRawClick,
  );

  for (const seg of session.segments) {
    const u = uncertainties[seg.id];
    if (!u) {
      seg.result = undefined;
      continue;
    }

    const ea = pointById.get(seg.a)?.estimate;
    const eb = pointById.get(seg.b)?.estimate;
    const reproj = [ea?.reprojPx, eb?.reprojPx].filter((v): v is number => typeof v === 'number');

    let resolvedMode: 'horizontal' | 'vertical' | '3d';
    if (seg.mode !== 'auto') {
      resolvedMode = seg.mode;
    } else if (u.heightDiff > u.lengthHorizontal * 1.5) {
      resolvedMode = 'vertical';
    } else if (u.heightDiff < u.lengthHorizontal * 0.25) {
      resolvedMode = 'horizontal';
    } else {
      resolvedMode = '3d';
    }

    const length =
      resolvedMode === 'vertical'
        ? u.heightDiff
        : resolvedMode === '3d'
          ? u.length3D
          : u.lengthHorizontal;
    const sigma =
      resolvedMode === 'vertical'
        ? u.sigmaHeight
        : resolvedMode === '3d'
          ? u.sigma3D
          : u.sigmaHorizontal;

    seg.result = {
      resolvedMode,
      lengthHorizontal: u.lengthHorizontal,
      heightDiff: u.heightDiff,
      length3D: u.length3D,
      length,
      sigma,
      sigmaHorizontal: u.sigmaHorizontal,
      sigmaHeight: u.sigmaHeight,
      sigma3D: u.sigma3D,
      status: u.status,
      quality: u.quality,
      views: Math.min(ea?.views ?? 1, eb?.views ?? 1),
      ...(reproj.length ? { reprojPx: Math.max(...reproj) } : {}),
      verified: Boolean(ea?.verified && eb?.verified),
    };
  }
}
