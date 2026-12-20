import type { LatLng } from '@viewmeter/core/types';
import { latLngToEnu } from '@viewmeter/core/geo';
import { distance, rotation, type Camera } from '@viewmeter/core/survey';

export interface Ref extends LatLng {
  id: string;
  sequence: string;
  imageHost?: string;
  captureDay?: string;
}
export interface Photo extends Ref {
  camera: Camera;
  preview: string;
  full: string;
  credit: string;
  license: string;
  licenseUrl: string;
  link: string;
  adjacent: string[];
  tiles?: {
    width: number;
    cols: number;
    rows: number;
    tileUrl: (col: number, row: number) => string;
  };
}
type Cache = {
  read: (key: string) => Promise<unknown>;
  write: (key: string, data: unknown) => Promise<void>;
};
type Item = {
  id: string;
  collection: string;
  geometry: { coordinates: number[] };
  properties: {
    'pers:interior_orientation'?: { field_of_view: number };
    'view:azimuth'?: number;
    'quality:horizontal_accuracy'?: number;
    'tiles:tile_matrix_sets'?: {
      geovisio: { tileMatrix: { matrixWidth: number; matrixHeight: number; tileWidth: number }[] };
    };
    datetime: string;
    license?: string;
    'geovisio:producer'?: string;
  };
  providers?: { name: string }[];
  links: { rel: string; href: string; id?: string }[];
  assets: { hd: { href: string }; sd: { href: string } };
  asset_templates?: { tiles?: { href: string } };
};
type Image = {
  id: string;
  is_pano: boolean;
  sequence: string;
  geometry: Item['geometry'];
  computed_geometry?: Item['geometry'];
  computed_compass_angle?: number;
  compass_angle?: number;
  captured_at: number;
  creator?: { username: string };
  thumb_2048_url: string;
  thumb_original_url: string;
  sfm_cluster?: { id: string };
  computed_altitude?: number;
};
const api = 'https://api.panoramax.xyz/api/search?',
  graph = 'https://graph.mapillary.com/';
// Share backoff across requests for a single API, including new provider instances.
const resumeAt = new Map<string, number>();
export class ImageryLimit extends Error {
  constructor() {
    super('Imagery requests paused. Try another source or use the map ruler.');
  }
}
async function json<T>(url: string): Promise<T> {
  const host = new URL(url).host;
  if (Date.now() < (resumeAt.get(host) ?? 0)) throw new ImageryLimit();
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (r.status === 429) {
    const retry = r.headers.get('Retry-After');
    const ms =
      retry && /^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry ?? '') - Date.now();
    resumeAt.set(host, Date.now() + Math.max(1000, Number.isFinite(ms) ? ms : 60000));
    throw new ImageryLimit();
  }
  if (!r.ok)
    throw Error(
      r.status === 401 || r.status === 403
        ? host === 'graph.mapillary.com'
          ? 'Check your Mapillary token.'
          : 'Panoramax access unavailable.'
        : 'Imagery service unavailable.',
    );
  return r.json();
}
function safe(url: string) {
  if (!url?.startsWith('https://')) throw Error('Missing secure image URL.');
  return url;
}
function ref(f: Item | Image): Ref {
  const pnx = 'collection' in f;
  const [lng, lat] = ((!pnx && f.computed_geometry) || f.geometry).coordinates;
  return {
    lng,
    lat,
    id: (pnx ? 'pnx:' : 'mly:') + f.id,
    sequence: pnx ? f.collection : f.sequence,
    ...(pnx ? { imageHost: new URL(f.assets.sd.href).host, captureDay: f.properties.datetime?.slice(0,10) } : {}),
  };
}
function sphere(f: Item) {
  return (
    f.properties['pers:interior_orientation']?.field_of_view === 360 &&
    URL.canParse(f.assets?.sd?.href) &&
    f.assets.sd.href.startsWith('https://') &&
    f.assets.hd?.href?.startsWith('https://')
  );
}
export function provider(kind: 'pnx' | 'mly', token: string, cache: Cache) {
  const key = encodeURIComponent(token);
  async function nearest(center: LatLng, radius: number) {
    const dy = Math.min(radius / 111195, 0.02),
      dx = Math.min(dy / Math.cos((center.lat * Math.PI) / 180), 0.05);
    const bbox = [center.lng - dx, center.lat - dy, center.lng + dx, center.lat + dy].join(',');
    const items =
      kind === 'pnx'
        ? (
            await json<{ features: Item[] }>(
              api + 'bbox=' + bbox + '&filter=field_of_view%3D360&limit=500',
            )
          ).features.filter(sphere)
        : (
            await json<{ data: Image[] }>(
              graph +
                'images?fields=id,sequence,is_pano,computed_geometry,geometry&bbox=' +
                bbox +
                '&is_pano=true&limit=500&access_token=' +
                key,
            )
          ).data.filter((i) => i.is_pano);
    return items
      .map(ref)
      .filter((r) => distance(center, r) <= radius)
      .sort((a, b) => distance(a, center) - distance(b, center));
  }
  async function load(id: string, origin: LatLng): Promise<Photo> {
    const raw = id.slice(4);
    if (!id.startsWith(kind + ':') || !/^[a-f0-9-]+$/i.test(raw)) throw Error('Unknown panorama.');
    const cached = (await cache.read(id).catch(() => null)) as {
      time: number;
      item: Item | Image;
    } | null;
    const item =
      cached && Date.now() - cached.time < 604800000
        ? cached.item
        : kind === 'pnx'
          ? (await json<{ features: Item[] }>(api + 'ids=' + raw)).features[0]
          : await json<Image>(
              graph +
                raw +
                '?fields=id,is_pano,computed_geometry,geometry,computed_compass_angle,compass_angle,computed_altitude,captured_at,sequence,creator,thumb_2048_url,thumb_original_url,sfm_cluster&access_token=' +
                key,
            );
    if (!item || item.id !== raw || !('collection' in item ? sphere(item) : item.is_pano))
      throw Error('This 360° image is no longer available.');
    if (item !== cached?.item) void cache.write(id, { time: Date.now(), item }).catch(() => {});
    const r = ref(item),
      pnx = 'collection' in item;
    const heading = pnx
      ? item.properties['view:azimuth']
      : (item.computed_compass_angle ?? item.compass_angle);
    if (heading == null || !Number.isFinite(heading))
      throw Error('No camera heading available for this photo.');
    const camera: Camera = {
      enu: { ...latLngToEnu(r, origin), z: pnx ? 0 : (item.computed_altitude ?? 0) },
      heading,
      rotation: rotation(heading),
      poseSource: 'gps-track',
      headingSigmaDeg: 3,
      tiltSigmaDeg: 2,
      positionSigmaM: pnx ? item.properties['quality:horizontal_accuracy'] || 4 : 4,
      sequenceId: r.sequence,
      capturedAt: pnx ? item.properties.datetime : new Date(item.captured_at).toISOString(),
      cluster: pnx ? undefined : item.sfm_cluster?.id,
    };
    if (!pnx)
      return {
        ...r,
        camera,
        preview: safe(item.thumb_2048_url),
        full: safe(item.thumb_original_url || item.thumb_2048_url),
        credit: 'Mapillary © ' + (item.creator?.username ?? 'contributor'),
        link: 'https://www.mapillary.com/app/?pKey=' + raw,
        license: 'CC BY-SA 4.0',
        licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
        adjacent: [],
      };
    const m = item.properties['tiles:tile_matrix_sets']?.geovisio?.tileMatrix[0],
      pattern = item.asset_templates?.tiles?.href;
    const license = item.links.find((l) => l.rel === 'license');
    if (!license) throw Error('Missing photo licence.');
    const tiles =
      m &&
      pattern &&
      Number.isInteger(Math.log2(m.matrixWidth)) &&
      m.matrixWidth === 2 * m.matrixHeight
        ? {
            width: m.matrixWidth * m.tileWidth,
            cols: m.matrixWidth,
            rows: m.matrixHeight,
            tileUrl: (x: number, y: number) =>
              safe(pattern).replace('{TileCol}', String(x)).replace('{TileRow}', String(y)),
          }
        : undefined;
    return {
      ...r,
      camera,
      tiles,
      preview: safe(item.assets.sd.href),
      full: safe(item.assets.hd.href),
      credit:
        'Panoramax © ' +
        (item.providers?.map((p) => p.name).join(' / ') ||
          item.properties['geovisio:producer'] ||
          'contributor'),
      license: item.properties.license || 'Photo licence',
      licenseUrl: safe(license.href),
      link: 'https://panoramax.xyz/#pic=' + raw,
      adjacent: item.links
        .filter((l) => (l.rel === 'prev' || l.rel === 'next') && l.id)
        .map((l) => 'pnx:' + l.id),
    };
  }
  async function neighbours(photo: Photo) {
    const refs = await nearest(photo, 80);
    return refs
      .filter((r) => r.id !== photo.id)
      .sort(
        (a, b) => Number(b.sequence === photo.sequence) - Number(a.sequence === photo.sequence),
      );
  }
  return { id: kind, nearest, neighbours, load };
}
