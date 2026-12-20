import { measure } from './dimensions';
export function markdownLink(link: string, estimate?: { length: number; sigma: number }, imperial=false) {
  const title = estimate
    ? `Estimated distance · ${measure(estimate.length,imperial)} ± ${measure(estimate.sigma,imperial)}`
    : 'Explore this view';
  return `[${title} on ViewMeter](<${link}>)`;
}
