import { test, expect } from '@playwright/test';
test('measure with touch, restore the link and load the offline shell', async ({
  page,
  context,
}) => {
  await page.route('**/api/units', route => route.fulfill({ body: 'm' }));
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

test('one-time location, open source and examples on a narrow screen', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 37.77935, longitude: -122.4186, accuracy: 15 });
  await page.route('**/api/units', route => route.fulfill({ body: 'm' }));
  await page.goto('/');
  await page.getByRole('button', { name: 'My location' }).tap();
  const fix = page.getByRole('img', { name: /accuracy radius 15 m/ });
  await expect(fix).toBeVisible();
  await page.getByRole('button', { name: 'Settings' }).tap();
  await expect(page.getByRole('link', { name: 'Star ViewMeter on GitHub' })).toHaveAttribute(
    'href',
    'https://github.com/markillestoth/viewmeter',
  );
  await page.getByRole('button', { name: 'Remove location marker' }).tap();
  await expect(fix).toHaveCount(0);
  await page.goto('/examples/');
  await page.getByRole('link', { name: /Empire State Building/ }).tap();
  await expect(page.getByRole('heading', { name: 'Empire State Building' })).toBeVisible();
  await page.getByRole('link', { name: /Open in ViewMeter/ }).tap();
  await page.getByRole('button', { name: /Measurements/ }).tap();
  await expect(page.locator('.value').first()).toContainText('121.6 m');
});
