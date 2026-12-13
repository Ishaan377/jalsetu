import { describe, expect, test } from 'vitest';
import { matchResources } from '../../src/core/resources.js';
import { buildReport } from '../../src/core/report.js';
import { assessUrgency } from '../../src/core/urgency.js';
import { make } from './helpers.js';

const now = new Date('2026-12-13T10:30:00+05:30');
const r = make({
  hazards: ['flood'],
  summary: 'Children stuck near a school, water rising.',
  location: {
    text: 'near the school',
    locality_or_block: 'Maner',
    landmark: null,
    in_patna_district: 'unknown',
    source: 'reported',
  },
  people: { count_text: null, vulnerable: ['children'], source: 'reported' },
  image_observations: ['The photo appears to show a flooded street.'],
  forwarded_claims: ['The embankment has broken.'],
  flags: { people_trapped: 'yes', water_rising: ['yes', 'forwarded'] },
});
const ctx = (fix: { lat: number; lng: number; accuracyM: number } | null) => ({
  lang: 'en' as const,
  fix,
  entries: matchResources(r).entries,
  openQuestions: [],
  now,
});

describe('buildReport', () => {
  test('full report lists unconfirmed items in their own section', () => {
    const { full } = buildReport(r, assessUrgency(r), ctx(null));
    const section = full.split('Not confirmed')[1] ?? '';
    expect(section).toContain('The embankment has broken.');
    expect(section).toContain('The photo appears to show a flooded street.');
  });

  test('labels each danger sign with where it came from', () => {
    const { full } = buildReport(r, assessUrgency(r), ctx(null));
    expect(full).toMatch(/People are trapped \(reported by the sender\)/);
    expect(full).toMatch(/forwarded message, not confirmed/);
  });

  test('uses a map pin link with a GPS fix, a search link without', () => {
    expect(
      buildReport(r, assessUrgency(r), ctx({ lat: 25.6, lng: 85.1, accuracyM: 20 })).full,
    ).toContain('https://www.google.com/maps/search/?api=1&query=25.600000%2C85.100000');
    expect(buildReport(r, assessUrgency(r), ctx(null)).full).toContain('Patna%2C%20Bihar');
  });

  test('short version fits 320 characters and carries level and place', () => {
    const { short } = buildReport(
      r,
      assessUrgency(r),
      ctx({ lat: 25.6, lng: 85.1, accuracyM: 20 }),
    );
    expect(short.length).toBeLessThanOrEqual(320);
    expect(short).toContain('CRITICAL');
    expect(short).toContain('Maner');
  });

  test('includes the not-official disclaimer and the contacts', () => {
    const { full } = buildReport(r, assessUrgency(r), ctx(null));
    expect(full).toContain('not an official emergency assessment');
    expect(full).toContain('112');
  });

  test('Hindi report is in Hindi', () => {
    const { full } = buildReport(r, assessUrgency(r), { ...ctx(null), lang: 'hi' });
    expect(full).toContain('पुष्टि नहीं');
  });

  test('a callback number appears only when given', () => {
    expect(buildReport(r, assessUrgency(r), ctx(null)).full).not.toContain('Call back');
    expect(
      buildReport(r, assessUrgency(r), { ...ctx(null), callback: '98xxxxxx01' }).full,
    ).toContain('98xxxxxx01');
  });
});

describe('short report with long content', () => {
  test('still fits and keeps the level when every part is long', () => {
    const long = make({
      hazards: ['flood', 'waterlogging', 'electrical'],
      location: {
        text: 'x'.repeat(150),
        locality_or_block: 'Maner',
        landmark: 'y'.repeat(150),
        in_patna_district: 'yes',
        source: 'reported',
      },
      people: {
        count_text: 'about forty families',
        vulnerable: ['children', 'elderly', 'pregnant'],
        source: 'reported',
      },
      flags: {
        people_trapped: 'yes',
        person_in_water: 'yes',
        electrical_hazard: 'yes',
        fire_or_smoke: 'yes',
      },
    });
    const { short } = buildReport(long, assessUrgency(long), { ...ctx(null), entries: [] });
    expect(short.length).toBeLessThanOrEqual(320);
    expect(short.startsWith('[JalSetu] CRITICAL')).toBe(true);
  });
});

describe('map link with an imprecise GPS fix', () => {
  test('uses the described place, not a 5 km GPS point', () => {
    const { full } = buildReport(
      r,
      assessUrgency(r),
      ctx({ lat: 25.6, lng: 85.1, accuracyM: 5000 }),
    );
    expect(full).not.toContain('query=25.600000');
    expect(full).toContain('Patna%2C%20Bihar');
  });
});
