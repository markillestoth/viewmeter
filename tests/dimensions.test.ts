import { expect, test } from 'vitest';
import { containsClick, dimensions, measure, simplePolygon } from '../apps/web/dimensions';
import { enuToLatLng } from '@viewmeter/core/geo';
import { decode, encode } from '../apps/web/storage';
import { landmarks } from '../apps/web/landmarks';

const origin = { lat:48.853, lng:2.3499 };
const shape = (coords:number[][]) => coords.map(([x,y]) =>
  enuToLatLng(.8*x-.6*y,.6*x+.8*y,origin));
const rectangle = shape([[0,0],[12,0],[12,5],[0,5]]);
test('rotated outer dimensions and perimeter',()=>{
  const d = dimensions([...rectangle,rectangle[0]]);
  expect(d.area).toBeCloseTo(60);
  expect(d.length).toBeCloseTo(12);
  expect(d.width).toBeCloseTo(5);
  expect(d.perimeter).toBeCloseTo(34);
});
test('concavity is preserved, crossing and repeated corners are invalid',()=>{
  const concave = shape([[0,0],[4,0],[4,4],[2,2],[0,4]]);
  expect(simplePolygon(concave)).toBe(true);
  expect(dimensions([...concave,concave[0]]).area).toBeCloseTo(12);
  const [a,b,c,d] = rectangle;
  expect(simplePolygon([a,c,b,d])).toBe(false);
  expect(simplePolygon([a,b,b,c])).toBe(false);
  expect(simplePolygon([a,b])).toBe(false);
});
test('units and link metadata survive a round trip',async()=>{
  expect(measure(.3048,true)).toBe('1.0 ft');
  expect(measure(1,true,true)).toBe('10.8 ft²');
  const session = {...landmarks[0].session, paths:[[...rectangle,rectangle[0]]], areas:[0], names:['Courtyard']};
  expect(await decode(await encode(session))).toEqual(session);
});

test('only the clicked component of a multipolygon is selected, excluding holes',()=>{
  const square = (lo:number,hi:number) =>
    [[lo,lo],[hi,lo],[hi,hi],[lo,hi],[lo,lo]];
  const point = {lat:2,lng:2};
  expect(containsClick([square(0,4)],point)).toBe(true);
  expect(containsClick([square(10,100)],point)).toBe(false);
  expect(containsClick([square(0,4),square(1,3)],point)).toBe(false);
});
