import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.beforeEach(async ({ page }) => {
  await page.route('https://tile.openstreetmap.org/**', (r) =>
    r.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>',
    }),
  );
  await page.route('**/api/alerts?*', (r) => r.fulfill({ json: { alerts: [] } }));
  await page.route('**/api/reports?*', (r) => r.fulfill({ json: { reports: [], waiting: 0 } }));
  await page.route('**/api/news?*', (r) => r.fulfill({ json: { news: [] } }));
  await page.route('https://api.open-meteo.com/**', (r) => r.fulfill({ json: {} }));
});

test('area switches, report without GPS, drawer and Hindi', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.area-map')).toHaveClass(/leaflet-container/);
  await page.locator('#region-udupi').click();
  await expect(page.locator('#area-title')).toContainText('Udupi');
  await expect(page.locator('.ann-panel')).toContainText('Karnataka');
  await page.locator('#region-india').click();
  await expect(page.locator('#area-title')).toHaveText('India');
  await page.locator('#my-area-report').click();
  await expect(page.locator('#area-report')).toContainText('No verified hazards');
  await expect(page.locator('#area-report')).toContainText('No confirmed shelter');
  await page.locator('#menu-button').click();
  await expect(page.getByRole('dialog')).toContainText('My reports');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: /Hindi/ }).click();
  await expect(page.locator('#area-report')).toContainText('पुष्ट');
  await expect(page.locator('#area-title')).toHaveText('भारत');
  await expect(page.locator('.leaflet-container')).toHaveCount(1);
});

test('GPS follows movement, selects a new state, re-centres, and stops', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 13.353, longitude: 74.79, accuracy: 35 });
  await page.goto('/');
  await page.locator('#gps-follow').click();
  await expect(page.locator('#area-title')).toContainText('Udupi');
  await expect(page.locator('.gps-accuracy')).toHaveCount(1);
  await context.setGeolocation({ latitude: 28.614, longitude: 77.209, accuracy: 45 });
  await expect(page.locator('#area-title')).toHaveText('Delhi');
  await expect(page.locator('#gps-centre')).toContainText('45');
  await page.locator('#region-patna').click();
  await expect(page.locator('#area-title')).toHaveText('Patna');
  await page.locator('#gps-centre').click();
  await expect(page.locator('#area-title')).toHaveText('Delhi');
  await page.locator('#gps-follow').click();
  await expect(page.locator('.gps-accuracy')).toHaveCount(0);
  await page.locator('#tab-report').click();
  await expect(page.getByRole('switch', { name: 'Share my location' })).toHaveAttribute(
    'aria-checked',
    'false',
  );
});

test('simulation runs from watch through danger to arrival, then restores the real region', async ({
  page,
}) => {
  let sends = 0;
  await page.route('**/api/reports', (r) => {
    sends++;
    return r.abort();
  });
  await page.goto('/');
  await page.locator('#region-udupi').click();
  await page.locator('#run-sim').click();
  await page.locator('#sim-pause').click();
  await expect(page.locator('.sim-badge')).toContainText('Simulation — not real');
  await expect(page.locator('.sim-hud')).toContainText('22:00');
  const next = () => page.locator('#sim-next').click();
  await next();
  await expect(page.locator('.rpin-unconfirmed')).toHaveCount(2);
  await next();
  await expect(page.locator('.rpin-verified')).toHaveCount(3);
  await next();
  await next();
  await expect(page.locator('.sim-hud')).toContainText('48.63');
  await expect(page.locator('.sim-notice')).toBeVisible();
  await next();
  await expect(page.locator('.area-watch')).toBeVisible();
  await next();
  await expect(page.locator('.area-danger')).toBeVisible();
  await page.getByRole('button', { name: 'Water is rising here' }).click();
  await next();
  await expect(page.locator('.route-mine')).toHaveCount(1);
  await expect(page.locator('.rpin-wrap')).toHaveCount(0);
  await expect(page.locator('.spin-wrap').first()).toBeVisible();
  await next();
  await next();
  await expect(page.locator('.area-clear')).toBeVisible();
  await expect(page.locator('.area-report')).toContainText('You reached');
  await page.locator('#sim-end').click();
  await expect(page.locator('#area-title')).toContainText('Udupi');
  await expect(page.locator('.rpin,.spin-wrap,.route-mine,.sim-badge')).toHaveCount(0);
  expect(sends).toBe(0);
});

test('pause, tab switch and skip leave no delayed simulation actions', async ({ page }) => {
  await page.goto('/');
  await page.locator('#run-sim').click();
  await page.locator('#tab-report').click();
  await page.locator('#tab-area').click();
  await expect(page.locator('#sim-pause')).toContainText('Resume');
  await page.getByRole('button', { name: 'Skip to end' }).click();
  await expect(page.locator('.sim-panel')).toContainText('Step 10 of 10');
  await page.locator('#sim-end').click();
  await expect(page.locator('#run-sim')).toBeVisible();
  await expect(page.locator('.you-wrap')).toHaveCount(0);
});

test('pins show nearby counts and switch languages without remounting the map', async ({
  page,
}) => {
  await page.route('**/api/reports?*', (r) =>
    r.fulfill({
      json: {
        reports: [
          {
            id: 'test',
            lat: 25.595,
            lng: 85.148,
            at: Date.now() - 60000,
            kind: 'flood',
            severity: 2,
            status: 'verified',
            reporters: 3,
            title: { en: 'Street flooded', hi: 'सड़क पर पानी' },
          },
        ],
      },
    }),
  );
  await page.goto('/');
  await page.locator('.rpin-wrap').click();
  await expect(page.locator('.rcard')).toContainText('3 people reported');
  await expect(page.locator('.rcard')).toContainText('1 min ago');
  await page.getByRole('button', { name: /Hindi/ }).click();
  await expect(page.locator('.rcard')).toContainText('सड़क पर पानी');
});

test('missing reports never produce an all-clear', async ({ page }) => {
  await page.route('**/api/reports?*', (r) =>
    r.fulfill({ status: 503, json: { error: 'not_configured' } }),
  );
  await page.goto('/');
  await page.locator('#my-area-report').click();
  await expect(page.locator('.area-unknown')).toBeVisible();
  await expect(page.locator('.area-clear')).toHaveCount(0);
});

test('map has no serious axe issues or mobile overflow', async ({ page }) => {
  await page.goto('/');
  await page.locator('.leaflet-container').waitFor();
  const scan = async () =>
    (await new AxeBuilder({ page }).analyze()).violations
      .filter((v) => v.impact === 'critical' || v.impact === 'serious')
      .map((v) => [v.id, v.nodes.map((n) => n.target)]);
  expect(await scan()).toEqual([]);
  await page.locator('#run-sim').click();
  await page.locator('#sim-pause').click();
  await page.locator('#sim-next').click();
  expect(await scan()).toEqual([]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBeTruthy();
});

test('desktop hover card closes after pointer leaves pin and card', async ({ browser }) => {
  const page = await browser.newPage({
    viewport: { width: 1300, height: 800 },
    hasTouch: false,
    isMobile: false,
  });
  await page.route('**/api/**', (r) => r.fulfill({ json: { reports: [], news: [], alerts: [] } }));
  await page.route('https://tile.openstreetmap.org/**', (r) => r.abort());
  await page.goto('/');
  await page.locator('#run-sim').click();
  await page.locator('#sim-pause').click();
  await page.locator('#sim-next').click();
  await page.locator('.rpin-wrap').first().hover();
  await expect(page.locator('.rcard')).toBeVisible();
  await page.mouse.move(2, 2);
  await expect(page.locator('.rcard')).toHaveCount(0);
  await page.close();
});

test('reduced motion keeps flood zones visible without loading WebGL', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('.area-map')).toHaveClass(/leaflet-container/);
  await expect(page.locator('.fx-canvas')).toHaveCount(0);
  await page.locator('#run-sim').click();
  await page.locator('#sim-pause').click();
  for (let i = 0; i < 6; i++) await page.locator('#sim-next').click();
  await expect(page.locator('.static-zone').first()).toBeVisible();
  await expect(page.locator('.fx-canvas')).toHaveCount(0);
  await page.locator('#sim-end').click();
  await expect(page.locator('.static-zone')).toHaveCount(0);
});
