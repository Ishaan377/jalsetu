/**
 * /api/alerts: official alerts for a region from India's national CAP alert feed (NDMA SACHET),
 * which carries IMD, CWC and state disaster-authority warnings. Parsed on the server so the
 * page's content security policy can stay at connect-src 'self'.
 */
import { feedSlug } from '../core/states.js';
import { REGIONS } from '../core/regions.js';
import type { RegionId } from '../core/regions.js';

export const SACHET_RSS = 'https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml';

export interface OfficialAlert {
  id: string;
  title: string;
  body: string;
  titleHi?: string;
  bodyHi?: string;
  expires?: number;
  /** Who issued it, as the feed names it. */
  source: string;
  /** Epoch ms, or null when the feed gave no usable date. */
  at: number | null;
  urgent: boolean;
  link: string | null;
}

export const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

export function tag(item: string, name: string): string {
  const m = item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? decode(m[1]!) : '';
}

const URGENT = /\b(red|extreme|severe|evacuat\w*|danger)\b/i;

/** All items in an RSS document. Tolerant: anything missing becomes empty. */
export function parseRss(xml: string): OfficialAlert[] {
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? [];
  if (!items.length && /CAP Disaster Alert Feeds/i.test(xml)) {
    // SACHET also serves a transformed feed with one <dd>/<dt> pair per entry.
    const rows = [
      ...xml.matchAll(
        /<dd\b[^>]*>\s*<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>\s*<\/dd>\s*<dt\b[^>]*>([\s\S]*?)<\/dt>/gi,
      ),
    ];
    if (!rows.length && /<dd\b/i.test(xml)) throw new Error('Invalid SACHET entries');
    return rows.map(([, link, text, date]) => {
      const title = decode(text!);
      const at = Date.parse(decode(date!));
      return {
        id: link!,
        title,
        body: '',
        source: 'NDMA SACHET',
        at: Number.isFinite(at) ? at : null,
        urgent: URGENT.test(title),
        link: link!,
      };
    });
  }
  return items.map((it, i) => {
    const title = tag(it, 'title');
    const body = tag(it, 'description');
    const date = Date.parse(tag(it, 'pubDate'));
    const link = tag(it, 'link');
    return {
      id: tag(it, 'guid') || link || `${i}-${title}`,
      title,
      body: body.slice(0, 600),
      source: tag(it, 'author') || tag(it, 'category') || 'NDMA SACHET',
      at: Number.isFinite(date) ? date : null,
      urgent: URGENT.test(`${title} ${body}`),
      link: /^https:\/\//.test(link) ? link : null,
    };
  });
}

/** Alerts that name the region, newest first. */
export function forRegion(all: OfficialAlert[], region: RegionId, limit = 20): OfficialAlert[] {
  const words = REGIONS[region].keywords;
  return all
    .filter((a) => {
      if (region === 'india') return true;
      const t = `${a.title} ${a.body}`.toLowerCase();
      return words.some((w) => t.includes(w.toLowerCase()));
    })
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
    .slice(0, limit);
}

const cache = new Map<string, { at: number; xml: string; etag: string | null }>();
const pending = new Map<string, Promise<string>>();
const TTL = 5 * 60_000;

async function cachedXml(url: string, fetcher: typeof fetch, now: number) {
  const saved = cache.get(url);
  if (saved && now - saved.at < TTL) return saved.xml;
  if (pending.has(url)) return pending.get(url)!;
  const request = (async () => {
    const res = await fetcher(url, {
      headers: {
        Accept: 'application/rss+xml, application/xml, text/xml',
        ...(saved?.etag ? { 'If-None-Match': saved.etag } : {}),
      },
      redirect: 'error',
      signal: AbortSignal.timeout(4700),
    });
    if (res.status === 304 && saved) {
      saved.at = now;
      return saved.xml;
    }
    if (!res.ok) throw new Error('Feed unavailable');
    const xml = await res.text();
    if (cache.size >= 250) cache.delete(cache.keys().next().value!);
    cache.set(url, { at: now, xml, etag: res.headers.get('etag') });
    return xml;
  })();
  pending.set(url, request);
  try {
    return await request;
  } finally {
    pending.delete(url);
  }
}

/** Show only actual, public, unexpired CAP messages. Keep English and Hindi when supplied. */
export function activeCap(xml: string, item: OfficialAlert, now: number): OfficialAlert | null {
  const raw = xml.replace(/<(\/?)cap:/gi, '<$1');
  if (!/<alert\b/i.test(raw)) throw new Error('Invalid CAP document');
  if (
    tag(raw, 'status') !== 'Actual' ||
    tag(raw, 'scope') !== 'Public' ||
    !['Alert', 'Update'].includes(tag(raw, 'msgType'))
  ) {
    return null;
  }
  const infos = raw.match(/<info\b[^>]*>[\s\S]*?<\/info>/gi) ?? [];
  const en = infos.find((i) => /^en/i.test(tag(i, 'language'))) ?? infos[0];
  const hi = infos.find((i) => /^hi/i.test(tag(i, 'language')));
  if (!en) return null;
  const expires = Date.parse(tag(en, 'expires'));
  const effective = Date.parse(tag(en, 'effective') || tag(raw, 'sent'));
  if (!Number.isFinite(expires) || expires <= now || effective > now) return null;
  return {
    ...item,
    expires,
    title: tag(en, 'headline') || item.title,
    body: (tag(en, 'description') || tag(en, 'instruction')).slice(0, 600),
    titleHi: hi ? tag(hi, 'headline') : undefined,
    bodyHi: hi ? (tag(hi, 'description') || tag(hi, 'instruction')).slice(0, 600) : undefined,
    source: tag(en, 'senderName') || tag(raw, 'sender') || item.source,
    urgent: /^(Severe|Extreme)$/i.test(tag(en, 'severity')),
  };
}

export async function loadAlerts(
  fetcher: typeof fetch = fetch,
  now = Date.now(),
  state: string | null = null,
) {
  const url = SACHET_RSS.replace('rss_india', 'rss_' + feedSlug(state));
  const xml = await cachedXml(url, fetcher, now);
  if (!/<rss\b|CAP Disaster Alert Feeds/i.test(xml)) throw new Error('Invalid feed');
  const ordered = forRegion(parseRss(xml), 'india', 100);
  const recent = ordered
    .filter((a) => a.at && a.at <= now && now - a.at <= 48 * 3600_000)
    .slice(0, 10);
  const results = await Promise.allSettled(
    recent.map(async (item) => {
      if (
        !item.link ||
        !/^https:\/\/sachet\.ndma\.gov\.in\/cap_public_website\/FetchXMLFile\?identifier=\d+$/i.test(
          item.link,
        )
      ) {
        throw new Error('Missing SACHET source');
      }
      return activeCap(await cachedXml(item.link, fetcher, now), item, now);
    }),
  );
  if (results.length && results.every((r) => r.status === 'rejected')) {
    throw new Error('CAP unavailable');
  }
  const valid = results.flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []));
  return valid.filter(
    (a, i) => valid.findIndex((b) => a.title === b.title && a.source === b.source) === i,
  );
}

export async function regionalAlerts(region: RegionId, state: unknown) {
  const code =
    region === 'patna'
      ? 'BR'
      : region === 'udupi'
        ? 'KA'
        : typeof state === 'string'
          ? state
          : null;
  return loadAlerts(fetch, Date.now(), code);
}

export function clearAlertCache() {
  cache.clear();
}
