import { latLngToEnu } from '@viewmeter/core/geo';
import { distance, type Location } from '@viewmeter/core/survey';

type XY = { e: number; n: number };
const turn = (a: XY, b: XY, c: XY) =>
  (b.e - a.e) * (c.n - a.n) - (b.n - a.n) * (c.e - a.e);

export function simplePolygon(vertices: Location[]) {
  if (vertices.length < 3) return false;
  const pts = vertices.map(p => latLngToEnu(p, vertices[0]));
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    if (Math.hypot(a.e-b.e,a.n-b.n) < .05) return false;
    for (let j = i + 2; j < n; j++) {
      if (!i && j === n - 1) continue;
      const c = pts[j], d = pts[(j + 1) % n];
      const separate = (k: keyof XY) =>
        Math.max(a[k], b[k]) < Math.min(c[k], d[k]) ||
        Math.max(c[k], d[k]) < Math.min(a[k], b[k]);
      if (!separate('e') && !separate('n') &&
          turn(a,b,c)*turn(a,b,d) <= 0 && turn(c,d,a)*turn(c,d,b) <= 0) return false;
    }
  }
  return dimensions([...vertices,vertices[0]]).area > .01;
}

// Closed local rings only. Project the convex hull onto each hull edge
// and its normal to find the minimum-area enclosing rectangle.
export function dimensions(path: Location[]) {
  const points = path.slice(0,-1).map(p => latLngToEnu(p,path[0]));
  const perimeter = path.slice(1).reduce((v,p,i) => v + distance(path[i],p),0);
  const area = Math.abs(points.reduce((v,p,i) =>
    v + turn(points[0],p,points[(i+1)%points.length]),0))/2;
  function half(sorted: XY[]) {
    const out: XY[] = [];
    for (const p of sorted) {
      while (out.length > 1 && turn(out[out.length-2],out[out.length-1],p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  }
  points.sort((a,b) => a.e-b.e || a.n-b.n);
  const hull = half(points).concat(half(points.reverse()));
  let best = Infinity, length = 0, width = 0;
  for (const [i,p] of hull.entries()) {
    const q = hull[(i+1)%hull.length];
    const angle = Math.atan2(q.n-p.n,q.e-p.e);
    const span = (x:number,y:number) => {
      const values = hull.map(v => x*v.e+y*v.n);
      return Math.max(...values)-Math.min(...values);
    };
    const a = span(Math.cos(angle),Math.sin(angle)), b = span(-Math.sin(angle),Math.cos(angle));
    if (a*b < best) {
      best = a*b;
      length = Math.max(a,b);
      width = Math.min(a,b);
    }
  }
  return { length, width, perimeter, area };
}

export function measure(value:number, feet:boolean, square=false) {
  const num = value * (feet ? (1 / .3048) ** (square ? 2 : 1) : 1);
  return num.toFixed(Math.abs(num) < .995 ? 2 : 1) + (feet ? ' ft' : ' m') + (square ? '²' : '');
}

// A rendered MultiPolygon can contain distant buildings. Test every
// component separately, including its interior rings, at the click.
export function containsClick(poly: number[][][], point: Location) {
  function inside(ring: number[][]) {
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [x,y] = ring[i], [u,v] = ring[j];
      if ((y > point.lat) !== (v > point.lat) &&
          point.lng < x + (u-x) * (point.lat-y) / (v-y)) hit = !hit;
    }
    return hit;
  }
  return poly.length > 0 && inside(poly[0]) && !poly.slice(1).some(inside);
}
