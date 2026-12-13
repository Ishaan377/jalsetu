import type { MapReport } from '../core/area.js';
import { regionAt, type RegionId } from '../core/regions.js';
import { tag } from './alerts.js';

// City centres only. These are place mentions in a headline, never incident coordinates.
const places: [string, number, number][] = [
  ['Danapur', 25.636, 85.047],
  ['Gandhi Ghat', 25.62, 85.161],
  ['Kankarbagh', 25.594, 85.159],
  ['Patna', 25.594, 85.138],
  ['Bhagalpur', 25.243, 86.985],
  ['Muzaffarpur', 26.12, 85.365],
  ['Darbhanga', 26.155, 85.891],
  ['Purnia', 25.78, 87.48],
  ['Gopalganj', 26.47, 84.44],
  ['Manipal', 13.353, 74.793],
  ['Udupi', 13.341, 74.742],
  ['Kundapura', 13.63, 74.69],
  ['Bengaluru|Bangalore', 12.972, 77.595],
  ['Mangaluru|Mangalore', 12.91, 74.86],
  ['Delhi', 28.614, 77.209],
  ['Mumbai', 19.076, 72.878],
  ['Kolkata', 22.573, 88.364],
  ['Chennai', 13.083, 80.271],
  ['Pune', 18.52, 73.857],
  ['Hyderabad', 17.385, 78.487],
  ['Kochi', 9.931, 76.267],
  ['Thiruvananthapuram', 8.524, 76.937],
  ['Guwahati', 26.145, 91.736],
  ['Lucknow', 26.847, 80.946],
  ['Varanasi', 25.317, 82.974],
  ['Prayagraj', 25.435, 81.846],
  ['Jaipur', 26.912, 75.787],
  ['Ahmedabad', 23.023, 72.571],
  ['Bhopal', 23.26, 77.413],
  ['Bhubaneswar', 20.296, 85.825],
  ['Dehradun', 30.317, 78.033],
  ['Srinagar', 34.084, 74.797],
];

const WEEK = 7 * 24 * 3600_000;
export function parseNews(xml: string, now: number): MapReport[] {
  const reports: MapReport[] = [];
  for (const item of xml.match(/<item\b[^>]*>[\s\S]*?<\/item>/gi) ?? []) {
    const title = tag(item, 'title')
      .replace(/&#8217;/g, "'")
      .replace(/&#(?:8211|8212);/g, '–');
    const at = Date.parse(tag(item, 'pubDate'));
    const link = tag(item, 'link');
    if (
      !Number.isFinite(at) ||
      at > now ||
      now - at > WEEK ||
      !/^https:\/\/(?:www\.)?newsonair\.gov\.in\/[a-z0-9-]+\/?$/i.test(link)
    ) {
      continue;
    }
    if (
      !/\b(flood(?:ing|s|ed)?|water[- ]?logg(?:ing|ed)|inundat\w*|heavy rain\w*)\b/i.test(title)
    ) {
      continue;
    }
    const place = places.find(([pattern]) =>
      new RegExp('\\b(' + pattern + ')\\b', 'i').test(title),
    );
    if (!place) continue;
    const [, lat, lng] = place;
    const waterlogging = /water[- ]?logg/i.test(title);
    reports.push({
      id: 'news-' + link,
      at,
      lat,
      lng,
      kind: waterlogging ? 'waterlogging' : 'flood',
      origin: 'news',
      severity: 1,
      status: 'unconfirmed',
      sourceName: 'Akashvani News',
      link,
      text: { en: title.slice(0, 200), hi: title.slice(0, 200) },
    });
  }
  return reports;
}

let cache: { at: number; items: MapReport[] } | null = null;
export async function loadNews(region: RegionId, fetcher: typeof fetch = fetch, now = Date.now()) {
  if (!cache || now - cache.at >= 30 * 60_000) {
    const result = await Promise.allSettled(
      ['flood', 'heavy rain', 'waterlogging'].map(async (term) => {
        const res = await fetcher(
          'https://www.newsonair.gov.in/feed/?s=' + encodeURIComponent(term),
          { signal: AbortSignal.timeout(7000) },
        );
        if (!res.ok) throw new Error('News unavailable');
        const xml = await res.text();
        if (!/<rss\b/i.test(xml)) throw new Error('Invalid feed');
        return parseNews(xml, now);
      }),
    );
    if (result.every((r) => r.status === 'rejected')) throw new Error('News unavailable');
    const items = result
      .flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
      .sort((a, b) => b.at - a.at);
    // Keep the newest mention per place, otherwise several pins hide each other.
    cache = {
      at: now,
      items: items.filter(
        (r, i) => items.findIndex((q) => q.lat === r.lat && q.lng === r.lng) === i,
      ),
    };
  }
  return cache.items.filter(
    (r) => now - r.at <= WEEK && (region === 'india' || regionAt(r.lat, r.lng) === region),
  );
}
