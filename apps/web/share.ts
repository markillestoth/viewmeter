export function markdownLink(link: string, estimate?: { length: number; sigma: number }) {
  const title = estimate
    ? `Estimated distance · ${estimate.length.toFixed(2)} m ± ${estimate.sigma.toFixed(2)} m`
    : 'Explore this view';
  return `[${title} on ViewMeter](<${link}>)`;
}
