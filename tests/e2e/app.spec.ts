import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('https://tile.openstreetmap.org/**', (r) => r.abort());
  await page.route('https://api.open-meteo.com/**', (r) => r.abort());
  // Block real Gemini calls: every API test states what the server answers.
  await page.route('**/api/analyze', (r) =>
    r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"ai_busy"}' }),
  );
  await page.goto('/');
  await page.getByRole('tab', { name: 'Report' }).click();
});

test('checklist: marking people trapped in a flood gives Critical with 112 first', async ({
  page,
}) => {
  await page.getByRole('button', { name: /checklist instead/i }).click();
  await page.locator('.hazards label', { hasText: 'Flood' }).click();
  await page.locator('fieldset.tri', { hasText: 'People trapped' }).getByText('Yes').click();
  await expect(page.locator('.level')).toHaveText('CRITICAL');
  await expect(page.locator('.contact .num').first()).toHaveText('112');
  await expect(page.locator('#report-full')).toHaveValue(
    /People are trapped \(confirmed by the sender\)/,
  );
  await expect(page.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute(
    'href',
    /^https:\/\/wa\.me\/\?text=/,
  );
});

test('answering a question updates urgency without any network call', async ({ page }) => {
  await page.getByRole('button', { name: /checklist instead/i }).click();
  await page.locator('.hazards label', { hasText: 'Flood' }).click();
  await expect(page.locator('.level')).toHaveText('LOW');
  await page.locator('fieldset.tri', { hasText: 'Live wire' }).getByText('Yes').click();
  await expect(page.locator('.level')).toHaveText('CRITICAL');
});

test('when Gemini is busy, the person keeps their text and can switch to the checklist', async ({
  page,
}) => {
  await page
    .getByRole('textbox', { name: 'What is happening?' })
    .fill('Paani badh raha hai, bachche school mein phanse hain');
  await page.getByRole('button', { name: 'Analyse report' }).click();
  await expect(page.getByRole('alert')).toContainText('Gemini is busy');
  await page.getByRole('alert').getByRole('button', { name: 'Use the checklist instead' }).click();
  await expect(page.locator('#report-full')).toHaveValue(/Paani badh raha hai/);
});

test('a valid Gemini answer is shown with sources labelled', async ({ page }) => {
  await page.unroute('**/api/analyze');
  await page.route('**/api/analyze', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ record: sampleRecord() }),
    }),
  );
  await page
    .getByRole('textbox', { name: 'What is happening?' })
    .fill('Children are stuck near the school, roads are blocked and water levels are rising.');
  await page.getByRole('button', { name: 'Analyse report' }).click();
  await expect(page.locator('.level')).toHaveText('CRITICAL');
  await expect(page.locator('.facts-observed')).toContainText('appears to show');
  await expect(page.locator('.reasons')).toContainText('People are trapped');
});

test('demo 1 (challenge example) shows Critical, 112 first and a Maps link in the report, with no network call', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Children stuck near school' }).click();
  await expect(page.locator('.demo-banner')).toContainText('Fictional demo');
  await expect(page.locator('.level')).toHaveText('CRITICAL');
  await expect(page.locator('.contact .num').first()).toHaveText('112');
  await expect(page.locator('#report-full')).toHaveValue(/google\.com\/maps\/search\/\?api=1/);
});

test('WhatsApp shares the edited report, not the original', async ({ page, context }) => {
  await page.getByRole('button', { name: /checklist instead/i }).click();
  await page.locator('.hazards label', { hasText: 'Flood' }).click();
  await page.locator('#report-full').fill('EDITED REPORT without private details');
  const [popup] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('link', { name: 'WhatsApp' }).click(),
  ]);
  expect(decodeURIComponent(popup.url().replace(/\+/g, ' '))).toContain(
    'EDITED REPORT without private details',
  );
});

test('keyboard focus stays on a question after answering it', async ({ page }) => {
  await page.getByRole('button', { name: /checklist instead/i }).click();
  await page.locator('.hazards label', { hasText: 'Flood' }).click();
  const yes = page
    .locator('fieldset.tri', { hasText: 'People trapped' })
    .getByRole('radio', { name: 'Yes' });
  await yes.focus();
  await page.keyboard.press('Space');
  await expect(page.locator('.level')).toHaveText('CRITICAL');
  expect(
    await page.evaluate(() =>
      (document.activeElement as HTMLInputElement | null)?.getAttribute('name'),
    ),
  ).toBe('q-people_trapped');
});

test('location is an on/off switch: on pins the spot, off forgets it', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 25.6197, longitude: 85.146, accuracy: 25 });
  const sw = page.getByRole('switch', { name: 'Share my location' });
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText(/inside Patna district/)).toBeVisible();
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByText(/inside Patna district/)).toHaveCount(0);
  await expect(page.locator('#map')).toHaveCount(0);
});

test('language toggle switches the page to Hindi', async ({ page }) => {
  await page.getByRole('button', { name: /Hindi/ }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  await expect(page.getByText('क्या हो रहा है?')).toBeVisible();
});

test('accessibility: no serious or critical axe violations on input and result views', async ({
  page,
}) => {
  const scan = async () =>
    (await new AxeBuilder({ page }).analyze()).violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical',
    );
  expect(await scan()).toEqual([]);
  await page.getByRole('button', { name: /checklist instead/i }).click();
  await page.locator('.hazards label', { hasText: 'Flood' }).click();
  expect(await scan()).toEqual([]);
});

function sampleRecord() {
  const unknown: { value: string; source: string | null; evidence: string | null } = {
    value: 'unknown',
    source: null,
    evidence: null,
  };
  const flags = Object.fromEntries(
    [
      'people_trapped',
      'person_in_water',
      'person_missing',
      'severe_medical',
      'injury_or_illness',
      'fire_or_smoke',
      'electrical_hazard',
      'water_rising',
      'access_cut_off',
      'vehicle_crash',
      'violence_or_threat',
      'shelter_food_water_need',
      'building_damage',
    ].map((f) => [f, unknown]),
  );
  flags.people_trapped = {
    value: 'yes',
    source: 'reported',
    evidence: 'Children are stuck near the school',
  };
  flags.water_rising = { value: 'yes', source: 'reported', evidence: 'water levels are rising' };
  return {
    hazards: ['flood'],
    map_title: { en: 'Children trapped near a school', hi: 'स्कूल के पास बच्चे फँसे हैं' },
    is_genuine: true,
    not_genuine_reason: null,
    summary: 'Children stuck near a school; roads blocked; water rising.',
    reporter_relation: 'on_site',
    location: {
      text: 'near the school',
      locality_or_block: null,
      landmark: null,
      in_patna_district: 'unknown',
      source: 'reported',
    },
    time_text: null,
    people: { count_text: null, vulnerable: ['children'], source: 'reported' },
    flags,
    access: 'blocked',
    image_observations: ['The photo appears to show a street under water.'],
    forwarded_claims: [],
    already_contacted_authorities: 'unknown',
    missing: ['exact_location', 'people_count'],
    input_language: 'en',
    original_quote:
      'Children are stuck near the school, roads are blocked and water levels are rising.',
  };
}

test('a rejected report cannot be shared on the map', async ({ page }) => {
  await page.route('**/api/analyze', (r) =>
    r.fulfill({
      json: {
        record: { ...sampleRecord(), is_genuine: false, not_genuine_reason: 'Sample exercise' },
      },
    }),
  );
  await page.getByRole('textbox', { name: 'What is happening?' }).fill('This is a test');
  await page.getByRole('button', { name: 'Analyse report' }).click();
  await expect(page.locator('.add-map')).toContainText('Sample exercise');
  await expect(page.locator('.add-map button')).toHaveCount(0);
});

test('demo reports cannot reach the shared map', async ({ page }) => {
  await page.getByRole('button', { name: 'Children stuck near school' }).click();
  await expect(page.locator('.level')).toBeVisible();
  await expect(page.locator('.add-map')).toHaveCount(0);
});

test('only the signed title goes on a shared pin and a new report clears the stamp', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 25.615, longitude: 85.131, accuracy: 20 });
  await page.route('**/api/analyze', (r) =>
    r.fulfill({ json: { record: sampleRecord(), mapToken: 'sample-stamp' } }),
  );
  const submissions: Record<string, unknown>[] = [];
  await page.route('**/api/reports', (r) => {
    submissions.push(r.request().postDataJSON());
    return r.fulfill({ status: 201, json: { report: { id: 'report-1', status: 'unconfirmed' } } });
  });
  await page
    .getByRole('textbox', { name: 'What is happening?' })
    .fill('Children stuck near school. Personal detail.');
  const sw = page.getByRole('switch', { name: 'Share my location' });
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Analyse report' }).click();
  await page.locator('.add-map button').click();
  await expect(page.locator('.add-map')).toContainText('Sent.');
  expect(submissions[0]).toMatchObject({ title: sampleRecord().map_title, token: 'sample-stamp' });
  expect(submissions[0]).not.toHaveProperty('text');
  expect(submissions[0]).not.toHaveProperty('photo');
  await page.locator('.back-link').click();
  await page.getByRole('button', { name: /checklist instead/i }).click();
  await page.locator('.hazards label', { hasText: 'Flood' }).click();
  await page.locator('.add-map button').click();
  await expect(page.locator('.add-map')).toContainText('Sent.');
  expect(submissions).toHaveLength(2);
  expect(submissions[1]).not.toHaveProperty('token');
  await page.locator('.add-map button').click();
  await page.locator('#menu-button').click();
  await expect(page.locator('#drawer-mine .mr')).toHaveCount(2);
});

test('after the first online visit the checklist works on an offline reload', async ({
  page,
  context,
}) => {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) =>
        navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), {
          once: true,
        }),
      );
    }
  });
  await context.setOffline(true);
  try {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#tab-report').click();
    await page.getByRole('button', { name: /checklist instead/i }).click();
    await page.locator('.hazards label', { hasText: 'Flood' }).click();
    await page.locator('fieldset.tri', { hasText: 'People trapped' }).getByText('Yes').click();
    await expect(page.locator('.level')).toHaveText('CRITICAL');
    await expect(page.locator('.contact .num').first()).toHaveText('112');
  } finally {
    await context.setOffline(false);
  }
});
