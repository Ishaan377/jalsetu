import { describe, expect, it } from 'vitest';
import { parseSubmit, publicList } from '../../src/core/live.js';
import type { StoredReport } from '../../src/core/live.js';
import { regionAt } from '../../src/core/regions.js';
import { forRegion, parseRss } from '../../src/server/alerts.js';
import { createRateLimiter } from '../../src/server/rateLimit.js';
import { handleReports, memoryStore } from '../../src/server/reports.js';

const MANIPAL = { lat: 13.3525, lng: 74.7928 };
const PATNA = { lat: 25.6, lng: 85.14 };
const ok = (p = MANIPAL, device = 'device-aaaa-1111') => ({
  ...p,
  kind: 'flood',
  severity: 2,
  text: 'Water on the road  near the bus stop',
  device,
});

describe('regions', () => {
  it('knows Patna, Manipal and Udupi, and nothing else', () => {
    expect(regionAt(PATNA.lat, PATNA.lng)).toBe('patna');
    expect(regionAt(MANIPAL.lat, MANIPAL.lng)).toBe('udupi');
    expect(regionAt(13.3409, 74.7421)).toBe('udupi');
    expect(regionAt(12.97, 77.59)).toBeNull(); // Bengaluru
  });
});

describe('report submissions', () => {
  it('accepts a clean report and tidies its text', () => {
    const r = parseSubmit(ok());
    expect('ok' in r && r.ok.text).toBe('Water on the road near the bus stop');
    expect('region' in r && r.region).toBe('udupi');
  });
  it('refuses bad input and places outside the covered areas', () => {
    expect(parseSubmit({ ...ok(), kind: 'aliens' })).toEqual({ error: 'bad_request' });
    expect(parseSubmit({ ...ok(), severity: 9 })).toEqual({ error: 'bad_request' });
    expect(parseSubmit({ ...ok(), device: 'x' })).toEqual({ error: 'bad_request' });
    expect(parseSubmit(ok({ lat: 12.97, lng: 77.59 }))).toEqual({ error: 'outside_area' });
  });
});

describe('shared reports', () => {
  const t0 = Date.parse('2026-12-13T10:00:00Z');
  const base = { region: 'udupi' as const, kind: 'flood' as const, severity: 2 as const, text: '' };
  const near = (id: string, by: string, dLat = 0): StoredReport => ({
    ...base,
    id,
    by,
    lat: MANIPAL.lat + dLat,
    lng: MANIPAL.lng,
    at: t0,
  });

  it('needs three different senders before a report is verified', () => {
    const sameSender = [near('a', 'x'), near('b', 'x', 0.001), near('c', 'x', 0.002)];
    expect(publicList(sameSender, 'udupi', t0).every((r) => r.status === 'unconfirmed')).toBe(true);
    const three = [near('a', 'x'), near('b', 'y', 0.001), near('c', 'z', 0.002)];
    expect(publicList(three, 'udupi', t0).every((r) => r.status === 'verified')).toBe(true);
  });
  it('drops old reports and never sends the sender key', () => {
    const list = publicList([near('a', 'x')], 'udupi', t0 + 7 * 3600_000);
    expect(list).toEqual([]);
    expect(Object.keys(publicList([near('a', 'x')], 'udupi', t0)[0]!)).not.toContain('by');
  });

  it('runs the whole flow through the handler', async () => {
    const store = memoryStore();
    const deps = { store, limiter: createRateLimiter(100, 60_000), now: () => t0 };
    const post = (device: string, dLat: number) =>
      handleReports(
        {
          method: 'POST',
          ip: '1.1.1.1',
          query: {},
          body: ok({ lat: MANIPAL.lat + dLat, lng: MANIPAL.lng }, device),
          origin: undefined,
          host: 'x',
        },
        deps,
      );
    const first = await post('device-aaaa-0001', 0);
    expect(first.status).toBe(201);
    await post('device-aaaa-0002', 0.001);
    await post('device-aaaa-0003', 0.002);
    const got = await handleReports(
      {
        method: 'GET',
        ip: '1',
        query: { region: 'udupi' },
        body: null,
        origin: undefined,
        host: 'x',
      },
      deps,
    );
    expect(got.status).toBe(200);
    const reports = (got.body as { reports: { status: string }[] }).reports;
    expect(reports).toHaveLength(3);
    expect(reports.every((r) => r.status === 'verified')).toBe(true);
  });
  it('says so when no database is set up', async () => {
    const r = await handleReports(
      {
        method: 'GET',
        ip: '1',
        query: { region: 'patna' },
        body: null,
        origin: undefined,
        host: 'x',
      },
      { store: null, limiter: createRateLimiter() },
    );
    expect(r.status).toBe(503);
  });
  it('limits how often one phone can send', async () => {
    const deps = { store: memoryStore(), limiter: createRateLimiter(2, 60_000), now: () => t0 };
    const req = {
      method: 'POST',
      ip: '2.2.2.2',
      query: {},
      body: ok(),
      origin: undefined,
      host: 'x',
    };
    await handleReports(req, deps);
    await handleReports(req, deps);
    expect((await handleReports(req, deps)).status).toBe(429);
  });
});

describe('official alerts', () => {
  const xml = `<?xml version="1.0"?><rss><channel>
    <item><title>Heavy rainfall warning for Udupi</title><description><![CDATA[Orange alert: heavy rain likely in Udupi &amp; Dakshina Kannada]]></description>
      <pubDate>Sun, 13 Dec 2026 06:00:00 GMT</pubDate><author>India Meteorological Department</author><link>https://sachet.ndma.gov.in/cap_public_website/FetchXMLFile?identifier=1</link><guid>a1</guid></item>
    <item><title>Flood warning</title><description>Red alert: Ganga rising at Patna, evacuate low areas</description>
      <pubDate>Sun, 13 Dec 2026 07:00:00 GMT</pubDate><author>Central Water Commission</author><guid>b2</guid></item>
    <item><title>Thunderstorm</title><description>Kolkata</description><guid>c3</guid></item>
  </channel></rss>`;
  it('reads the feed and keeps only alerts that name the area', () => {
    const all = parseRss(xml);
    expect(all).toHaveLength(3);
    const udupi = forRegion(all, 'udupi');
    expect(udupi.map((a) => a.id)).toEqual(['a1']);
    expect(udupi[0]!.body).toContain('Udupi & Dakshina');
    expect(udupi[0]!.source).toBe('India Meteorological Department');
    const patna = forRegion(all, 'patna');
    expect(patna[0]!.urgent).toBe(true);
    expect(patna[0]!.link).toBeNull();
  });
});
