import './examples.css';
import { startAnalytics, track } from './analytics';
import { landmarks } from './landmarks';
import { svg, render } from 'lit-html';

startAnalytics();
document.querySelector('.star')?.addEventListener('click', () => track('github-star-click'));
const node = document.querySelector<HTMLElement>('#map');
const item = landmarks.find((l) => l.slug === node?.dataset.slug);
if (node && item) {
  const error = node.querySelector('output')!;
  async function display() {
    const { createMap } = await import('./map');
    const { NavigationControl } = await import('maplibre-gl');
    const { center, paths, zoom } = item!.session;
    const [a, b] = paths[0];
    const map = createMap(center, zoom);
    map.scrollZoom.disable();
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    const reset = () =>
      map.fitBounds(item!.bounds, {
        padding: Math.min(80, node!.clientWidth / 5),
        duration: 0,
        maxZoom: 19,
      });
    document.querySelector('#reset')!.addEventListener('click', reset);
    const line = document.querySelector<SVGSVGElement>('#line')!;
    function draw() {
      const p = map.project(a),
        q = map.project(b);
      render(
        svg`<g stroke="#112c2c" stroke-width="7"><line x1=${p.x} y1=${p.y} x2=${q.x} y2=${q.y}/>
      <line x1=${p.x} y1=${p.y} x2=${q.x} y2=${q.y} stroke="#aff68a" stroke-width="4"/>
      ${[p, q].map((point) => svg`<circle cx=${point.x} cy=${point.y} r="7" fill="#aff68a" stroke-width="2"/>`)}</g>
      <g transform="translate(${(p.x + q.x) / 2},${(p.y + q.y) / 2})"><rect x="-46" y="-15" width="92" height="30" rx="9" fill="#aff68a"/><text y="5" text-anchor="middle" fill="#12281d">${item!.length.toFixed(2)} m</text></g>`,
        line,
      );
    }
    map.on('move', draw);
    map.on('resize', reset);
    map.on('error', (e) => {
      if ((e as { sourceId?: string }).sourceId === 'osm') error.hidden = false;
    });
    map.on('idle', () => {
      if (
        map.areTilesLoaded() &&
        map.getSource('osm') &&
        map.queryRenderedFeatures({ layers: ['building'] }).length
      )
        error.hidden = true;
    });
    reset();
    draw();
  }
  void display().catch(() => {
    error.hidden = false;
  });
}
