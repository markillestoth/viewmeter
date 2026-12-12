import { defineConfig } from 'vite';
import { createHash } from 'node:crypto';
export default defineConfig({
  base: './',
  server: { watch: { usePolling: true, interval: 500 } },
  plugins: [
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
          ...Object.keys(bundle)
            .filter((k) => k.startsWith('assets/'))
            .map((k) => './' + k),
        ];
        const rev = createHash('sha256').update(JSON.stringify(assets)).digest('hex').slice(0, 12);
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
});
