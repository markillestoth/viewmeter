import { afterEach, expect, it, vi } from 'vitest';
import { provider, type Photo } from '@viewmeter/providers/imagery';
import { PanoramaAvailability, PreviewUnavailable } from '../apps/web/panoramax';

const origin = { lng: -122.422, lat: 37.78 };
const uuid = 'ad9d14c0-68c8-4b05-a637-0fdc654e3c8a';
const make = (id: string, host: string) => ({
  id,
  collection: 'sf',
  geometry: { coordinates: [origin.lng, origin.lat] },
  properties: {
    'pers:interior_orientation': { field_of_view: 360 },
    'view:azimuth': 348,
    datetime: '2026-01-01T00:00:00Z',
  },
  links: [{ rel: 'license', href: 'https://creativecommons.org/licenses/by-sa/4.0/' }],
  assets: {
    sd: { href: 'https://' + host + '/' + id + '/sd.jpg' },
    hd: { href: 'https://' + host + '/' + id + '/hd.jpg' },
  },
});
const photo = { id: 'pnx:' + uuid, preview: 'https://images.example/sd.jpg' } as Photo;
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('keeps working hosts selectable when a catalogued server fails TLS', async () => {
  const features = [
    make(uuid, 'images.example'),
    make('ab', 'images.example'),
    make('cd', 'other.example'),
  ];
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ features }))
    .mockResolvedValueOnce(Response.json({ features: [features[0]] }))
    .mockRejectedValue(new TypeError('Failed to fetch'));
  vi.stubGlobal('fetch', request);
  const service = provider('pnx', '', { read: async () => null, write: async () => {} });
  const refs = await service.nearest(origin, 100);
  const selected = await service.load(refs[0].id, origin);
  expect(selected.camera.heading).toBe(348);
  expect(new URL(request.mock.calls[0][0]).searchParams.get('filter')).toBe('field_of_view=360');
  const status = new PanoramaAvailability();
  await expect(status.preview(selected)).rejects.toThrow(PreviewUnavailable);
  expect(refs.filter(status.available).map((r) => r.id)).toEqual(['pnx:cd']);
  await expect(status.preview(selected)).rejects.toThrow(PreviewUnavailable);
  expect(request).toHaveBeenCalledTimes(3);
  status.reset();
  expect(refs.filter(status.available)).toHaveLength(3);
});

it('isolates a deleted photo and allows retry after a minute', async () => {
  vi.useFakeTimers();
  const status = new PanoramaAvailability();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
  await expect(status.preview(photo)).rejects.toMatchObject({ hostWide: false });
  expect(status.available(photo)).toBe(false);
  expect(status.available({ id: 'pnx:another', imageHost: 'images.example' })).toBe(true);
  vi.advanceTimersByTime(60001);
  expect(status.available(photo)).toBe(true);
});
it('reuses the preview bytes and rejects HTML error pages', async () => {
  const status = new PanoramaAvailability();
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(new Response(new Blob(['image'], { type: 'image/jpeg' })))
      .mockResolvedValueOnce(new Response('offline', { headers: { 'Content-Type': 'text/html' } })),
  );
  expect((await status.preview(photo)).type).toBe('image/jpeg');
  await expect(status.preview(photo)).rejects.toThrow(PreviewUnavailable);
});
