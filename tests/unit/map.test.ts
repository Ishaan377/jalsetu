import { describe, expect, it, vi } from 'vitest';
import {
  confirmation,
  direction,
  dangerZones,
  assessArea,
  type MapReport,
} from '../../src/core/area.js';
import { stateAt } from '../../src/core/stateAt.js';
import { feedSlug } from '../../src/core/states.js';
import {
  activeCap,
  clearAlertCache,
  loadAlerts,
  parseRss,
  forRegion,
} from '../../src/server/alerts.js';
import { parseNews } from '../../src/server/news.js';
import { createRateLimiter } from '../../src/server/rateLimit.js';
import { handleReports, memoryStore, storeFromEnv } from '../../src/server/reports.js';
import { summariseRain } from '../../src/core/conditions.js';

const now = Date.parse('2026-12-13T10:00:00Z');
const p = { lat: 25.594, lng: 85.138 };
const report = (id: string, offset = 0): MapReport => ({
  id,
  ...p,
  kind: 'flood',
  text: { en: 'Water', hi: 'पानी' },
  at: now + offset * 60000,
  origin: 'resident',
  severity: 2,
});
describe('local and national coverage', () => {
  it.each([
    [25.594, 85.138, 'BR', 'bihar'],
    [13.35, 74.79, 'KA', 'karnataka'],
    [28.62, 77.21, 'DL', 'delhi'],
    [19.08, 72.88, 'MH', 'maharashtra'],
    [26.847, 80.946, 'UP', 'uttar'],
    [13.08, 80.27, 'TN', 'tamil'],
    [51, 0, null, 'india'],
  ] as const)('selects a state feed at %s %s', (lat, lng, code, slug) => {
    expect(stateAt(lat, lng)).toBe(code);
    expect(feedSlug(code)).toBe(slug);
  });
  it('describes the closest zone on the compass', () => {
    expect(direction(p, { ...p, lat: p.lat + 0.1 }).hi).toBe('उत्तर');
    const r = assessArea({ ...p, lng: p.lng + 0.01 }, [report('a'), report('b'), report('c')], []);
    expect(r.zoneDirection?.en).toBe('west');
    expect(r.zoneEdgeM).toBeGreaterThan(500);
  });
  it('does not report zero rainfall when time samples are missing', () => {
    expect(
      summariseRain({ hourly: { time: ['2026-12-13T17:00'], precipitation: [0] } }, new Date(now)),
    ).toBeNull();
  });
  it('counts distinct reporters within one two-hour window', () => {
    const a = report('a');
    const all = [a, report('b', -100), report('c', 100), { ...a, id: 'd', by: 'id:a' }];
    expect(confirmation(a, all)).toEqual({ status: 'unconfirmed', reporters: 2 });
    expect(confirmation(a, [...all, report('new', 20)])).toEqual({
      status: 'verified',
      reporters: 3,
    });
  });
  it('never makes news a hazard, even next to verified reports', () => {
    const n = { ...report('n'), origin: 'news' as const, status: 'verified' as const };
    const all = [n, report('a'), report('b'), report('c')];
    expect(confirmation(n, all).status).toBe('unconfirmed');
    expect(dangerZones(all)[0]?.reportIds).not.toContain('n');
    expect(assessArea(p, [n], []).nearby).toHaveLength(0);
  });
  it('supports native Redis, the REST integration and explicit local-only mode', () => {
    expect(storeFromEnv({ REDIS_URL: 'redis://localhost:6379' })).not.toBeNull();
    expect(
      storeFromEnv({ KV_REST_API_URL: 'https://example.org', KV_REST_API_TOKEN: 'example' }),
    ).not.toBeNull();
    expect(storeFromEnv({})).toBeNull();
  });
  it('withholds pending locations and returns confirmed pins across India', async () => {
    const deps = { store: memoryStore(), limiter: createRateLimiter(10, 60000), now: () => now };
    const req = { ip: 'test', query: { region: 'india' }, origin: undefined, host: undefined };
    const send = (id: number) =>
      handleReports(
        {
          ...req,
          method: 'POST',
          body: { ...p, kind: 'flood', severity: 2, device: 'sample-phone-' + id },
        },
        deps,
      );
    const list = () => handleReports({ ...req, method: 'GET', body: null }, deps);
    await send(1);
    expect((await list()).body).toEqual({ reports: [], waiting: 1 });
    await send(2);
    await send(3);
    const body = (await list()).body;
    expect(body).toMatchObject({
      waiting: 0,
      reports: Array(3).fill({ status: 'verified', reporters: 3 }),
    });
    expect(JSON.stringify(body)).not.toContain('sample-phone');
  });
});

describe('SACHET feed and CAP documents', () => {
  const link = 'https://sachet.ndma.gov.in/cap_public_website/FetchXMLFile?identifier=123';
  const html =
    '<html><div>All India: CAP Disaster Alert Feeds</div><dl><dd><a href="' +
    link +
    '">Rain over Patna &amp; nearby areas</a></dd><dt><br><span class="comments">Sun, 13 Dec 2026 09:45:00 GMT</span></dt></dl></html>';
  const cap =
    '<cap:alert><cap:status>Actual</cap:status><cap:msgType>Update</cap:msgType><cap:scope>Public</cap:scope><cap:sender>Bihar-SDMA</cap:sender><cap:info><cap:language>en-IN</cap:language><cap:severity>Severe</cap:severity><cap:expires>2026-12-13T17:00:00+05:30</cap:expires><cap:headline>Heavy rainfall in Patna</cap:headline></cap:info><cap:info><cap:language>HI</cap:language><cap:headline>पटना में भारी बारिश</cap:headline></cap:info></cap:alert>';
  const entry = parseRss(html)[0]!;
  it('reads rendered and national feeds and both languages of an active alert', () => {
    expect(entry.title).toContain('Patna & nearby');
    expect(forRegion([entry], 'india')).toHaveLength(1);
    expect(activeCap(cap, entry, now)).toMatchObject({
      titleHi: 'पटना में भारी बारिश',
      urgent: true,
      source: 'Bihar-SDMA',
    });
    expect(activeCap(cap, entry, now + 2 * 3600000)).toBeNull();
    expect(activeCap(cap.replace('Actual', 'Test'), entry, now)).toBeNull();
    expect(activeCap(cap.replace('Update', 'Cancel'), entry, now)).toBeNull();
  });
  it('caches the feed, revalidates ETags and drops expired messages', async () => {
    clearAlertCache();
    const fetcher = vi.fn(async (u: RequestInfo | URL, init?: RequestInit) => {
      if (new Headers(init?.headers).get('If-None-Match') === '"abc"') {
        return new Response(null, { status: 304 });
      }
      return new Response(u === link ? cap : html, { headers: { ETag: '"abc"' } });
    });
    expect(await loadAlerts(fetcher, now, 'BR')).toHaveLength(1);
    expect(await loadAlerts(fetcher, now + 1000, 'BR')).toHaveLength(1);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(await loadAlerts(fetcher, now + 2 * 3600000, 'BR')).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect(fetcher.mock.calls[0]![0]).toContain('rss_bihar.xml');
    clearAlertCache();
  });
  it('treats a broken upstream response as unavailable', async () => {
    clearAlertCache();
    await expect(loadAlerts(async () => new Response('<html>Oops</html>'), now)).rejects.toThrow();
    clearAlertCache();
  });
});
it('news needs a matching place, flood wording, fresh date and a publisher link', () => {
  const rss =
    '<rss><item><title>Heavy rain in Patna</title><link>https://newsonair.gov.in/heavy-rain/</link><pubDate>Sun, 13 Dec 2026 09:30:00 GMT</pubDate></item></rss>';
  expect(parseNews(rss, now)[0]).toMatchObject({
    origin: 'news',
    status: 'unconfirmed',
    lat: 25.594,
  });
  for (const bad of [
    rss.replace('Patna', 'Unknown'),
    rss.replace('Heavy rain', 'Arts festival'),
    rss.replace('.gov.in/', '.gov.in.example.com/'),
    rss.replace('13 Dec', '02 Dec'),
  ]) {
    expect(parseNews(bad, now)).toEqual([]);
  }
});
