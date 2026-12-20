import { examples, inputs, routes } from './example-pages';
import { defineConfig, type UserConfig } from 'vite';
import { createHash } from 'node:crypto';
async function starCount() {
  if (!process.env.CF_PAGES) return 0;
  try {
    const res = await fetch('https://api.github.com/repos/markillestoth/viewmeter', {
      signal: AbortSignal.timeout(3000),
    });
    if (res.ok) return ((await res.json()) as { stargazers_count: number }).stargazers_count;
  } catch {
    /* The repository count is optional. */
  }
  return 0;
}
export default defineConfig(async (): Promise<UserConfig> => ({
  define: { 'import.meta.env.VITE_STAR_COUNT': JSON.stringify(await starCount()) },
  build: { rollupOptions: { input: inputs } },
  base: './',
  server: { watch: { usePolling: true, interval: 500 } },
  plugins: [
    examples(),
    {
      name: 'offline-shell',
      generateBundle(_, bundle) {
        const assets = [
          './',
          './index.html',
          './icon.svg',
          './mapillary.webp',
          './manifest.webmanifest',
          './192.png',
          './512.png',
          ...routes.map((route) => './' + route),
          ...Object.keys(bundle)
            .filter((k) => k.startsWith('assets/'))
            .map((k) => './' + k),
        ];
        const rev = createHash('sha256')
          .update(
            JSON.stringify([
              assets,
              Object.values(bundle)
                .filter((file) => file.type === 'asset' && file.fileName.endsWith('.html'))
                .map((file) => (file.type === 'asset' ? file.source : '')),
            ]),
          )
          .digest('hex')
          .slice(0, 12);
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: `
const prefix='viewmeter-'+self.registration.scope, name=prefix+'-${rev}';
self.oninstall = event => event.waitUntil((async () => {
  const cache = await caches.open(name);
  const paths = ${JSON.stringify(assets)};
  await cache.addAll(paths.map(path => new Request(new URL(path, self.registration.scope), {cache:'reload'})));
  for (const path of paths.filter(path => /[.](css|js)$/.test(path))) {
    const response = await cache.match(path);
    const type = response?.headers.get('content-type') || '';
    if (path.endsWith('.css') ? !type.includes('text/css') : !type.includes('javascript')) {
      await caches.delete(name);
      throw new Error('Invalid asset during deployment');
    }
  }
  await self.skipWaiting();
})());
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==name).map(k=>caches.delete(k)))));
self.onfetch = event => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.registration.scope)) return;
  if (new URL(req.url).pathname.startsWith('/api/')) return;
  event.respondWith((async () => {
    const cache = await caches.open(name);
    if (req.mode === 'navigate') {
      try { return await fetch(req); }
      catch { return await cache.match(req, {ignoreSearch:true}) || Response.error(); }
    }
    return await cache.match(req) || fetch(req);
  })());
};
`,
        });
      },
    },
  ],
}));
