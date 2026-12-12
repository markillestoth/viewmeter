import { expect, it } from 'vitest';
import { markdownLink } from '../apps/web/share';

it('includes the same rounded distance and uncertainty as the ruler', () => {
  const link = 'https://viewmeter.org/#A_bc-123';
  expect(markdownLink(link, {length: 79.154, sigma: 1.224})).toBe(
    '[Estimated distance · 79.15 m ± 1.22 m on ViewMeter](<https://viewmeter.org/#A_bc-123>)',
  );
  expect(markdownLink(link)).toBe('[Explore this view on ViewMeter](<https://viewmeter.org/#A_bc-123>)');
});
