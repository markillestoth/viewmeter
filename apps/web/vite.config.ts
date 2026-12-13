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
self.oninstall=e=>e.waitUntil(caches.open(name).then(c=>c.addAll(${JSON.stringify(assets)})));
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==name).map(k=>caches.delete(k)))));
self.onfetch=e=>{if(e.request.method==='GET'&&e.request.url.startsWith(self.registration.scope))e.respondWith(caches.open(name).then(c=>c.match(e.request)).then(r=>r||fetch(e.request)))}
`,
        });
      },
    },
  ],
}));
