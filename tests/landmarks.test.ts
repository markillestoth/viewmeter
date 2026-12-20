import { expect, test } from 'vitest';
import { landmarks } from '../apps/web/landmarks';
import { mapLink, routes } from '../apps/web/example-pages';
import { decode } from '../apps/web/storage';
import { ruler } from '@viewmeter/core/survey';

test('each example opens the same two endpoints and reading in the app', async () => {
  expect(new Set(routes).size).toEqual(10);
  for (const entry of landmarks) {
    const session = await decode(mapLink(entry).split('#')[1]);
    expect(session).toEqual(entry.session);
    const [a, b] = session.paths[0];
    expect(ruler(a, b, session.accuracy).length).toBe(entry.length);
    expect(Math.abs(entry.reference - entry.length)).toBeLessThan(0.25);
  }
});

test('the preview frames both points without crossing the antimeridian', () => {
  for (const item of landmarks) {
    const [west, south, east, north] = item.bounds;
    for (const p of item.session.paths[0]) {
      expect(p.lng).toBeGreaterThanOrEqual(west);
      expect(p.lng).toBeLessThanOrEqual(east);
      expect(p.lat).toBeGreaterThanOrEqual(south);
      expect(p.lat).toBeLessThanOrEqual(north);
    }
    expect(east - west).toBeLessThan(0.005);
    expect(north - south).toBeLessThan(0.005);
  }
});
