import { expect, test } from 'vitest';
import { encode, decode, type Saved } from '../../apps/web/storage';
test('compressed session preserves measurements and strips unrelated credentials', async () => {
  const origin = { lat: 37, lng: -122 };
  const s: Saved = {
    origin,
    center: origin,
    zoom: 17,
    paths: [[origin, { lat: 38, lng: -122, snap: true }]],
    points: [],
    lines: [],
    cameras: {},
    accuracy: 1,
    cameraHeight: 2,
  };
  const input = { ...s, token: 'private' };
  const hash = await encode(input);
  expect(hash).toEqual(await encode(s));
  expect(hash).toMatch(/^[a-zA-Z0-9_-]+$/);
  expect(await decode(hash)).toEqual(s);
  await expect(decode('malformed')).rejects.toThrow();
  await expect(
    decode(await encode({ ...s, lines: [{ a: 1, b: 2, height: true }] })),
  ).rejects.toThrow();
});
