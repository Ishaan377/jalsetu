import { describe, expect, test } from 'vitest';
import { rainCategory, rainUrl, summariseRain } from '../../src/core/conditions.js';

function forecast(startHour: string, values: number[]) {
  const base = Date.parse(`${startHour}:00+05:30`);
  const time = values.map((_, i) => {
    const d = new Date(base + i * 3600_000 + 5.5 * 3600_000);
    return d.toISOString().slice(0, 16);
  });
  return { hourly: { time, precipitation: values } };
}

describe('rainUrl', () => {
  test('rounds coordinates to 2 decimals and asks for hourly precipitation in IST', () => {
    const url = rainUrl(25.619712, 85.146099);
    expect(url).toContain('latitude=25.62');
    expect(url).toContain('longitude=85.15');
    expect(url).toContain('hourly=precipitation');
    expect(url).toContain('timezone=Asia%2FKolkata');
    expect(url.startsWith('https://api.open-meteo.com/v1/forecast?')).toBe(true);
  });
});

describe('rainCategory (IMD 24-hour bands)', () => {
  test.each([
    [0, 'none'],
    [2.4, 'very_light'],
    [2.5, 'light'],
    [15.5, 'light'],
    [15.6, 'moderate'],
    [64.5, 'heavy'],
    [115.6, 'very_heavy'],
    [204.5, 'extremely_heavy'],
  ] as const)('%s mm → %s', (mm, cat) => {
    expect(rainCategory(mm)).toBe(cat);
  });
});

describe('summariseRain', () => {
  test('sums the next 24 hours from now', () => {
    const json = forecast(
      '2026-12-13T10:00',
      [...Array(30)].map(() => 3),
    );
    const s = summariseRain(json, new Date('2026-12-13T10:20:00+05:30'));
    expect(s?.mm24).toBe(72);
    expect(s?.category).toBe('heavy');
  });

  test('ignores hours before now', () => {
    const json = forecast(
      '2026-12-13T00:00',
      [...Array(48)].map((_, i) => (i < 10 ? 100 : 0)),
    );
    expect(summariseRain(json, new Date('2026-12-13T10:20:00+05:30'))?.mm24).toBe(0);
  });

  test('malformed responses give null', () => {
    expect(summariseRain({}, new Date())).toBeNull();
    expect(summariseRain({ hourly: { time: ['x'], precipitation: ['a'] } }, new Date())).toBeNull();
    expect(summariseRain(null, new Date())).toBeNull();
  });
});
