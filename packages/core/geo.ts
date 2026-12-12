import type { EnuPoint, LatLng } from './types';

export const EARTH_RADIUS_M = 6371008.8;
export const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;

/**
 * Convert WGS84 lat/lng to local East/North meters relative to `origin`.
 * Accurate well below 1 m within a few kilometers of `origin`.
 */
export function latLngToEnu(
  point: LatLng,
  origin: LatLng
): { e: number; n: number } {
  const k = DEG_TO_RAD * EARTH_RADIUS_M;
  const cosLat = Math.cos(origin.lat * DEG_TO_RAD);
  return {
    e: (point.lng - origin.lng) * cosLat * k,
    n: (point.lat - origin.lat) * k,
  };
}

/**
 * Inverse of `latLngToEnu`: convert local East/North meters back to WGS84 lat/lng.
 */
export function enuToLatLng(e: number, n: number, origin: LatLng): LatLng {
  const k = DEG_TO_RAD * EARTH_RADIUS_M;
  const cosLat = Math.cos(origin.lat * DEG_TO_RAD);
  return {
    lat: origin.lat + n / k,
    lng: origin.lng + e / (cosLat * k),
  };
}

export function distance2D(
  a: Pick<EnuPoint, 'e' | 'n'>,
  b: Pick<EnuPoint, 'e' | 'n'>
): number {
  return Math.hypot(b.e - a.e, b.n - a.n);
}

export function distance3D(a: EnuPoint, b: EnuPoint): number {
  return Math.hypot(b.e - a.e, b.n - a.n, b.z - a.z);
}

/** Wrap heading into [0, 360). */
export function normalizeHeadingDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/** Signed shortest angular difference a - b in (-180, 180]. */
export function shortestAngleDiffDeg(a: number, b: number): number {
  let diff = ((a - b + 540) % 360) - 180;
  if (diff <= -180) diff += 360;
  return diff;
}
