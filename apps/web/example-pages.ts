import { guides, guidePage } from './guides';
import { deflateSync } from 'node:zlib';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { landmarks } from './landmarks';

const site = 'https://viewmeter.org';
const repo = 'https://github.com/markillestoth/viewmeter';
export const routes = ['examples/', ...guides.map(g=>g[0]+'/'), ...landmarks.map((l) => 'examples/' + l.slug + '/')];
export const inputs = ['index.html', ...routes.map((r) => r + 'index.html')].map((path) =>
  resolve(import.meta.dirname, path),
);
export function mapLink(item: (typeof landmarks)[number]) {
  return '../../#' + deflateSync(JSON.stringify(item.session)).toString('base64url');
}
function page(route: string) {
  const item = landmarks.find((l) => route === 'examples/' + l.slug + '/');
  const root = item ? '../../' : '../';
  const heading = item?.title ?? 'Measure a landmark';
  const title = item
    ? heading + ' · ' + item.span + ' | ViewMeter'
    : 'Interactive map measurements | ViewMeter';
  const description = item
    ? item.note
    : 'Explore three real building footprints on an interactive map. Compare reference distances and measure your own with free, open-source ViewMeter.';
  const links = landmarks
    .filter((l) => l !== item)
    .map(
      (l) =>
        `<a class="card" href="${root}examples/${l.slug}/"><small>${l.city}</small><strong>${l.title}</strong><span>${l.span}</span><b>${l.length.toFixed(2)} m <i>↗</i></b></a>`,
    )
    .join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${title}</title><meta name="description" content="${description}">
    <link rel="canonical" href="${site}/${route}"><link rel="icon" href="${root}icon.svg">
    <meta property="og:title" content="${title}"><meta property="og:description" content="${description}">
    <meta property="og:type" content="website"><meta property="og:url" content="${site}/${route}">
    <script type="module" src="/examples.ts"></script></head>
    <body><header><a class="logo" href="${root}"><img src="${root}icon.svg" width="38" alt="">ViewMeter</a>
    <a class="star" href="${repo}" target="_blank" rel="noopener noreferrer"><span>Open source · </span>☆ Star on GitHub</a></header>
    <main>${
      item
        ? `<a class="back" href="../">← All examples</a>
    <section class="hero"><div><small>${item.city}</small><h1>${heading}</h1>
    <strong class="measure">${item.length.toFixed(2)} m</strong><h2>${item.span}</h2>
    <p>${description}</p><a class="cta" href="${mapLink(item)}">Open in ViewMeter →</a></div>
    <div id="map" data-slug="${item.slug}" aria-label="Interactive map of ${item.title}">
    <svg id="line" aria-hidden="true"></svg><button id="reset" type="button">Reset view</button>
    <output hidden>Map unavailable. You can still compare the distances below.</output></div></section>
    <section class="notes"><div><h2>Check the distance</h2>
    <p>The reference is <strong>${item.reference.toFixed(2)} m</strong> between the same two points in <a href="${item.source}">${item.dataset}</a>.
    ViewMeter uses a spherical Earth model. The reference uses the WGS84 ellipsoid. The ${Math.abs(item.length - item.reference).toFixed(2)} m difference compares the calculations only. Actual wall positions can differ.</p></div>
    <div><h2>Try it yourself</h2><p>${item.tip}</p></div></section><h2>More examples</h2>`
        : `<small>ViewMeter field guide</small><h1>${heading}</h1><p class="intro">${description}</p>`
    }
    <div class="cards">${links}</div>
    <h2>Try a measurement</h2>
    <div class="guide-links">${guides.map(([slug,mode,title]) =>
      `<a href="${root}${slug}/"><small>${mode}</small><strong>${title} ↗</strong></a>`).join('')}</div></main>
    <footer><a href="${root}">Measure another place →</a><a href="${repo}/blob/main/LICENSE">Open source · MIT license</a></footer></body></html>`;
}
export function examples(): Plugin {
  return {
    name: 'landmark-pages',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        const route = routes.find((r) => ctx.filename.endsWith('/' + r + 'index.html'));
        const guide = guides.find(g => route === g[0] + '/');
        return guide ? guidePage(guide) : route ? page(route) : html;
      },
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['', ...routes].map((r) => '<url><loc>' + site + '/' + r + '</loc></url>').join('')}</urlset>`,
      });
    },
  };
}
