import { get, set, update } from 'idb-keyval';
import { z } from 'zod';
import type { Survey, Location } from '@viewmeter/core/survey';
const n = z.number(),
  id = z.string().regex(/^(mly:\d+|pnx:[a-f0-9-]{36})$/i);
const loc = z.object({
  lat: n.min(-90).max(90),
  lng: n.min(-540).max(540),
  px: n.nonnegative().optional(),
  snap: z.boolean().optional(),
});
const camera = z.object({
  heading: n,
  residual: n.optional(),
  enu: z.object({ e: n, n, z: n }),
  rotation: z.tuple([n, n, n, n]),
  poseSource: z.enum(['gps-track', 'user-registered', 'exif', 'sfm']),
  headingSigmaDeg: n.positive(),
  tiltSigmaDeg: n.positive(),
  positionSigmaM: n.nonnegative(),
  sequenceId: z.string(),
  capturedAt: z.string(),
  cluster: z.string().optional(),
});
const schema = z.object({
  origin: loc,
  center: loc,
  zoom: n.min(0).max(22),
  active: id.optional(),
  accuracy: n.min(0.1).max(100),
  cameraHeight: n.min(0.3).max(10),
  cameras: z.record(id, camera),
  routes: z.array(n.int().min(0).max(249)).max(250).optional(),
  areas: z.array(n.int().min(0).max(249)).max(250).optional(),
  names: z.array(z.string().max(60)).max(250).optional(),
  paths: z.array(z.array(loc).min(2).max(2000)).max(250),
  points: z
    .array(
      z.object({
        anchor: loc.optional(),
        ground: z.boolean(),
        rays: z
          .array(
            z.object({
              imageId: id,
              bearingDeg: n,
              elevationDeg: n.min(-90).max(90),
              sigmaDeg: n.positive(),
              sphere: z.object({ yaw: n, pitch: n.min(-1.571).max(1.571) }).optional(),
            }),
          )
          .min(1)
          .max(50),
      }),
    )
    .max(250),
  lines: z
    .array(z.object({ a: n.int().nonnegative(), b: n.int().nonnegative(), height: z.boolean() }))
    .max(250),
});
export type Saved = Survey & { routes?: number[]; names?: string[]; areas?: number[]; center: Location; zoom: number; active?: string };
export async function encode(s: Saved) {
  const bytes = new Uint8Array(
    await new Response(
      new Blob([JSON.stringify(schema.parse(s))])
        .stream()
        .pipeThrough(new CompressionStream('deflate')),
    ).arrayBuffer(),
  );
  return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}
export async function decode(hash: string): Promise<Saved> {
  if (hash.length > 200000) throw Error('Oversized link');
  const data = Uint8Array.from(atob(hash.replaceAll('-', '+').replaceAll('_', '/')), (s) =>
    s.charCodeAt(0),
  );
  const reader = new Blob([data])
    .stream()
    .pipeThrough(new DecompressionStream('deflate'))
    .getReader();
  let raw = '',
    decoder = new TextDecoder();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    raw += decoder.decode(value, { stream: true });
    if (raw.length > 1000000) {
      await reader.cancel();
      throw Error('Oversized session');
    }
  }
  const s = schema.parse(JSON.parse(raw + decoder.decode()));
  if (
    s.points.some((p) => p.rays.some((r) => !s.cameras[r.imageId])) ||
    s.lines.some((l) => !s.points[l.a] || !s.points[l.b])
  )
    throw Error('Broken references');
  return s;
}
export const cache = {
  read: (key: string) => get('photo:' + key),
  write: (key: string, data: unknown) => set('photo:' + key, data),
};
type Recent = { time: number; hash: string; count: number; key: number };
export const recent = () => get<Recent[]>('recent').then((v) => v ?? []);
export const remember = (item: Recent) =>
  update<Recent[]>('recent', (items) =>
    [item, ...(items ?? []).filter((i) => i.key !== item.key)].slice(0, 10),
  );
