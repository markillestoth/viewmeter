import { expect, test, vi } from 'vitest';
import { provider, ImageryLimit } from '@viewmeter/providers/imagery';
test('rate limits pause one imagery API across instances and expire', async () => {
  vi.useFakeTimers();
  const request = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '5' } }))
    .mockResolvedValueOnce(Response.json({ data: [] }))
    .mockResolvedValueOnce(Response.json({ features: [] }));
  vi.stubGlobal('fetch', request);
  const cache = { read: async () => null, write: async () => {} };
  const search = (kind: 'pnx' | 'mly') =>
    provider(kind, '', cache).nearest({ lat: 1, lng: 1 }, 100);
  try {
    await expect(search('pnx')).rejects.toThrow(ImageryLimit);
    await expect(search('pnx')).rejects.toThrow(ImageryLimit);
    await expect(search('mly')).resolves.toEqual([]);
    expect(request).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(5100);
    await expect(search('pnx')).resolves.toEqual([]);
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
