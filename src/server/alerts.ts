/**
 * /api/alerts: official alerts for a region from India's national CAP alert feed (NDMA SACHET),
 * which carries IMD, CWC and state disaster-authority warnings. Parsed on the server so the
 * page's content security policy can stay at connect-src 'self'.
 */
import { REGIONS } from '../core/regions.js';
import type { RegionId } from '../core/regions.js';

export const SACHET_RSS = 'https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml';

export interface OfficialAlert {
  id: string;
  title: string;
  body: string;
  /** Who issued it, as the feed names it. */
  source: string;
  /** Epoch ms, or null when the feed gave no usable date. */
  at: number | null;
  urgent: boolean;
  link: string | null;
}

const decode = (s: string) =>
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

function tag(item: string, name: string): string {
  const m = item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? decode(m[1]!) : '';
}

const URGENT = /\b(red|extreme|severe|evacuat\w*|danger)\b/i;

/** All items in an RSS document. Tolerant: anything missing becomes empty. */
export function parseRss(xml: string): OfficialAlert[] {
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? [];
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
      const t = `${a.title} ${a.body}`.toLowerCase();
      return words.some((w) => t.includes(w.toLowerCase()));
    })
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
    .slice(0, limit);
}

let cache: { at: number; items: OfficialAlert[] } | null = null;

/** Fetches the feed at most every 5 minutes per instance. */
export async function loadAlerts(
  fetcher: typeof fetch = fetch,
  now = Date.now(),
): Promise<OfficialAlert[]> {
  if (cache && now - cache.at < 5 * 60_000) return cache.items;
  const res = await fetcher(SACHET_RSS, {
    headers: { Accept: 'application/rss+xml, application/xml, text/xml' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`feed ${res.status}`);
  const items = parseRss(await res.text());
  cache = { at: now, items };
  return items;
}

export function clearAlertCache() {
  cache = null;
}
