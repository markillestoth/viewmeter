// Only the official site loads the hosted tracker. Never pass app state to it.
type EventName =
  | 'area-complete' | 'no-imagery' | 'height-start' | 'height-pair'
  | 'first-measurement'
  | 'github-star-click'
  | 'copy-link'
  | 'copy-markdown'
  | 'native-share'
  | 'export-png'
  | 'visible-time';
type Tracker = {
  track: (build: (defaults: Record<string, unknown>) => object) => Promise<unknown>;
};

export function officialSite(origin: string) {
  return origin === 'https://viewmeter.org' || origin === 'https://www.viewmeter.org';
}

export function payload(
  { website, hostname, screen, language }: Record<string, unknown>,
  name?: EventName,
  seconds?: number,
) {
  return {
    website,
    hostname,
    screen,
    language,
    url: '/',
    title: 'ViewMeter',
    ...(name ? { name } : {}),
    ...(name === 'visible-time' && seconds !== undefined ? { data: { seconds } } : {}),
  };
}

let tracker: Tracker | undefined;
let measured = false;
export function track(name?: EventName, seconds?: number) {
  if (!tracker || (name === 'first-measurement' && measured)) return;
  if (name === 'first-measurement') measured = true;
  try {
    void tracker.track((defaults) => payload(defaults, name, seconds)).catch(() => {});
  } catch {
    /* Tracking must never interrupt a measurement. */
  }
}

export function startAnalytics() {
  if (
    !import.meta.env.PROD ||
    !officialSite(location.origin) ||
    ['1', 'yes'].includes(navigator.doNotTrack ?? '') ||
    (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl
  )
    return;
  const script = document.createElement('script');
  script.src = 'https://cloud.umami.is/script.js';
  script.defer = true;
  script.referrerPolicy = 'no-referrer';
  script.dataset.websiteId = 'e558a387-e0c7-41a8-88c9-b837af943e3e';
  script.dataset.autoTrack = 'false';
  script.dataset.excludeHash = 'true';
  script.dataset.excludeSearch = 'true';
  script.dataset.doNotTrack = 'true';
  script.onload = () => {
    tracker = (window as Window & { umami?: Tracker }).umami;
    track();
    let start = document.hidden ? undefined : performance.now();
    const flush = () => {
      if (start === undefined) return;
      const seconds = Math.round((performance.now() - start) / 1000);
      start = undefined;
      if (seconds > 0) track('visible-time', seconds);
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) flush();
      else start ??= performance.now();
    });
    window.addEventListener('pagehide', flush);
  };
  document.head.append(script);
}
