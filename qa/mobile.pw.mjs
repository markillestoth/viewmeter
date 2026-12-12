import { test, expect } from '@playwright/test';
test('measure with touch, restore the link and load the offline shell', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/ViewMeter/);
  await expect(page.getByRole('button', { name: 'Ruler', exact: true })).toBeVisible();
  const map = page.locator('#map canvas').first();
  await expect(map).toBeVisible();
  await page.getByRole('button', { name: 'Disable snapping' }).tap();
  await map.tap({ position: { x: 114, y: 230 } });
  await expect(page.getByText('Choose the end point')).toBeVisible();
  await map.tap({ position: { x: 250, y: 315 } });
  const value = page.locator('.value').first();
  await expect(value).toContainText('±');
  const distance = await value.textContent();
  await expect(page).toHaveURL(/#[A-Za-z0-9_-]+$/);
  await page.reload();
  await page.getByRole('button', { name: /Measurements/ }).tap();
  await expect(value).toHaveText(distance);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  try {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('button', { name: 'Ruler', exact: true })).toBeVisible();
  } finally {
    await context.setOffline(false);
  }
});
