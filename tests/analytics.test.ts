import { expect, it } from 'vitest';
import { officialSite, payload } from '../apps/web/analytics';

it('keeps local development, previews and forks out of analytics', () => {
  expect(officialSite('https://viewmeter.org')).toBe(true);
  expect(officialSite('https://www.viewmeter.org')).toBe(true);
  for (const origin of [
    'http://localhost:5173',
    'https://viewmeter.pages.dev',
    'https://viewmeter.org.example.org',
    'http://viewmeter.org',
  ])
    expect(officialSite(origin)).toBe(false);
});
it('sends only allowlisted fields for pageviews and events', () => {
  const defaults = { website: 'id', hostname: 'viewmeter.org', screen: '390x844', language: 'en' };
  const sensitive = {
    ...defaults,
    url: '/?q=address#session',
    title: 'location',
    referrer: 'private',
    data: { token: 'secret' },
    id: 'user',
  };
  const page = { ...defaults, url: '/', title: 'ViewMeter' };
  expect(payload(sensitive)).toEqual(page);
  expect(payload(sensitive, 'copy-markdown', 21)).toEqual({ ...page, name: 'copy-markdown' });
  expect(payload(sensitive, 'visible-time', 21)).toEqual({
    ...page,
    name: 'visible-time',
    data: { seconds: 21 },
  });
});

import { vi } from 'vitest';
import { startAnalytics, track } from '../apps/web/analytics';

it('loads once on startup, sends one measurement event and counts visible intervals once', () => {
  const page = Object.assign(new EventTarget(), { hidden: false });
  const script = { dataset: {}, onload: () => {} };
  const append = vi.fn();
  const events: object[] = [];
  const win = Object.assign(new EventTarget(), {
    umami: {
      track: async (build: (fields: object) => object) => {
        events.push(build({ url: '/?q=private#session', referrer: 'private' }));
      },
    },
  });
  const now = vi.spyOn(performance, 'now').mockReturnValue(500);
  try {
    vi.stubEnv('PROD', true);
    vi.stubGlobal('location', { origin: 'https://viewmeter.org' });
    vi.stubGlobal('navigator', { globalPrivacyControl: true });
    vi.stubGlobal('window', win);
    vi.stubGlobal(
      'document',
      Object.assign(page, { createElement: () => script, head: { append } }),
    );
    startAnalytics();
    expect(append).not.toHaveBeenCalled();
    vi.stubGlobal('navigator', { doNotTrack: '1' });
    startAnalytics();
    expect(append).not.toHaveBeenCalled();
    vi.stubGlobal('navigator', {});
    startAnalytics();
    expect(append).toHaveBeenCalledWith(script);
    expect(script.dataset).toMatchObject({
      autoTrack: 'false',
      excludeHash: 'true',
      excludeSearch: 'true',
    });
    script.onload();
    track('first-measurement');
    track('first-measurement');
    now.mockReturnValue(5500);
    page.hidden = true;
    page.dispatchEvent(new Event('visibilitychange'));
    win.dispatchEvent(new Event('pagehide'));
    expect(events).toHaveLength(3);
    expect(events[0]).toMatchObject({ url: '/' });
    expect(events[1]).toMatchObject({ name: 'first-measurement' });
    expect(events[2]).toMatchObject({ name: 'visible-time', data: { seconds: 5 } });
    expect(JSON.stringify(events)).not.toContain('private');
  } finally {
    now.mockRestore();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
