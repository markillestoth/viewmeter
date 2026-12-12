import { afterEach, test, expect, vi } from 'vitest';
import { geocoder } from '../apps/web/geocode';
afterEach(() => {
  vi.unstubAllGlobals();
});
test('coordinate input works without any API during rate limiting', async () => {
  const lookup = geocoder(),
    signal = new AbortController().signal;
  const request = vi
    .fn()
    .mockResolvedValue(new Response(null, { status: 429, headers: { 'Retry-After': '60' } }));
  vi.stubGlobal('fetch', request);
  await expect(lookup('Amsterdam', signal)).rejects.toThrow(/limit/);
  await expect(lookup('Boston', signal)).rejects.toThrow(/paused/);
  expect((await lookup('37.78, -122.41', signal))[0].geometry.coordinates).toEqual([
    -122.41, 37.78,
  ]);
  expect(await lookup('95, -270', signal)).toEqual([]);
  expect(request).toHaveBeenCalledTimes(1);
});
test('repeated searches use only a per-session memory cache', async () => {
  const request = vi.fn().mockResolvedValue(Response.json({ features: [] }));
  vi.stubGlobal('fetch', request);
  const lookup = geocoder(),
    signal = new AbortController().signal;
  await lookup('Amsterdam', signal);
  await lookup(' amsterdam ', signal);
  expect(request).toHaveBeenCalledTimes(1);
});
