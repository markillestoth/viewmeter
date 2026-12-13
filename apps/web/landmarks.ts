import widths from '../../bench/widths.json';
import { distance } from '../../packages/core/survey';

const descriptions = [
  {
    slug: 'san-francisco-city-hall',
    title: 'San Francisco City Hall',
    city: 'San Francisco, USA',
    span: 'Polk Street frontage',
    zoom: 16.86,
    note: 'Follow the long eastern edge of City Hall along Polk Street. The line connects two outer corners across the recessed entrance.',
    tip: 'Switch on Aerial to compare the roof with the mapped wall. The roof can appear shifted even when the wall length is close.',
    source: 'https://data.sfgov.org/d/ynuv-fyni',
  },
  {
    slug: 'empire-state-building',
    title: 'Empire State Building',
    city: 'New York, USA',
    span: 'Long edge of the base',
    zoom: 16.72,
    note: 'The line follows a long edge of the building’s base across the block. It measures the footprint at street level, below the narrower upper floors.',
    tip: 'Choose Building and compare the longest edge with the line. Check which outline you selected before comparing lengths.',
    source: 'https://data.cityofnewyork.us/d/5zhs-2jue',
  },
  {
    slug: 'royal-palace-amsterdam',
    title: 'Royal Palace Amsterdam',
    city: 'Amsterdam, Netherlands',
    span: 'Span between two footprint corners',
    zoom: 17.9,
    note: 'This short east–west span connects two selected corners of the palace footprint. It covers only part of the building.',
    tip: 'Try 360° near Dam Square to see the façade. Compare the ends of the line with the corners you can identify at street level.',
    source: 'https://www.pdok.nl/introductie/-/article/basisregistratie-adressen-en-gebouwen-ba-1',
  },
];
export const landmarks = descriptions.map((d, i) => {
  const { a, b, meters, source } = widths[i];
  const center = { lng: (a.lng + b.lng) / 2, lat: (a.lat + b.lat) / 2 };
  return {
    ...d,
    // A west value greater than east means an antimeridian crossing to MapLibre.
    bounds: [
      Math.min(a.lng, b.lng),
      Math.min(a.lat, b.lat),
      Math.max(a.lng, b.lng),
      Math.max(a.lat, b.lat),
    ] as [number, number, number, number],
    reference: meters,
    dataset: source,
    length: distance(a, b),
    session: {
      center,
      origin: center,
      zoom: d.zoom,
      paths: [[a, b]],
      points: [],
      lines: [],
      cameras: {},
      accuracy: 1,
      cameraHeight: 2,
    },
  };
});
