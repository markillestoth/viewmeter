import { containsClick } from './dimensions';
import { Map as GLMap, ScaleControl, Point, type StyleSpecification } from 'maplibre-gl';
import type { Location } from '@viewmeter/core/survey';
import 'maplibre-gl/dist/maplibre-gl.css';

const darkPaint: Record<string, Record<string, string>> = {
  land: { 'background-color': '#1b252e' },
  park: { 'fill-color': '#1c3b34' },
  green: { 'fill-color': '#214538' },
  water: { 'fill-color': '#102e48' },
  roads: { 'line-color': '#303d49' },
  building: { 'fill-color': '#3b4955', 'fill-outline-color': '#647581' },
  outline: { 'line-color': '#70818c' },
  street: { 'text-color': '#c7d4df', 'text-halo-color': '#24303b' },
  place: { 'text-color': '#f2f7fa', 'text-halo-color': '#15212a' },
  poi: { 'text-color': '#bbe0d8', 'text-halo-color': '#22303b' },
};
export function darkMode() {
  return document.documentElement.dataset.theme !== 'light';
}
const style: StyleSpecification = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    osm: {
      type: 'vector',
      url: 'https://tiles.openfreemap.org/planet',
      attribution:
        'OpenFreeMap · <a href="https://openstreetmap.org/copyright">© OpenStreetMap contributors</a>',
    },
    us: {
      type: 'raster',
      tileSize: 512,
      minzoom: 13,
      maxzoom: 18,
      bounds: [-125, 24, -66, 50],
      tiles: [
        'https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=512,512&format=jpg&f=image',
      ],
    },
    nl: {
      type: 'raster',
      tileSize: 256,
      minzoom: 10,
      maxzoom: 19,
      bounds: [3.2, 50.7, 7.3, 53.6],
      tiles: [
        'https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg',
      ],
    },
  },
  layers: [
    { id: 'land', type: 'background', paint: { 'background-color': '#edece5' } },
    {
      id: 'park',
      source: 'osm',
      'source-layer': 'park',
      type: 'fill',
      paint: { 'fill-color': '#cde3c2' },
    },
    {
      id: 'green',
      source: 'osm',
      'source-layer': 'landcover',
      type: 'fill',
      paint: { 'fill-color': '#bfdfb8' },
    },
    {
      id: 'water',
      source: 'osm',
      'source-layer': 'water',
      type: 'fill',
      paint: { 'fill-color': '#a4d6ed' },
    },
    {
      id: 'roads',
      source: 'osm',
      'source-layer': 'transportation',
      type: 'line',
      paint: {
        'line-color': '#fff',
        'line-width': [
          'interpolate',
          ['exponential', 2],
          ['zoom'],
          10,
          0.6,
          18,
          [
            'match',
            ['get', 'class'],
            ['path', 'track', 'service'],
            6,
            ['primary', 'secondary', 'motorway'],
            50,
            31,
          ],
        ],
      },
    },
    { id: 'us', type: 'raster', source: 'us', layout: { visibility: 'none' } },
    { id: 'nl', type: 'raster', source: 'nl', layout: { visibility: 'none' } },
    {
      id: 'building',
      type: 'fill',
      source: 'osm',
      'source-layer': 'building',
      minzoom: 13,
      paint: { 'fill-color': '#d2d6d4', 'fill-outline-color': '#98a3a0' },
    },
    {
      id: 'outline',
      type: 'line',
      source: 'osm',
      'source-layer': 'building',
      minzoom: 15,
      paint: { 'line-color': '#96a29f', 'line-width': 1.2 },
    },
    {
      id: 'street',
      type: 'symbol',
      source: 'osm',
      'source-layer': 'transportation_name',
      minzoom: 12,
      layout: {
        'symbol-placement': 'line',
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Regular'],
        'text-size': 13,
        'text-max-angle': 24,
      },
      paint: { 'text-color': '#50605f', 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
    },
    {
      id: 'place',
      type: 'symbol',
      source: 'osm',
      'source-layer': 'place',
      maxzoom: 16,
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Regular'],
        'text-size': 15,
      },
      paint: { 'text-color': '#173838', 'text-halo-color': 'white', 'text-halo-width': 2 },
    },
    {
      id: 'poi',
      type: 'symbol',
      source: 'osm',
      'source-layer': 'poi',
      minzoom: 16,
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Regular'],
        'text-size': 12,
        'text-padding': 18,
        'text-max-width': 10,
      },
      paint: { 'text-color': '#35514d', 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
    },
  ],
};
function themedStyle() {
  const next = structuredClone(style);
  if (darkMode())
    for (const layer of next.layers) {
      if (darkPaint[layer.id]) Object.assign(layer.paint!, darkPaint[layer.id]);
    }
  return next;
}
export function refreshPalette(map: GLMap, photo: boolean) {
  if (!map.getLayer('land')) return;
  for (const layer of style.layers) {
    const colors = darkPaint[layer.id];
    if (!colors) continue;
    for (const [property, dark] of Object.entries(colors)) {
      const light = (layer.paint as Record<string, unknown>)[property];
      map.setPaintProperty(layer.id, property, darkMode() ? dark : light);
    }
  }
  aerial(map, photo);
}
export function createMap(center: Location, zoom: number) {
  const map = new GLMap({
    container: 'map',
    attributionControl: { compact: true },
    center,
    zoom,
    style: themedStyle(),
    maxPitch: 0,
    dragRotate: false,
    canvasContextAttributes: { preserveDrawingBuffer: true },
    maxZoom: 22,
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(scale, 'bottom-left');
  new ResizeObserver(() => map.resize()).observe(map.getContainer());
  return map;
}
export function aerialSource(map: GLMap) {
  const { lat, lng } = map.getCenter();
  return lat >= 24 && lat <= 50 && lng >= -125 && lng <= -66
    ? 'us'
    : lat >= 50.7 && lat <= 53.6 && lng >= 3.2 && lng <= 7.3
      ? 'nl'
      : null;
}
export function aerial(map: GLMap, on: boolean) {
  for (const id of ['us', 'nl']) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
  map.setPaintProperty('building', 'fill-opacity', on ? 0.06 : 1);
  map.setPaintProperty(
    'outline',
    'line-color',
    on ? '#fff' : darkMode() ? darkPaint.outline['line-color'] : '#96a29f',
  );
  map.setPaintProperty('outline', 'line-opacity', on ? 0.72 : 1);
}
export function rings(map: GLMap, p: Point, r: number) {
  const at = map.unproject(p);
  return map
    .queryRenderedFeatures(
      [
        [p.x - r, p.y - r],
        [p.x + r, p.y + r],
      ],
      { layers: ['building'] },
    )
    .flatMap((f) => {
      const g = f.geometry;
      return (
        g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []
      ).filter((poly: number[][][]) => r > 0 || containsClick(poly,at))
       .map((poly: number[][][]) => poly[0].map(([lng, lat]) => ({ lng, lat, snap: true })));
    });
}
export function pick(map: GLMap, p: Point, snap: boolean): Location {
  const free = map.unproject(p);
  const px = (40030229 * Math.cos((free.lat * Math.PI) / 180)) / (512 * 2 ** map.getZoom());
  if (!snap) return { ...free, px };
  const polygons = rings(map, p, 12);
  let best = 12.001,
    hit: Location | undefined;
  for (const v of polygons.flat()) {
    const d = map.project(v).dist(p);
    if (d < best) {
      best = d;
      hit = v;
    }
  }
  if (hit) return { ...hit, px };
  for (const ring of polygons)
    for (let i = 1; i < ring.length; i++) {
      const a = map.project(ring[i - 1]),
        b = map.project(ring[i]),
        v = b.sub(a);
      const t = Math.max(
        0,
        Math.min(1, ((p.x - a.x) * v.x + (p.y - a.y) * v.y) / (v.x * v.x + v.y * v.y || 1)),
      );
      const q = a.add(v.mult(t));
      if (q.dist(p) < best) {
        hit = { ...map.unproject(q), snap: true };
        best = q.dist(p);
      }
    }
  return { ...(hit ?? free), px };
}
export const scale = new ScaleControl({ maxWidth: 90 });
