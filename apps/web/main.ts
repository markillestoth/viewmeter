import { browserUnit, preference, regionalUnit, type Preference } from './units';
import { PanoramaAvailability, PreviewUnavailable } from './panoramax';
import { deviceLocation } from './location';
import { markdownLink } from './share';
import { startAnalytics, track, officialSite } from './analytics';
import { geocoder } from './geocode';
import { html, render, svg, nothing } from 'lit-html';
import {
  createElement,
  Star,
  Ruler,
  Pentagon,
  Pencil,
  Printer,
  Building2,
  ScanEye,
  LocateFixed,
  MapPin,
  ArrowUpFromLine,
  Anchor,
  Share2,
  Search,
  Undo2,
  Plus,
  Minus,
  Magnet,
  Layers,
  Settings2,
  Sun,
  Moon,
  ChevronDown,
  X,
  Maximize2,
  Minimize2,
  ArrowRight,
  Compass,
  Copy,
  Download,
  List,
  History,
  CircleHelp,
  type IconNode,
} from 'lucide';
import { Point } from 'maplibre-gl';
import { darkMode, refreshPalette, createMap, aerial, aerialSource, pick, rings } from './map';
import { cache, encode, decode, recent, remember, type Saved } from './storage';
import { solve, distance, register, ruler, corrected, type Location } from '@viewmeter/core/survey';
import { enuToLatLng, DEG_TO_RAD as rad } from '@viewmeter/core/geo';
import type { RayObservation } from '@viewmeter/core/rays';
import { provider, ImageryLimit, type Ref } from '@viewmeter/providers/imagery';
import type { Street } from './street';
import './style.css';
import { dimensions, measure, simplePolygon } from './dimensions';
import { scale } from './map';

const el = (id: string) => document.getElementById(id)!;
const dialog = document.querySelector('dialog')!;
const icon = (node: IconNode, size = 19) =>
  createElement(node, { width: size, height: size, 'stroke-width': 1.9, 'aria-hidden': 'true' });
const toolTips:Record<string,string> = {
  Area:'Trace corners to measure area and perimeter (A)',
  Ruler:'Choose two points to measure distance (R)',
  Building:'Select a footprint for dimensions and edges (B)',
  Point:'Mark a point in a street photo (P)',
  Height:'Mark the base and top in a 360° photo (H)',
  Anchor:'Match a photo point to its position on the map',
};
const btn = (
  label: string,
  node: IconNode,
  action: () => unknown,
  text = '',
  active?: boolean,
  disabled = false,
) =>
  html`<button
    ?disabled=${disabled}
    title=${toolTips[label] || label}
    aria-label=${label}
    aria-pressed=${active === undefined ? nothing : String(active)}
    class=${active ? 'active' : ''}
    @click=${action}
  >
    ${icon(node)}${text}
  </button>`;
let unitMode = preference(localStorage.getItem('units'));
let automatic = browserUnit(navigator.language);
let imperial = (unitMode === 'auto' ? automatic : unitMode) === 'ft';
const fmt = (v:number) => measure(v,imperial);
const areaFmt = (v:number) => measure(v,imperial,true);
function displayUnits() {
  imperial = (unitMode === 'auto' ? automatic : unitMode) === 'ft';
  scale.setUnit(imperial ? 'imperial' : 'metric');
  const label = dialog.querySelector('option[value="auto"]');
  if (label) label.textContent = autoLabel();
  ui();
}
const autoLabel = () => automatic === 'ft' ? 'Auto · feet' : 'Auto · meters';
async function detectUnits() {
  automatic = await regionalUnit(automatic);
  if (unitMode === 'auto') displayUnits();
}
function setUnits(mode: Preference) {
  unitMode = mode;
  if (mode === 'auto') {
    localStorage.removeItem('units');
    void detectUnits();
  } else localStorage.setItem('units', mode);
  displayUnits();
}
function units() {
  setUnits(imperial ? 'm' : 'ft');
}
const entry = new URLSearchParams(location.search).get('tool');
let welcome = !location.hash && !entry && !localStorage.getItem('introduced');
function dismiss() {
  if (!welcome) return;
  welcome = false;
  localStorage.setItem('introduced','1');
  ui();
}
let draft: Location[] = [];
let extending: number | undefined;
const routeLength = (path:Location[]) => path.slice(1).reduce((sum,p,i)=>sum+distance(path[i],p),0);
let highlight: [number,number] | undefined;
function finishArea() {
  if (!simplePolygon(draft)) return notify('Use three distinct corners or more without crossing edges.');
  before();
  s.paths.push([...draft,draft[0]]);
  (s.areas ??= []).push(s.paths.length-1);
  track('first-measurement');
  track('area-complete');
  cancel();
  sheet = true;
  changed();
}
async function findViews() {
  const rev = ++query;
  coverageHint = 'Searching within 2 km…';
  ui();
  try {
    const refs = await source('pnx').nearest(map.getCenter(),2000);
    if (rev !== query) return;
    const next = refs.find(availability.available);
    if (next) {
      map.jumpTo({center:[next.lng,next.lat],zoom:18});
      return;
    }
    coverageHint = 'No views found within 2 km';
  } catch {
    if (rev === query) coverageHint = 'Panoramax unavailable';
  }
  ui();
}
let toastTimer = 0;
function notify(message: unknown) {
  el('toast').textContent = message instanceof Error ? message.message : String(message);
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (el('toast').textContent = ''), 5000);
}
function modal(title: string, body: unknown) {
  render(
    html`<div class="row">
        <h2 id="dialog-title">${title}</h2>
        ${btn('Close', X, () => dialog.close())}
      </div>
      ${body}`,
    dialog,
  );
  dialog.setAttribute('aria-labelledby', 'dialog-title');
  if (!dialog.open) dialog.showModal();
}
dialog.onclick = (e) => {
  if (e.target !== dialog) return;
  const box = dialog.getBoundingClientRect();
  if (
    e.clientX < box.left ||
    e.clientX > box.right ||
    e.clientY < box.top ||
    e.clientY > box.bottom
  )
    dialog.close();
};
const start = { lng: 2.3499, lat: 48.853 };
function fresh(): Saved {
  return {
    center: start,
    origin: start,
    zoom: innerWidth < 650 ? 16.7 : 17.45,
    cameras: {},
    paths: [],
    lines: [],
    points: [],
    accuracy: 1,
    cameraHeight: 2,
  };
}
let s = fresh(),
  key = Date.now(),
  solved = solve(s),
  revision = 0;
const historyStack: Saved[] = [];
const map = createMap(start, s.zoom);
const device = deviceLocation(map, notify, () => {
  if (device.visible) {
    sheet = false;
    full = false;
  }
  ui();
});
scale.setUnit(imperial ? 'imperial' : 'metric');
const modes = { Ruler, Building: Building2, Area: Pentagon, Point: MapPin, Height: ArrowUpFromLine, Anchor };
type Mode = keyof typeof modes;
let mode: Mode = 'Ruler',
  snap = true,
  coverage = false,
  satellite = false,
  full = false,
  sheet = false;
let first: Location | undefined,
  hover: Location | undefined,
  focus: number | undefined,
  base: number | undefined;
let street: Street | undefined,
  loading = false,
  opening = 0,
  nearby: Ref[] = [],
  dots: Ref[] = [],
  query = 0,
  coverageHint = '';
const token = () => localStorage.getItem('mly') || import.meta.env.VITE_MAPILLARY_TOKEN || '';
const availability = new PanoramaAvailability();
let retryPhoto: string | undefined;
let retryTimer = 0;
function clearFailure() {
  clearTimeout(retryTimer);
  retryPhoto = undefined;
}
const source = (id: string) => provider(id.startsWith('mly') ? 'mly' : 'pnx', token(), cache);
function snapshot() {
  s.center = map.getCenter();
  s.zoom = map.getZoom();
  return structuredClone(s);
}
function before() {
  historyStack.push(snapshot());
  if (historyStack.length > 40) historyStack.shift();
}
function cancel() {
  draft = [];
  extending = undefined;
  highlight = undefined;
  first = hover = undefined;
  focus = base = undefined;
}
function undo() {
  if (draft.length) { draft.pop(); ui(); return; }
  if (first) {
    cancel();
    ui();
    return;
  }
  const prev = historyStack.pop();
  if (prev) {
    if (street && !prev.cameras[street.photo.id]) closeStreet();
    const active = street?.photo.id;
    s = prev;
    s.active = active;
    if (street && active) street.correct(s.cameras[active]);
    cancel();
    changed();
  }
}
async function persist() {
  const rev = ++revision;
  try {
    const copy = snapshot(),
      hash = await encode(copy);
    if (rev !== revision) return;
    history.replaceState(null, '', '#' + hash);
    const count = s.paths.length + s.points.length;
    if (count) await remember({ time: Date.now(), hash, count, key });
  } catch {
    notify('Could not save this session locally.');
  }
}
function changed() {
  solved = solve(s);
  ui();
  void persist();
}
function select(m: Mode) {
  dismiss();
  if (m === 'Height') track('height-start');
  cancel();
  mode = m;
  sheet = false;
  if (m === 'Anchor') {
    focus = s.points.map((p) => !!p.anchor).lastIndexOf(false);
    if (focus < 0) focus = undefined;
    full = false;
  }
  if (m === 'Ruler' || m === 'Area' || m === 'Building') {
    if (loading && !street) {
      opening++;
      loading = false;
    }
    full = false;
    coverage = false;
    void updateCoverage();
  } else if (!street && !coverage) {
    coverage = true;
    void updateCoverage();
  }
  ui();
}
function closeStreet() {
  clearFailure();
  opening++;
  loading = false;
  street?.close();
  street = undefined;
  s.active = undefined;
  nearby = [];
  full = false;
  cancel();
  mode = 'Ruler';
  coverage = false;
  void updateCoverage();
  void persist();
}
async function openStreet(id: string) {
  const seq = ++opening;
  loading = true;
  sheet = false;
  ui();
  try {
    const [photo, { Street }] = await Promise.all([
      source(id).load(id, s.origin),
      import('./street'),
    ]);
    if (seq !== opening) return;
    // Download before closing a working view, changing the survey origin or adding a camera.
    const preview = id.startsWith('pnx:') ? await availability.preview(photo) : undefined;
    if (seq !== opening) return;
    clearFailure();
    if (!Object.keys(s.cameras).length) {
      s.origin = { lat: photo.lat, lng: photo.lng };
      photo.camera.enu.e = photo.camera.enu.n = 0;
    }
    const camera = s.cameras[id] ?? photo.camera;
    if (focus !== undefined && mode === 'Point') {
      const firstCamera = s.cameras[s.points[focus].rays[0].imageId];
      if (Math.hypot(firstCamera.enu.e - camera.enu.e, firstCamera.enu.n - camera.enu.n) > 150) {
        notify('Select a panorama within 150 m of the first view.');
        loading = false;
        ui();
        return;
      }
    }
    street?.close();
    street = undefined;
    nearby = [];
    s.active = id;
    s.cameras[id] = camera;
    document.body.classList.add('split');
    street = new Street(photo, camera, (p) => place(street!.ray(p)), draw);
    if (mode === 'Ruler' || mode === 'Area' || mode === 'Building') mode = 'Point';
    if (base !== undefined) {
      focus = base;
      base = undefined;
      mode = 'Point';
    }
    first = undefined;
    hover = undefined;
    map.resize();
    map.easeTo({ center: photo, zoom: Math.max(map.getZoom(), 17.4), duration: 320 });
    ui();
    const url = preview && URL.createObjectURL(preview);
    try {
      await street.start(url);
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
    if (seq !== opening) return;
    loading = false;
    changed();
    const refs = await source(id)
      .neighbours(photo)
      .catch(() => []);
    if (seq === opening) {
      nearby = refs;
      ui();
    }
  } catch (e) {
    if (seq !== opening) return;
    if (e instanceof PreviewUnavailable) {
      loading = false;
      clearFailure();
      retryPhoto = id;
      if (coverage && mode === 'Ruler') mode = 'Point';
      retryTimer = window.setTimeout(() => {
        clearFailure();
        ui();
      }, 60000);
      void cache.write(id, null).catch(() => {});
      ui();
      notify(e.message);
      return;
    }
    if (!street || street.photo.id === id) {
      await cache.write(id, null).catch(() => {});
      if (seq !== opening) return;
      closeStreet();
    }
    loading = false;
    ui();
    notify(
      e instanceof TypeError
        ? 'Unable to load the image. Check the connection or choose another dot.'
        : e,
    );
  }
}
async function updateCoverage() {
  const rev = ++query;
  const show = coverage && map.getZoom() >= 15;
  if (!coverage) {
    clearFailure();
    availability.reset();
  }
  if (map.getLayer('mly')) map.setLayoutProperty('mly', 'visibility', show ? 'visible' : 'none');
  dots = [];
  coverageHint = show ? 'Finding views…' : 'Zoom in to see views';
  ui();
  if (!show) return;
  await new Promise((resolve) => setTimeout(resolve, 300));
  if (rev !== query) return;
  const center = map.getCenter(),
    radius = Math.min(800, distance(center, map.getBounds().getNorthEast()));
  try {
    const refs = await source('pnx').nearest(center, radius);
    if (rev !== query) return;
    dots = refs;
    if (!refs.length && !token()) track('no-imagery');
    if (retryPhoto && !street && refs.length && refs.every(availability.available)) clearFailure();
    coverageHint = refs.length ? '' : 'No Panoramax views nearby';
  } catch (e) {
    if (rev === query)
      coverageHint =
        e instanceof ImageryLimit ? 'Panoramax paused · try Ruler' : 'Panoramax unavailable';
  }
  ui();
}
function addCoverage() {
  if (!token()) return;
  map.addSource('mly', {
    type: 'vector',
    tiles: [
      'https://tiles.mapillary.com/maps/vtp/mly1_public/2/{z}/{x}/{y}?access_token=' +
        encodeURIComponent(token()),
    ],
    minzoom: 14,
    maxzoom: 14,
    attribution: '© <a href="https://mapillary.com">Mapillary</a>',
  });
  map.addLayer({
    id: 'mly',
    type: 'circle',
    source: 'mly',
    'source-layer': 'image',
    minzoom: 15,
    filter: ['==', ['get', 'is_pano'], true],
    layout: { visibility: 'none' },
    paint: {
      'circle-color': '#078754',
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 15, 1.4, 19, 5],
      'circle-stroke-color': '#fff',
      'circle-stroke-width': 0.7,
    },
  });
}
function place(ray: RayObservation) {
  if (!street?.ready || loading) return;
  if (mode === 'Ruler' || mode === 'Area' || mode === 'Building') {
    notify('Choose Point or Height to measure in a photo.');
    return;
  }
  if (focus !== undefined && mode === 'Point') {
    const p = s.points[focus];
    const start = s.cameras[p.rays[0].imageId].enu;
    if (Math.hypot(start.e - street.camera.enu.e, start.n - street.camera.enu.n) > 150) {
      notify('Choose a closer panorama.');
      return;
    }
    if (p.rays.some((r) => r.imageId === ray.imageId)) {
      notify('Choose a different panorama for the next view.');
      return;
    }
    before();
    p.rays.push(ray);
    focus = undefined;
    changed();
    sheet = true;
    ui();
    return;
  }
  const top = mode === 'Height' && base !== undefined;
  if (top) {
    const r = s.points[base!].rays[0];
    if (ray.elevationDeg <= r.elevationDeg) {
      notify('Choose a point above the base.');
      return;
    }
    ray.bearingDeg = r.bearingDeg;
    ray.sphere!.yaw = r.sphere!.yaw;
  }
  before();
  const i = s.points.push({ rays: [ray], ground: !top && ray.elevationDeg < -2 }) - 1;
  if (mode === 'Height') {
    if (top) {
      s.lines.push({ a: base!, b: i, height: true });
      track('height-pair');
      track('first-measurement');
      base = undefined;
      sheet = true;
    } else base = i;
  } else if (mode === 'Anchor') {
    focus = i;
    full = false;
  } else sheet = true;
  changed();
}
// Capture an endpoint before MapLibre begins a pan. Commit only on release.
const canvas = map.getCanvas();
let drag: {k:number; i:number; id:number; start:Point; original:Location; moved:boolean} | undefined;
const localPoint = (e:PointerEvent) => {
  const box = canvas.getBoundingClientRect();
  return new Point(e.clientX-box.left,e.clientY-box.top);
};
canvas.addEventListener('pointerdown',e=>{
  if (mode!=='Ruler' || first || e.button!==0 || drag || !e.isPrimary) return;
  const start=localPoint(e);
  for (let k=s.paths.length-1;k>=0;k--) {
    const path=s.paths[k];
    if (path.length!==2 && !s.routes?.includes(k)) continue;
    const i=path.findIndex(p=>map.project(p).dist(start)<11);
    if (i<0) continue;
    drag={k,i,id:e.pointerId,start,original:path[i],moved:false};
    canvas.setPointerCapture(e.pointerId);
    map.dragPan.disable();
    e.preventDefault();
    return;
  }
});
canvas.addEventListener('pointermove',e=>{
  if (!drag || drag.id!==e.pointerId || (!drag.moved && localPoint(e).dist(drag.start)<4)) return;
  drag.moved=true;
  s.paths[drag.k][drag.i]=pick(map,localPoint(e),snap);
  draw();
});
function stopDrag(e:PointerEvent) {
  if (!drag || drag.id!==e.pointerId) return;
  const {k,i,original,moved}=drag;
  drag=undefined;
  map.dragPan.enable();
  if (!moved || !s.paths[k]) return;
  const path=s.paths[k], next=path[i];
  path[i]=original;
  if (e.type==='pointerup' && ![path[i-1],path[i+1]].some(p=>p && distance(p,next)<.05)) {
    before();
    path[i]=next;
    changed();
  } else draw();
}
canvas.addEventListener('pointerup',stopDrag);
canvas.addEventListener('pointercancel',stopDrag);
canvas.addEventListener('lostpointercapture',stopDrag);
map.on('click', (e) => {
  if (!map.getLayer('building')) return;
  const p = e.point;
  if (
    coverage &&
    (mode !== 'Anchor' || focus === undefined) &&
    mode !== 'Ruler' &&
    mode !== 'Area' && mode !== 'Building'
  ) {
    const blue = dots
      .filter(availability.available)
      .filter((r) => map.project(r).dist(p) < 10)
      .sort((a, b) => map.project(a).dist(p) - map.project(b).dist(p))[0];
    const green =
      map.getLayer('mly') &&
      map
        .queryRenderedFeatures(
          [
            [p.x - 6, p.y - 6],
            [p.x + 6, p.y + 6],
          ],
          { layers: ['mly'] },
        )
        .map((f) => {
          const [lng, lat] = f.geometry.type === 'Point' ? f.geometry.coordinates : [0, 0];
          return { properties: f.properties, d: map.project([lng, lat]).dist(p) };
        })
        .sort((a, b) => a.d - b.d)[0];
    if (blue || green) {
      void openStreet(
        blue && (!green || map.project(blue).dist(p) <= green.d)
          ? blue.id
          : 'mly:' + green!.properties.id,
      );
      return;
    }
  }
  dismiss();
  const pt = pick(map, p, snap);
  if (mode === 'Area') {
    if (draft.length >= 3 && map.project(draft[0]).dist(p) < 10) return finishArea();
    if (draft.length >= 500 || draft.some(v => distance(v,pt)<.05))
      return notify('Choose a new corner or finish the shape.');
    if (draft.length && distance(draft[0],pt)>10000)
      return notify('Keep corners within 10 km of the first point.');
    draft.push(pt);
    sheet = false;
    ui();
    return;
  }
  if (mode === 'Building') {
    const outline = rings(map, p, 0).sort((a, b) => {
      const area = (ring: Location[]) =>
        Math.abs(
          ring.slice(1).reduce((sum, q, i) => sum + ring[i].lng * q.lat - ring[i].lat * q.lng, 0),
        );
      return area(b) - area(a);
    })[0];
    if (!outline) {
      notify('Choose a shaded footprint. Zoom in for more detail.');
      return;
    }
    before();
    s.paths.push(outline);
    track('first-measurement');
    sheet = true;
  } else if (mode === 'Ruler') {
    if (!first) {
      first = pt;
      hover = undefined;
      sheet = false;
      ui();
      return;
    }
    if (distance(first, pt) < 0.05) {
      notify('Choose a different end point.');
      return;
    }
    before();
    if (extending !== undefined) {
      s.paths[extending].push(pt);
      if (!(s.routes ??= []).includes(extending)) s.routes.push(extending);
    } else s.paths.push([first, pt]);
    track('first-measurement');
    cancel();
    sheet = true;
  } else if (mode === 'Anchor' && focus !== undefined) {
    before();
    s.points[focus].anchor = pt;
    focus = undefined;
    sheet = true;
  } else {
    notify(
      mode === 'Anchor' ? 'Place a point in the photo first.' : 'Select a panorama dot on the map.',
    );
    return;
  }
  changed();
});
map.on('mousemove', (e) => {
  if ((mode === 'Ruler' || mode === 'Area') && map.getLayer('building')) {
    hover = pick(map, e.point, snap);
    draw();
  }
});
map.on('mouseout', () => {
  hover = undefined;
  draw();
});
map.on('move', draw);
map.on('moveend', () => {
  if (!map.getLayer('building')) return;
  if (satellite && (!aerialSource(map) || map.getZoom() < 13)) {
    satellite = false;
    aerial(map, false);
  }
  if (coverage) void updateCoverage();
  ui();
});
let mapUnavailable = false;
map.on('error', (event) => {
  const e = event as { sourceId?: string };
  if (e.sourceId === 'osm' && navigator.onLine) {
    if (!mapUnavailable)
      notify('Map tiles unavailable. Try again later or use aerial imagery where available.');
    mapUnavailable = true;
  } else if (e.sourceId === 'mly') {
    if ((event.error as { status?: number })?.status === 429 && map.getLayer('mly')) {
      map.removeLayer('mly');
      map.removeSource('mly');
      notify('Mapillary paused. Panoramax is still available. Reload later to retry.');
      ui();
    } else notify('Mapillary unavailable. Check your token or try again later.');
  } else if (e.sourceId === 'us' || e.sourceId === 'nl')
    notify('Aerial tile unavailable. The street map is still usable.');
  else if (!navigator.onLine) notify('Offline · maps and photos require a connection.');
});
map.on('load', async () => {
  addCoverage();
  if (!location.hash && entry && Object.hasOwn(modes,entry)) {
    select(entry as Mode);
    if (entry === 'Height') void openStreet('pnx:2f6a070e-171f-46ab-8ba6-cd7ef706ff00');
  }
  if (location.hash)
    try {
      s = await decode(location.hash.slice(1));
      solved = solve(s);
      map.jumpTo({ center: s.center, zoom: s.zoom });
      if (s.active) {
        coverage = true;
        void updateCoverage();
        void openStreet(s.active);
      }
    } catch {
      notify('This shared link is invalid or incomplete.');
    }
  ui();
});
function draw() {
  const night = darkMode() && !satellite;
  const stroke = night ? '#b6f58e' : '#00786a';
  const marker = night ? '#173728' : 'white';
  const proj = (p: Location) => map.project(p);
  const xy = (p: Point) => p.x + ',' + p.y;
  const enu = (p: { e: number; n: number }) => proj(enuToLatLng(p.e, p.n, s.origin));
  const segment = (a: Point, b: Point, color: string, dashed = false) =>
    svg`<line x1=${a.x} y1=${a.y} x2=${b.x} y2=${b.y} stroke=${color} stroke-width=${dashed ? 2 : 4} stroke-dasharray=${dashed ? '5 5' : 'none'} />`;
  const dot = (p: Point, color = '#006c62', radius = 5) =>
    svg`<circle cx=${p.x} cy=${p.y} r=${radius} fill=${color} stroke=${color === stroke ? marker : 'white'} stroke-width="2"/>`;
  const occupied: Point[] = [];
  const label = (p: Point, v: string) => {
    if (occupied.some(a => Math.abs(a.x-p.x)<104 && Math.abs(a.y-p.y)<29)) return nothing;
    occupied.push(p);
    return svg`<g transform="translate(${p.x},${p.y})"><rect x="-50" y="-13" width="100" height="26" rx="8" fill=${night ? '#b6f58e' : '#103739'}/><text y="4" text-anchor="middle" fill=${night ? '#102619' : 'white'}>${v}</text></g>`;
  };
  const cam = street?.camera;
  const yaw = street?.viewer.getPosition().yaw ?? 0;
  const angle = ((street?.viewer.state.hFov ?? 75) * rad) / 2;
  const cp = cam && enu(cam.enu);
  const tip = (v: number) => cp!.add(new Point(Math.sin(v) * 72, -Math.cos(v) * 72));
  render(
    svg`
 ${coverage ? dots.filter(availability.available).map((r) => dot(proj(r), '#1568e5', 4)) : nothing}
 ${draft.length ? svg`<polygon points=${draft.map(v=>xy(proj(v))).join(' ')} fill=${stroke} fill-opacity=".17" stroke=${stroke} stroke-width="2"/>
 ${draft.map(v=>dot(proj(v),stroke,6))}
 ${hover ? segment(proj(draft[draft.length-1]),proj(hover),stroke,true) : nothing}` : nothing}
 ${s.paths.map((path,k) => {
   const lens = path.slice(1).map((b, i) => distance(path[i], b)),
     longest = lens.indexOf(Math.max(...lens));
   return svg`${path.length>2 && !s.routes?.includes(k) ? svg`<polygon points=${path.map(v=>xy(proj(v))).join(' ')} fill=${stroke} fill-opacity=".14"/>` : nothing}
 ${lens.map((_, i) => segment(proj(path[i]), proj(path[i + 1]), highlight?.[0] === k && highlight[1] === i ? '#ff902e' : i === longest ? stroke : night ? '#84b7a6' : '#739689'))}
 ${path.map((p) => dot(proj(p), stroke, path.length > 2 ? 3 : 6))}
 ${lens.map((v, i) => {
   const a = proj(path[i]),
     b = proj(path[i + 1]);
   return i === longest || a.dist(b) > 100 ? label(a.add(b).mult(0.5), fmt(v)) : nothing;
 })}`;
 })}
 ${solved.points.map((r, i) => {
   if (!r.enu) return nothing;
   const pt = enu(r.enu);
   return svg`${s.points[i].rays.map((o) => segment(enu(s.cameras[o.imageId].enu), pt, night ? '#87d6ff' : '#075e70', true))}
 ${dot(pt, s.points[i].anchor ? '#7648b9' : '#086c63', 10)}<text x=${pt.x} y=${pt.y + 4} text-anchor="middle" fill="white">${i + 1}</text>`;
 })}
 ${cp ? svg`<polygon points="${xy(cp)} ${xy(tip(yaw - angle))} ${xy(tip(yaw + angle))}" fill="#175be1" opacity=".24"/>${dot(cp, '#175be1', 7)}` : nothing}
 ${first ? dot(proj(first), stroke, 7) : nothing}
 ${first && hover ? svg`${segment(proj(first), proj(hover), stroke, true)}${label(proj(first).add(proj(hover)).mult(0.5), fmt(distance(first, hover)))}` : nothing}
 ${hover?.snap ? dot(proj(hover), '#f58429', 6) : nothing}
 `,
    el('overlay'),
  );
}
function hint() {
  if (loading) return 'Opening panorama…';
  if (
    coverage &&
    !street &&
    map.getZoom() >= 15 &&
    (retryPhoto || dots.length) &&
    !dots.some(availability.available)
  )
    return map.getLayer('mly')
      ? 'Select a green Mapillary dot'
      : 'Try Ruler or move to another area';
  if (mode === 'Ruler') return first ? 'Choose the end point' : 'Choose two points on the map';
  if (mode === 'Area') return draft.length < 3 ? 'Choose at least three corners' : 'Tap the first corner or finish';
  if (mode === 'Building') return 'Select a building to measure its edges';
  if (mode === 'Anchor' && focus !== undefined) return 'Match point ' + (focus + 1) + ' on the map';
  if (coverage && !street && !map.getLayer('mly') && /paused|unavailable/.test(coverageHint))
    return 'Street photos unavailable. Try Ruler.';
  if (!street)
    return map.getZoom() < 15
      ? 'Zoom in to find 360° photos'
      : !token() && !dots.length && coverageHint.startsWith('No ')
        ? 'No photos here. Move the map or use Ruler.'
        : 'Select a colored dot to open a 360° photo';
  if (mode === 'Height')
    return base === undefined ? 'Mark the base · ' + heightSource() : 'Mark the top above the base';
  if (focus !== undefined)
    return s.points[focus].rays.some((r) => r.imageId === s.active)
      ? 'Choose a second panorama'
      : 'Mark point ' + (focus + 1) + ' again';
  return 'Mark a point in the photo';
}
function check(delta?: number, sigma = 1) {
  return delta === undefined
    ? 'One estimate'
    : delta <= 2 * sigma
      ? 'Checked ✓'
      : 'Methods disagree ⚠';
}
function result(
  value: number,
  sigma: number,
  method: string,
  tri?: { length: number; sigma: number },
) {
  const delta = tri ? Math.abs(tri.length - value) : undefined,
    combined = Math.hypot(sigma, tri?.sigma ?? 0);
  return html`<div class="value"><button title="Switch units" @click=${units}>${fmt(value)}</button> <small>± ${fmt(sigma)}</small>
    ${btn('Copy value',Copy,()=>copyValue(fmt(value)))}</div>
    <div class="meta"><b>${method}</b> ${check(delta, combined)}
      <button aria-label="How accurate is this?" title="Estimated uncertainty and how to improve it" @click=${help}>${icon(CircleHelp,16)}</button></div>
    ${tri ? html`<p>Triangulation ${fmt(tri.length)} · difference ${(delta! / combined).toFixed(1)}σ</p>` : nothing}`;
}
async function copyValue(text:string) {
  try { await navigator.clipboard.writeText(text); notify('Value copied'); }
  catch { notify('Copy unavailable. Select the value manually.'); }
}
function pathName(k:number) {
  return s.names?.[k] || (s.routes?.includes(k) ? 'Path' : s.areas?.includes(k) ? 'Area' : s.paths[k].length>2 ? 'Building' : 'Distance') + ' ' + (k+1);
}
function rename(k:number) {
  modal('Name measurement',html`<form class="settings" @submit=${(e:SubmitEvent)=>{
    e.preventDefault();
    const value = String(new FormData(e.target as HTMLFormElement).get('name')).trim();
    before();
    const names = s.names ??= s.paths.map(()=> '');
    while (names.length < s.paths.length) names.push('');
    names[k] = value;
    dialog.close();
    changed();
  }}><label>Name included in shared links<input name="name" maxlength="60" .value=${pathName(k)} /></label>
  <button class="primary">Save name</button></form>`);
}
function results() {
  return html`<div class="results">
    ${s.paths
      .map((path, k) => {
        const edges = path.slice(1).map((b, i) => ruler(path[i], b, s.accuracy));
        const longest = edges.reduce((a, b) => (a.length > b.length ? a : b));
        const line = s.lines.findIndex((l) => {
          const a = s.points[l.a].anchor,
            b = s.points[l.b].anchor;
          return (
            !l.height &&
            a &&
            b &&
            path.length === 2 &&
            Math.min(
              distance(path[0], a) + distance(path[1], b),
              distance(path[1], a) + distance(path[0], b),
            ) < 1
          );
        });
        return html`<article>
          <div class="row">
            <strong>${pathName(k)}</strong>
            ${btn('Rename measurement',Pencil,()=>rename(k))}
            ${btn('Remove measurement', X, () => {
              before();
              s.paths.splice(k, 1);
              s.names?.splice(k,1);
              s.routes = s.routes?.filter(i=>i!==k).map(i=>i>k ? i-1 : i);
              cancel();
              s.areas = s.areas?.filter(i=>i!==k).map(i=>i>k ? i-1 : i);
              highlight = undefined;
              changed();
            })}
          </div>
          ${s.routes?.includes(k) ? html`<div class="value"><button title="Switch units" @click=${units}>${fmt(routeLength(path))}</button>
             ${btn('Copy total',Copy,()=>copyValue(fmt(routeLength(path))))}</div>
             <p>Total distance · ${edges.length} segments</p><p>Longest segment</p>` : edges.length>1 ? (() => {
            const d = dimensions(path);
            return html`<div class="value"><button title="Switch units" @click=${units}>${areaFmt(d.area)}</button>
              ${btn('Copy area',Copy,()=>copyValue(areaFmt(d.area)))}</div>
              <dl class="dims"><dt>Length</dt><dd>${fmt(d.length)}</dd><dt>Width</dt><dd>${fmt(d.width)}</dd>
              <dt>Perimeter</dt><dd>${fmt(d.perimeter)}</dd></dl>
              <p>Outer outline only. Length and width fit the smallest enclosing rectangle.</p>
              <button @click=${()=>roof(d.area)}>Estimate roof area</button>
              <p>Longest edge</p>`;
          })() : nothing}
          ${(edges.length===1 || s.routes?.includes(k)) && path.length<500 ? html`
             <button @click=${()=>{select('Ruler'); extending=k; first=path[path.length-1]; ui()}}>Extend path</button>` : nothing}
          ${result(longest.length, longest.sigma, path.some((p) => p.snap) ? 'Footprint' : 'Map', solved.results[line]?.tri)}
          ${
            edges.length > 1
              ? html`<details>
                  <summary>All ${edges.length} edges</summary>
                  ${edges.map((v, i) => html`<p tabindex="0" @mouseenter=${()=>{highlight=[k,i];draw()}} @mouseleave=${()=>{highlight=undefined;draw()}}
                    @focus=${()=>{highlight=[k,i];draw()}} @blur=${()=>{highlight=undefined;draw()}} class=${v === longest ? 'highlight' : ''}>Edge ${i + 1} · ${fmt(v.length)} ± ${fmt(v.sigma)}</p>`)}
                </details>`
              : nothing
          }
        </article>`;
      })
      .reverse()}
    ${s.lines
      .map((l, i) => {
        const v = solved.results[i];
        return html`<article>
          <strong>${l.height ? 'Height' : 'Width'} · ${l.a + 1} to ${l.b + 1}</strong>
          ${v ? result(v.length, v.sigma, v.method, v.tri) : html`<p>Anchor the base or add another view.</p>`}
          ${!l.height && s.points[l.a].anchor && s.points[l.b].anchor &&
             s.points[l.a].rays[0].imageId === s.points[l.b].rays[0].imageId ? (()=>{
            const a = solved.points[l.a].enu, b = solved.points[l.b].enu;
            if (!a || !b) return nothing;
            const run = Math.hypot(b.e-a.e,b.n-a.n);
            if (run<.5) return nothing;
            return html`<p>Estimated rise ${fmt(b.z-a.z)} · Grade ${(100*(b.z-a.z)/run).toFixed(1)}%</p>
              <p>From anchored points in one photo. Camera tilt can strongly affect slope.</p>`;
          })() : nothing}
          ${v?.method === 'Ground estimate' ? html`<p>${heightSource()} Anchor the base on the map to remove this assumption.</p>` : nothing}
        </article>`;
      })
      .reverse()}
    ${s.points
      .map((p, i) => {
        const r = solved.points[i];
        const own = s.cameras[p.rays[0].imageId];
        const obs = corrected(p.rays[0], own);
        const h = solved.calibration.value;
        return html`<article>
          <strong>Point ${i + 1} · ${p.rays.length} view${p.rays.length === 1 ? '' : 's'}</strong>
          <p>
            ${p.anchor ? 'Map anchor · ' + r.angle.toFixed(1) + '° apart' : r.tri ? 'Triangulation · ' + r.quality : p.ground ? 'Assumed ground' : 'Awaiting position'}
            ${r.delta !== undefined ? ' · ' + fmt(r.delta) + ' apart · ' + check(r.delta, Math.hypot(s.accuracy, r.sigma)) : ''}
          </p>
          ${p.rays.length === 1 ? html`<p>Add a view about ${fmt(Math.max(3, Math.round(r.range * 0.5)))} to the side.</p>` : nothing}
          ${p.rays.length === 1 && p.ground && !p.anchor && r.enu && r.range <= 25 ? html`<p>A 10 cm curb shifts range by ${fmt((0.1 * r.range) / h)}. A 0.1° tilt shifts it by ${fmt(0.1 * rad * (h + r.range ** 2 / h))}.</p>` : nothing}
          ${p.anchor && r.enu ? html`<p>Elevation relative to the first camera · ${fmt(r.enu.z - own.enu.z)} ± ${fmt(Math.hypot(Math.tan(obs.elevationDeg * rad) * Math.hypot(own.positionSigmaM, s.accuracy), (r.range * rad * Math.hypot(obs.sigmaDeg, own.tiltSigmaDeg)) / Math.cos(obs.elevationDeg * rad) ** 2))}</p>` : nothing}
          ${r.warnings.map((w) => html`<p class="warning">${w}</p>`)}
          <div class="actions">
            <button
              @click=${() => {
                select('Point');
                coverage = true;
                focus = i;
                void updateCoverage();
                if (!street) void openStreet(p.rays[0].imageId);
                ui();
              }}
            >
              Add view
            </button>
            <button
              @click=${() => {
                select('Anchor');
                focus = i;
                ui();
              }}
            >
              ${p.anchor ? 'Move anchor' : 'Anchor'}
            </button>
            ${
              i
                ? html`<button
                    @click=${() => {
                      before();
                      s.lines.push({ a: i - 1, b: i, height: false });
                      track('first-measurement');
                      changed();
                    }}
                  >
                    Width to ${i}
                  </button>`
                : nothing
            }
          </div>
        </article>`;
      })
      .reverse()}
    ${satellite && s.paths.length ? html`<p>Aerial images show the roof. Eaves may extend beyond the wall.</p>` : nothing}
    ${s.points.length ? html`<p>${heightSource()} GPS positions and tilt are estimates.</p>` : nothing}
    <button
      @click=${() => {
        before();
        cancel();
        s.paths = [];
        s.names = [];
        s.areas = [];
        s.routes = [];
        s.points = [];
        s.lines = [];
        sheet = false;
        changed();
      }}
    >
      Clear measurements
    </button>
  </div>`;
}
const lookup = geocoder();
let pendingSearch: AbortController | undefined;
let searchSeq = 0;
async function search(q: string) {
  const seq = ++searchSeq;
  pendingSearch?.abort();
  if (!q.trim()) {
    render(nothing, el('matches'));
    return;
  }
  try {
    pendingSearch = new AbortController();
    const features = await lookup(
      q,
      AbortSignal.any([pendingSearch.signal, AbortSignal.timeout(9000)]),
    );
    if (seq !== searchSeq) return;
    render(
      features.length
        ? features.map(
            ({ geometry, properties: p }) =>
              html`<button
                @click=${() => {
                  const input = document.querySelector('input')!;
                  input.value = p.name || q;
                  input.blur();
                  device.clear();
                  void search('');
                  closeStreet();
                  coverage = false;
                  sheet = false;
                  map.flyTo({ center: geometry.coordinates, zoom: 17.5, duration: 900 });
                  ui();
                }}
              >
                ${icon(MapPin)}<span
                  >${[p.name, p.housenumber, p.street, p.city, p.country].filter(Boolean).join(', ')}</span
                >
              </button>`,
          )
        : html`<p>No places found. Try a nearby street.</p>`,
      el('matches'),
    );
  } catch (error) {
    if (seq === searchSeq) {
      render(nothing, el('matches'));
      notify(
        error instanceof Error && error.name === 'Error'
          ? error.message
          : 'Search unavailable. Enter latitude, longitude or pan the map.',
      );
    }
  }
}
let debounce = 0;
const github = 'https://github.com/markillestoth/viewmeter';
function starLink() {
  const stars = Number(import.meta.env.VITE_STAR_COUNT);
  return html`<a
    class="github-star"
    href=${github}
    target="_blank"
    rel="noopener noreferrer"
    aria-label="Star ViewMeter on GitHub"
    title="Star ViewMeter on GitHub"
    @click=${() => track('github-star-click')}
  >
    ${icon(Star, 16)}<span
      >Star<span class="where"> on GitHub</span
      >${stars >= 50 ? ' ' + stars.toLocaleString('en-US') : ''}</span
    >
  </a>`;
}
const openSource = () =>
  html`<div class="source-links">
    <a href=${github + '/blob/main/LICENSE'} target="_blank" rel="noopener noreferrer"
      >Open source <span>· MIT</span></a
    >${starLink()}
  </div>`;
function header() {
  render(
    html`<div class="identity">
        <a
          class="brand"
          href="./examples/"
          title="Explore example measurements"
          aria-label="ViewMeter examples"
          target="_blank"
          rel="noopener"
          ><img src="./icon.svg" alt="" />ViewMeter</a
        ><a class="examples-link" href="./examples/" target="_blank" rel="noopener">Examples ↗</a>
      </div>
      <form
        @submit=${(e: SubmitEvent) => {
          e.preventDefault();
          clearTimeout(debounce);
          void search(document.querySelector('input')!.value);
        }}
      >
        ${icon(Search)}<input
          type="search"
          aria-label="Search places"
          autocomplete="off"
          placeholder=${innerWidth < 700 ? 'Search' : 'Address, place or coordinates'}
          @input=${(e: Event) => {
            const q = (e.target as HTMLInputElement).value;
            clearTimeout(debounce);
            void search('');
            if (q.trim().length >= 3) debounce = window.setTimeout(() => search(q), 600);
          }}
        />
        <div id="matches"></div>
      </form>
      <div class="actions">
        ${btn('Recent sessions', History, showRecent)}${btn('Help', CircleHelp, help)}${btn('Settings', Settings2, settings)}
        <div class="source-links"><span></span>${starLink()}</div>
        <button class="primary" aria-label="Share" @click=${share}>
          ${icon(Share2)}<span>Share</span>
        </button>
      </div>`,
    el('header'),
  );
}
document.addEventListener('pointerdown', (e) => {
  if (welcome && (e.target as Element).closest('#map,header')) dismiss();
  if (!(e.target as Element).closest('form')) {
    clearTimeout(debounce);
    void search('');
  }
});
function ui() {
  if (sheet) full = false;
  document.body.classList.toggle('measured',!!(s.paths.length || s.lines.length));
  document.body.classList.toggle('split', !!street);
  document.body.classList.toggle('full', full);
  const count =
    s.paths.length +
    s.lines.length +
    s.points.filter((_, i) => !s.lines.some((l) => l.a === i || l.b === i)).length;

  render(
    html`<div class="pile">
        ${btn(
          'Switch basemap',
          Layers,
          () => {
            if (!satellite && (!aerialSource(map) || map.getZoom() < 13)) {
              notify('Zoom in within the contiguous US or Netherlands for aerial imagery.');
              return;
            }
            satellite = !satellite;
            aerial(map, satellite);
            ui();
          },
          satellite ? 'Map' : 'Aerial',
          satellite,
        )}
        ${btn(
          'Street imagery',
          ScanEye,
          () => {
            coverage = !coverage;
            if (coverage && (mode === 'Ruler' || mode === 'Area' || mode === 'Building' || mode === 'Anchor'))
              select('Point');
            else if (!coverage && !street) select('Ruler');
            void updateCoverage();
          },
          '360°',
          coverage,
        )}
      </div>
      ${
        coverage
          ? html`<div class="legend">
              ${map.getLayer('mly') ? html`<span class="mly">Mapillary</span>` : nothing}
              <span>Panoramax</span
              ><small
                >${retryPhoto || dots.some((r) => !availability.available(r)) ? 'Some photos are unavailable' : coverageHint}</small
              >
              ${
                retryPhoto && !loading
                  ? html`<button
                      class="retry-photo"
                      @click=${() => {
                        const id = retryPhoto!;
                        availability.reset();
                        clearFailure();
                        void openStreet(id);
                      }}
                    >
                      Retry photo
                    </button>`
                  : nothing
              }
            </div>`
          : nothing
      }
      ${satellite ? html`<small class="credit">${aerialSource(map) === 'us' ? 'USDA / USGS NAIP' : 'PDOK Luchtfoto'}</small>` : nothing}
      <div class="zoom">
        ${btn('Zoom in', Plus, () => map.zoomIn())}${btn('Zoom out', Minus, () => map.zoomOut())}
        ${btn('My location', LocateFixed, device.locate, '', device.visible, device.busy)}
      </div>`,
    el('layers'),
  );
  render(
    html`${
        count && !full
          ? html`<aside>
              <button
                class="summary"
                aria-expanded=${String(sheet)}
                @click=${() => {
                  sheet = !sheet;
                  ui();
                }}
              >
                ${icon(List)} Measurements (${count}) ${icon(sheet ? ChevronDown : Plus, 17)}</button
              >${sheet ? results() : nothing}
            </aside>`
          : nothing
      }
      ${welcome && !count && !coverage ? html`<section class="intro-card">
        ${btn('Dismiss introduction',X,dismiss)}
        <strong>Measure places from your browser</strong>
        <p>Trace an area, select a building or estimate height from a 360° photo.</p>
        <div><button class="primary" @click=${dismiss}>Start measuring</button>
        <a href="./?tool=Height">Try a height ↗</a></div>
      </section>` : nothing}
      <div class="tools">
        <div class="hint" role="status">
          ${hint()}
          ${coverage && !street && !loading && coverageHint.startsWith('No ') ? html`<button @click=${findViews}>Find nearby</button>
            <a href="./?tool=Height" target="_blank" rel="noopener">Paris demo</a>` : nothing}
          ${draft.length >= 3 ? html`<button @click=${finishArea}>Finish</button>` : nothing}${
            draft.length || first || focus !== undefined || base !== undefined
              ? btn('Cancel', X, () => {
                  if (base !== undefined) undo();
                  cancel();
                  ui();
                })
              : nothing
          }
        </div>
        <nav aria-label="Measurement tools">
          ${(Object.keys(modes) as Mode[]).filter(m=>m!=='Anchor' || street || s.points.length || mode==='Anchor').map((m) => btn(m, modes[m], () => select(m), m, mode === m))}
          <i></i>${btn(
            snap ? 'Disable snapping' : 'Enable snapping',
            Magnet,
            () => {
              snap = !snap;
              hover = undefined;
              ui();
            },
            'Snap',
            snap,
          )}
          ${btn('Undo', Undo2, undo, 'Undo', undefined, !draft.length && !first && !historyStack.length)}
        </nav>
      </div>`,
    el('dock'),
  );
  const photo = street?.photo;
  const candidates = nearby.filter(availability.available);
  const dates = new Map<string,Ref>();
  if (photo) {
    for (const ref of candidates) {
      const day = ref.captureDay;
      if (!day || day === photo.camera.capturedAt.slice(0,10) || distance(photo,ref)>20) continue;
      const existing = dates.get(day);
      if (!existing || distance(photo,ref)<distance(photo,existing)) dates.set(day,ref);
    }
  }
  const next =
    candidates.find((r) => photo && !s.cameras[r.id] && distance(photo, r) > 4) ??
    candidates.find((r) => !s.cameras[r.id]) ??
    candidates[0];
  render(
    street && photo
      ? html`<div class="viewbar">
            ${btn('Close panorama', X, closeStreet)}
            ${btn('Full screen', full ? Minimize2 : Maximize2, () => {
              full = !full;
              sheet = false;
              ui();
            })}
            ${btn('Gyroscope', Compass, () => street!.gyro().catch(() => notify('Motion controls unavailable.')))}
            ${next || (!retryPhoto && photo.adjacent.length) ? btn('Next panorama', ArrowRight, () => openStreet(next?.id ?? photo.adjacent[0]), 'Next') : nothing}
            ${s.points.filter((p) => p.anchor && p.rays.some((r) => r.imageId === s.active)).length >= 2 ? html`<button @click=${fit}>Register</button>` : nothing}
          </div>
          <div class="aim">+</div>
          <canvas id="loupe" width="240" height="240"></canvas>
          <button
            class="add"
            aria-label="Place point"
            @click=${() => place(street!.ray(street!.viewer.getPosition()))}
          >
            +
          </button>
          <div class="byline">
            <a href=${photo.link} target="_blank" rel="noopener"
              >${photo.id.startsWith('mly:') ? html`<img width="15" height="15" src="./mapillary.webp" alt="" />` : nothing}${photo.credit}</a
            >
            · <a href=${photo.licenseUrl} target="_blank" rel="noopener">${photo.license}</a> ·
            ${photo.camera.capturedAt.slice(0, 10)}
            ${dates.size ? html`<button @click=${()=>modal('Nearby photos by date', html`
              <p>Views within 20 m may have different camera positions. Check alignment before comparing.</p>
              ${[...dates].sort(([a],[b])=>b.localeCompare(a)).map(([day,ref])=>html`
                <button @click=${()=>{dialog.close();void openStreet(ref.id)}}>
                  ${day} · ${fmt(distance(photo,ref))} away
                </button>`)}`)}>Other dates</button>` : nothing}
            ${street.camera.residual !== undefined ? ' · Fit ' + street.camera.residual.toFixed(2) + '°' : ''}
          </div>`
      : nothing,
    el('controls'),
  );
  street?.markers(s, solved, focus, base);
  draw();
}
function fit() {
  try {
    const id = s.active!,
      c = register(s, id);
    before();
    s.cameras[id] = c;
    street!.correct(c);
    changed();
    notify('Registered · ' + c.residual.toFixed(2) + '° residual');
  } catch (e) {
    notify(e);
  }
}
async function showRecent() {
  const list = await recent().catch(() => []);
  modal(
    'Recent sessions',
    html`<p>Saved only on this device</p>
      ${list.map(
        (item) =>
          html`<button
            class="wide"
            @click=${() => {
              location.hash = item.hash;
              location.reload();
            }}
          >
            ${new Date(item.time).toLocaleString()} · ${item.count} items
          </button>`,
      )}
      <button class="wide" @click=${() => location.assign(location.pathname)}>New session</button
      >${innerWidth < 700 ? html`<button @click=${help}>Help</button>` : nothing}`,
  );
}
function heightSource() {
  const { source, value, samples } = solved.calibration;
  return source === 'calibrated'
    ? `Estimated ${fmt(value)} from ${samples.length} ground point${samples.length === 1 ? '' : 's'}.`
    : `Using ${fmt(value)} as the assumed lens height.`;
}
function toggleTheme() {
  const next = darkMode() ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content =
    next === 'dark' ? '#121b22' : '#ffffff';
  try {
    localStorage.setItem('viewmeter-theme', next);
  } catch {
    notify('Appearance will reset on reload.');
  }
  refreshPalette(map, satellite);
  draw();
  settings();
}
function settings() {
  modal(
    'Settings',
    html`<div class="theme-switch">
        <label for="unit-mode">Display units</label>
        <select id="unit-mode" @change=${(e:Event)=>setUnits(preference((e.target as HTMLSelectElement).value))}>
          <option value="auto" ?selected=${unitMode==='auto'}>${autoLabel()}</option>
          <option value="ft" ?selected=${unitMode==='ft'}>Imperial · ft / ft²</option>
          <option value="m" ?selected=${unitMode==='m'}>Metric · m / m²</option>
        </select>
      </div><div class="theme-switch">
        Appearance
        <button
          type="button"
          role="switch"
          aria-label="Dark mode"
          aria-checked=${String(darkMode())}
          @click=${toggleTheme}
        >
          ${icon(darkMode() ? Moon : Sun)} ${darkMode() ? 'Dark' : 'Light'}
        </button>
      </div>
      <form
        class="settings"
        @submit=${(e: SubmitEvent) => {
          e.preventDefault();
          const data = new FormData(e.target as HTMLFormElement);
          const value = String(data.get('token')).trim();
          if (value && !/^MLY\|[0-9]+\|[a-zA-Z0-9_-]+$/.test(value)) {
            modal(
              'Invalid client token',
              html`<p>Use a Mapillary client access token.</p>
                <button @click=${settings}>Back</button>`,
            );
            return;
          }
          const oldToken = token();
          if (value) localStorage.setItem('mly', value);
          else localStorage.removeItem('mly');
          s.accuracy = Number(data.get('accuracy'));
          s.cameraHeight = Number(data.get('height'));
          if (token() !== oldToken) {
            if (map.getLayer('mly')) {
              map.removeLayer('mly');
              map.removeSource('mly');
            }
            addCoverage();
            void updateCoverage();
          }
          dialog.close();
          changed();
        }}
      >
        <label
          >Assumed camera height (m)<input
            aria-describedby="height-info"
            type="number"
            min=".3"
            max="10"
            step=".01"
            required
            name="height"
            .value=${String(s.cameraHeight)}
        /></label>
        <small id="height-info"
          >${heightSource()} ViewMeter uses this ground-to-lens distance for single-view estimates.
          A reliable estimate from multiple views takes priority for this session.</small
        >
        <label
          >Map uncertainty (m)<input
            type="number"
            min=".1"
            max="100"
            step=".1"
            required
            name="accuracy"
            .value=${String(s.accuracy)}
        /></label>
        <small>Used for the ± range on map measurements.</small>
        <details>
          <summary>Mapillary access</summary>
          <label
            >Use my own Mapillary client token<input
              name="token"
              type="password"
              autocomplete="off"
              .value=${localStorage.getItem('mly') ?? ''}
          /></label>
          <small>Stored on this device only. Never enter an app secret.</small>
        </details>
        <button class="primary">Save settings</button>
      </form>
      <div class="project-links">
        <button @click=${help}>How to measure</button>
        <a href="./examples/" target="_blank" rel="noopener">Try examples ↗</a>
      </div>
      ${
        device.visible
          ? html`<button
              @click=${() => {
                device.clear();
                ui();
                dialog.close();
              }}
            >
              Remove location marker
            </button>`
          : nothing
      }
      ${openSource()}`,
  );
}
function report() {
  dialog.close();
  const paper = document.createElement('section');
  paper.id = 'report';
  document.body.append(paper);
  render(html`<h1>ViewMeter · Measurement report</h1>
    <p>${new Date().toLocaleDateString()} · Map center ${map.getCenter().lat.toFixed(5)}, ${map.getCenter().lng.toFixed(5)}</p>
    ${s.paths.map((path,k)=>{
      if (s.routes?.includes(k)) return html`<article><h2>${pathName(k)}</h2>
        <p>Total distance ${fmt(routeLength(path))} · ${path.length-1} segments</p></article>`;
      const d = path.length>2 ? dimensions(path) : undefined;
      const v = ruler(path[0],path[1],s.accuracy);
      return html`<article><h2>${pathName(k)}</h2>
        ${d ? html`<p>Outer area ${areaFmt(d.area)} · Perimeter ${fmt(d.perimeter)}</p>
          <p>Enclosing rectangle ${fmt(d.length)} × ${fmt(d.width)}</p>` :
          html`<p>${fmt(v.length)} ± ${fmt(v.sigma)}</p>`}
        <p>First vertex ${path[0].lat.toFixed(6)}, ${path[0].lng.toFixed(6)}</p></article>`;
    })}
    ${s.lines.map((l,i)=>{
      const v = solved.results[i];
      return html`<article><h2>${l.height?'Height':'Width'} · ${i+1}</h2>
        ${v ? fmt(v.length)+' ± '+fmt(v.sigma)+' · '+v.method : 'Unresolved'}</article>`;
    })}
    <p>${heightSource()} ± is one estimated standard deviation. Outer areas include courtyards.
    Estimates for planning only. Verify on site.</p>
    <p>ViewMeter.org · Map data © OpenStreetMap contributors · openstreetmap.org/copyright</p>`,paper);
  window.print();
  paper.remove();
}
function roof(area:number) {
  let pitch = 0;
  const show = () => modal('Estimate roof area',html`
    <p>Start with the horizontal outline including eaves. This assumes a uniform pitch and includes openings.</p>
    <label>Roof pitch in degrees <input type="number" min="0" max="85" step="any" .value=${String(pitch)}
      @input=${(e:Event)=>{pitch=(e.target as HTMLInputElement).valueAsNumber;show()}} /></label>
    <p class="value">${pitch>=0 && pitch<=85 ? areaFmt(area / Math.cos(pitch*rad)) : 'Enter 0–85°'}</p>
    <p>Use a known pitch. A building footprint may miss overhangs.</p>`);
  show();
}
function help() {
  modal(
    'How to measure',
    html`<a href="./examples/" target="_blank" rel="noopener">Explore landmark measurements ↗</a>
      <p>
        <b>Ruler</b> · Choose two ends of a wall. Snap finds mapped corners and edges within 12
        pixels. Drag a ruler endpoint to adjust it or choose Extend path to add a segment. Select Building for every edge. Tap a result to switch between feet and meters. Choose Auto in Settings to follow your country again.
      </p>
      <p><b>Area</b> · Select three or more corners, then Finish. Undo removes the last corner.
        Outer areas include courtyards. Tile boundaries may cut off building outlines.</p>
      <p><b>Shortcuts</b> · R ruler, A area, B building, H height, P point. Escape cancels.
        Use Ctrl or ⌘ Z to undo.
      </p>
      <p>
        <b>Street</b> · Choose 360° and open a green or blue dot. Pick Point or Height. On touch
        screens, aim the crosshair and press +. For height, choose the base and then the top. The
        base must be below the horizon or anchored on the map.
      </p>
      <p>For slope, anchor two points from the same photo and use Width between them.
        Other dates appears when Panoramax returns a different date within 20 m.</p>
      <p>
        <b>Camera height</b> · The initial 2 m is an assumption for ground-based measurements from a
        single photo. If the actual lens is 1.5 m high, using 2 m can make those measurements about
        33% too large. The map ruler and anchored heights don’t use this assumption.
      </p>
      <p>
        <b>Improve accuracy</b> · Open Measurements and choose Add view to mark the same point from
        a different angle. Anchor matches a point to the map. Register uses two anchors for heading
        and three or more for position too.
      </p>
      <p>
        ± is an estimated standard deviation. GPS drift, tilt, roof overhang and differences in
        ground level can exceed it. Street estimates assume a common elevation where altitude is
        missing. Use for planning only.
      </p>
      <p>
        Queries go to Photon. Map and photo services receive the areas you view. Links contain the
        session and are readable by anyone you share them with. Keep image credits and follow the
        listed licence when sharing.
      </p>
      ${officialSite(location.origin) ? html`<p>Umami counts visits, GitHub star link clicks, measurement and sharing actions, and time this tab is visible. Analytics exclude searches, locations and shared URLs. Enable Do Not Track or Global Privacy Control to opt out.</p>` : nothing}
      <p>
        <a
          href="https://github.com/markillestoth/viewmeter"
          target="_blank"
          rel="noopener noreferrer"
          >View source and contribute on GitHub</a
        >
      </p>`,
  );
}
async function share() {
  let link: string;
  try {
    const hash = await encode(snapshot());
    if (hash.length > 200000) throw Error();
    link = location.origin + location.pathname + '#' + hash;
  } catch {
    notify('This session is too large to share. Remove some measurements first.');
    return;
  }
  const path = s.paths.length === 1 && !s.points.length ? s.paths[0] : undefined;
  const estimate = path?.length === 2 ? ruler(path[0], path[1], s.accuracy) : undefined;
  const markdown = markdownLink(link, estimate, imperial);
  async function copy(markup: boolean) {
    const text = markup ? markdown : link;
    try {
      await navigator.clipboard.writeText(text);
      track(markup ? 'copy-markdown' : 'copy-link');
      dialog.close();
      notify(markup ? 'Markdown copied' : 'Link copied');
    } catch {
      modal(
        markup ? 'Copy Markdown' : 'Copy this link',
        html`<textarea
          readonly
          .value=${text}
          @focus=${(e: Event) => (e.target as HTMLTextAreaElement).select()}
        ></textarea>`,
      );
    }
  }
  modal(
    'Share this view',
    html`<p>The link includes the map center, names and measurements. Anyone with it can open a copy.</p>
      ${s.paths.length || s.lines.length ? btn('Print or save PDF',Printer,report,'Print / Save PDF') : nothing}
      ${btn('Copy link', Copy, () => copy(false), 'Copy link')}
      ${btn('Copy Markdown', Copy, () => copy(true), 'Copy Markdown')}
      ${
        navigator.share
          ? btn(
              'Share link',
              Share2,
              () =>
                navigator
                  .share({ title: 'ViewMeter', url: link })
                  .then(() => track('native-share'))
                  .catch(() => {}),
              'Share',
            )
          : nothing
      }
      ${btn(
        'Export PNG',
        Download,
        async () => {
          dialog.close();
          try {
            const { exportPng } = await import('./export');
            await exportPng(map, street, satellite);
            track('export-png');
          } catch {
            notify('Export unavailable. Wait for the map and image to finish loading.');
          }
        },
        'Save PNG',
      )}
      <p>
        Image exports retain source attribution and the photo licence, including CC BY-SA where
        applicable.
      </p>`,
  );
}
document.addEventListener('keydown', (e) => {
  if (drag || dialog.open || e.target instanceof HTMLInputElement) return;
  if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) {
    const shortcuts:Record<string,Mode> = {r:'Ruler',b:'Building',a:'Area',h:'Height',p:'Point'};
    if (shortcuts[e.key]) select(shortcuts[e.key]);
  }
  if (e.key === 'Escape') {
    if (full) full = false;
    else {
      cancel();
      sheet = false;
    }
    ui();
  }
  if ((e.metaKey || e.ctrlKey) && e.key === 'z') {
    e.preventDefault();
    undo();
  }
});
el('header').replaceChildren();
header();
matchMedia('(max-width: 699px)').addEventListener('change', header);
startAnalytics();
ui();
if (unitMode === 'auto') void detectUnits();
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  void navigator.serviceWorker.register('./sw.js');
