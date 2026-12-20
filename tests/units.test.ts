import { expect, test } from 'vitest';
import { onRequestGet } from '../functions/api/units';
import { browserUnit, preference, regionalUnit } from '../apps/web/units';

test('manual settings and old saved values stay valid', () => {
  expect(['ft','m',null,'invalid'].map(preference)).toEqual(['ft','m','auto','auto']);
});
test('browser region is independent of language', () => {
  expect(['en-US','es-US','en-GB','hu-HU','en-CA','en','bad locale'].map(browserUnit))
    .toEqual(['ft','ft','m','m','m','m','m']);
});
test.each(['US','HU','FR','GB','CA','JP','XX','T1',undefined])('country %s', async country => {
  const response = onRequestGet({request:{cf:{country}}});
  expect(response.headers.get('cache-control')).toContain('no-store');
  const unknown = !country || country === 'XX' || country === 'T1';
  expect(response.status).toBe(unknown ? 204 : 200);
  expect(await response.text()).toBe(unknown ? '' : country === 'US' ? 'ft' : 'm');
});
test('country takes precedence and static or offline responses fall back', async () => {
  expect(await regionalUnit('m', async () => new Response('ft'))).toBe('ft');
  expect(await regionalUnit('ft', async () => new Response('m'))).toBe('m');
  expect(await regionalUnit('ft', async () => new Response('<html>'))).toBe('ft');
  expect(await regionalUnit('m', async () => { throw Error('offline'); })).toBe('m');
});
