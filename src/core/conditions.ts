/** Rain forecast from Open-Meteo (free, no key). Information only: it never changes urgency. */

export type RainCategory =
  'none' | 'very_light' | 'light' | 'moderate' | 'heavy' | 'very_heavy' | 'extremely_heavy';

/** Coordinates are rounded to 2 decimals (~1 km) before leaving the device. */
export function rainUrl(lat: number, lng: number): string {
  const p = new URLSearchParams({
    latitude: lat.toFixed(2),
    longitude: lng.toFixed(2),
    hourly: 'precipitation',
    forecast_days: '2',
    timezone: 'Asia/Kolkata',
  });
  return `https://api.open-meteo.com/v1/forecast?${p.toString()}`;
}

/** IMD 24-hour rainfall categories (mm). */
export function rainCategory(mm: number): RainCategory {
  if (mm < 0.1) return 'none';
  if (mm < 2.5) return 'very_light';
  if (mm <= 15.5) return 'light';
  if (mm <= 64.4) return 'moderate';
  if (mm <= 115.5) return 'heavy';
  if (mm <= 204.4) return 'very_heavy';
  return 'extremely_heavy';
}

const HOUR = 3600_000;

/** Total forecast rain over the next 24 hours, or null if the response isn't usable. */
export function summariseRain(
  json: unknown,
  now: Date,
): { mm24: number; category: RainCategory } | null {
  const hourly = (json as { hourly?: { time?: unknown; precipitation?: unknown } } | null)?.hourly;
  if (!hourly || !Array.isArray(hourly.time) || !Array.isArray(hourly.precipitation)) return null;
  const start = Math.floor(now.getTime() / HOUR + 5.5) * HOUR - 5.5 * HOUR;
  let total = 0;
  let valid = 0;
  hourly.time.forEach((t: unknown, i: number) => {
    const v = (hourly.precipitation as unknown[])[i];
    const at = typeof t === 'string' ? Date.parse(`${t}:00+05:30`) : NaN;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || Number.isNaN(at)) return;
    if (at >= start && at < start + 24 * HOUR) {
      valid++;
      total += v;
    }
  });
  if (valid !== 24) return null;
  const mm24 = Math.round(total * 10) / 10;
  return { mm24, category: rainCategory(mm24) };
}
