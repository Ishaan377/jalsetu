import { describe, expect, test } from 'vitest';
import { applyOverrides } from '../../src/core/overrides.js';
import { assessUrgency } from '../../src/core/urgency.js';
import { make } from './helpers.js';
import type { Answers } from '../../src/core/types.js';

describe('applyOverrides', () => {
  test('sets answered flags as confirmed', () => {
    const r = applyOverrides(make({ hazards: ['flood'] }), { flags: { people_trapped: 'yes' } });
    expect(r.flags.people_trapped).toEqual({ value: 'yes', source: 'confirmed', evidence: null });
  });

  test('is pure and idempotent', () => {
    const base = make({ hazards: ['flood'] });
    const snapshot = JSON.stringify(base);
    const a: Answers = {
      flags: { water_rising: 'no' },
      locationText: 'Maner',
      peopleCount: '6',
      vulnerable: ['pregnant'],
    };
    const once = applyOverrides(base, a);
    expect(applyOverrides(once, a)).toEqual(once);
    expect(JSON.stringify(base)).toBe(snapshot);
  });

  test('location and people answers are confirmed and leave the missing list', () => {
    const base = make({ hazards: ['flood'], missing: ['exact_location', 'people_count'] });
    const r = applyOverrides(base, {
      locationText: 'Maner, Diara',
      landmark: 'PHC',
      peopleCount: '6',
      vulnerable: ['pregnant'],
    });
    expect(r.location).toMatchObject({
      text: 'Maner, Diara',
      landmark: 'PHC',
      source: 'confirmed',
    });
    expect(r.people).toMatchObject({
      count_text: '6',
      vulnerable: ['pregnant'],
      source: 'confirmed',
    });
    expect(r.missing).toEqual([]);
  });

  test('boat-only access marks the place as cut off', () => {
    const r = applyOverrides(make({ hazards: ['flood'] }), { access: 'boat_only' });
    expect(r.access).toBe('boat_only');
    expect(r.flags.access_cut_off.value).toBe('yes');
    expect(
      applyOverrides(make({ hazards: ['flood'] }), { access: 'road' }).flags.access_cut_off.value,
    ).toBe('no');
  });

  test('answering no to every danger question clears provisional', () => {
    const base = make({ hazards: ['flood'] });
    expect(assessUrgency(base).provisional).toBe(true);
    const r = applyOverrides(base, {
      flags: {
        people_trapped: 'no',
        water_rising: 'no',
        person_in_water: 'no',
        electrical_hazard: 'no',
        injury_or_illness: 'no',
      },
    });
    expect(assessUrgency(r).provisional).toBe(false);
  });

  test('a GPS district result overrides the model guess; unknown does not', () => {
    const base = make({ hazards: ['flood'] });
    expect(applyOverrides(base, {}, 'yes').location.in_patna_district).toBe('yes');
    const guessed = make({
      hazards: ['flood'],
      location: { ...base.location, in_patna_district: 'no' },
    });
    expect(applyOverrides(guessed, {}, 'unknown').location.in_patna_district).toBe('no');
  });

  test('checklist hazards replace the record hazards; last seen and contacted are stored', () => {
    const r = applyOverrides(make(), {
      hazards: ['missing_person'],
      lastSeen: 'yesterday 6 pm near Gandhi Maidan',
      contacted: 'yes',
    });
    expect(r.hazards).toEqual(['missing_person']);
    expect(r.time_text).toBe('yesterday 6 pm near Gandhi Maidan');
    expect(r.already_contacted_authorities).toBe('yes');
  });
});
