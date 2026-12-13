import { describe, expect, test } from 'vitest';
import { assessUrgency, peoplePresent } from '../../src/core/urgency.js';
import { allNo, make } from './helpers.js';
import type { Level } from '../../src/core/types.js';

const people = { count_text: null, vulnerable: [], source: null };
const kids = { count_text: null, vulnerable: ['children' as const], source: 'reported' as const };
const elders = { count_text: null, vulnerable: ['elderly' as const], source: 'reported' as const };
const three = { count_text: '3 people', vulnerable: [], source: 'reported' as const };

const cases: [string, Parameters<typeof make>[0], Level][] = [
  [
    'people trapped → critical',
    { hazards: ['flood'], flags: { people_trapped: 'yes' } },
    'critical',
  ],
  [
    'person in water → critical',
    { hazards: ['flood'], flags: { person_in_water: 'yes' } },
    'critical',
  ],
  [
    'severe medical → critical',
    { hazards: ['medical'], flags: { severe_medical: 'yes' } },
    'critical',
  ],
  ['fire → critical', { hazards: ['fire'], flags: { fire_or_smoke: 'yes' } }, 'critical'],
  [
    'live wire in flood → critical',
    { hazards: ['flood'], flags: { electrical_hazard: 'yes' } },
    'critical',
  ],
  [
    'live wire, nobody, no water → high',
    { hazards: ['electrical'], people, flags: { electrical_hazard: 'yes' } },
    'high',
  ],
  [
    'violence → critical',
    { hazards: ['public_safety'], flags: { violence_or_threat: 'yes' } },
    'critical',
  ],
  [
    'missing child → critical',
    { hazards: ['missing_person'], people: kids, flags: { person_missing: 'yes' } },
    'critical',
  ],
  [
    'missing adult → high',
    { hazards: ['missing_person'], flags: { person_missing: 'yes' } },
    'high',
  ],
  ['injury → high', { hazards: ['road_accident'], flags: { injury_or_illness: 'yes' } }, 'high'],
  ['vehicle crash → high', { hazards: ['road_accident'], flags: { vehicle_crash: 'yes' } }, 'high'],
  [
    'water rising with people → high',
    { hazards: ['flood'], people: three, flags: { water_rising: 'yes' } },
    'high',
  ],
  [
    'water rising, no people → moderate',
    { hazards: ['flood'], flags: { water_rising: 'yes' } },
    'moderate',
  ],
  [
    'cut off with elderly → high',
    { hazards: ['flood'], people: elders, flags: { access_cut_off: 'yes' } },
    'high',
  ],
  [
    'food need with elderly → high',
    { hazards: ['food_water_shortage'], people: elders, flags: { shelter_food_water_need: 'yes' } },
    'high',
  ],
  [
    'food need alone → moderate',
    { hazards: ['food_water_shortage'], flags: { shelter_food_water_need: 'yes' } },
    'moderate',
  ],
  [
    'building damage, people inside unknown → high',
    { hazards: ['building_damage'], flags: { building_damage: 'yes' } },
    'high',
  ],
  [
    'flood, road blocked → moderate',
    { hazards: ['flood'], access: 'blocked', flags: allNo() },
    'moderate',
  ],
  ['flood, nothing else → low', { hazards: ['flood'], flags: allNo() }, 'low'],
  ['unclear, no flags → needs info', { hazards: ['unclear'] }, 'needs_info'],
  [
    'unclear but someone trapped → critical',
    { hazards: ['unclear'], flags: { people_trapped: 'yes' } },
    'critical',
  ],
];

describe('assessUrgency levels', () => {
  test.each(cases)('%s', (_name, patch, level) => {
    expect(assessUrgency(make(patch)).level).toBe(level);
  });
});

describe('assessUrgency reasons and modifiers', () => {
  test('every matched danger rule is a reason, with its flag source', () => {
    const r = make({
      hazards: ['flood'],
      people: kids,
      flags: { people_trapped: 'yes', water_rising: ['yes', 'observed'] },
    });
    const u = assessUrgency(r);
    expect(u.reasons.map((x) => x.id)).toEqual(
      expect.arrayContaining(['trapped', 'rising_people']),
    );
    expect(u.reasons.find((x) => x.id === 'rising_people')?.source).toBe('observed');
    expect(u.reasons.every((x) => x.text.en.length > 0 && x.text.hi.length > 0)).toBe(true);
  });

  test('a low level does not show alongside danger reasons', () => {
    const u = assessUrgency(make({ hazards: ['flood'], flags: { people_trapped: 'yes' } }));
    expect(u.reasons.map((x) => x.id)).not.toContain('reported_only');
  });

  test('provisional when a critical flag for the hazard is unknown', () => {
    expect(
      assessUrgency(make({ hazards: ['flood'], flags: { water_rising: 'yes' } })).provisional,
    ).toBe(true);
  });

  test('not provisional when every critical flag is answered', () => {
    expect(assessUrgency(make({ hazards: ['flood'], flags: allNo() })).provisional).toBe(false);
  });

  test('an unknown flag never lowers the level', () => {
    const known = make({ hazards: ['flood'], flags: { ...allNo(), people_trapped: 'yes' } });
    const withUnknown = make({
      hazards: ['flood'],
      flags: { ...allNo(), people_trapped: 'yes', water_rising: 'unknown' },
    });
    expect(assessUrgency(withUnknown).level).toBe(assessUrgency(known).level);
  });

  test('forwarded-only when every danger reason comes from a forwarded message; level unchanged', () => {
    const u = assessUrgency(
      make({ hazards: ['flood'], flags: { people_trapped: ['yes', 'forwarded'] } }),
    );
    expect(u.level).toBe('critical');
    expect(u.forwardedOnly).toBe(true);
  });

  test('forwarded-only also when a lower level rests only on forwarded claims (rumours)', () => {
    const u = assessUrgency(
      make({
        hazards: ['flood'],
        forwarded_claims: ['The embankment has broken'],
        flags: { water_rising: ['yes', 'forwarded'] },
      }),
    );
    expect(u.level).toBe('moderate');
    expect(u.forwardedOnly).toBe(true);
  });

  test('not forwarded-only when any danger reason is first-hand', () => {
    const u = assessUrgency(
      make({
        hazards: ['flood'],
        flags: { people_trapped: ['yes', 'forwarded'], fire_or_smoke: 'yes' },
      }),
    );
    expect(u.forwardedOnly).toBe(false);
  });
});

describe('peoplePresent', () => {
  test('true when a count, a vulnerable group or a trapped person is mentioned', () => {
    expect(peoplePresent(make({ people: three }))).toBe(true);
    expect(peoplePresent(make({ people: kids }))).toBe(true);
    expect(peoplePresent(make({ flags: { people_trapped: 'yes' } }))).toBe(true);
    expect(peoplePresent(make())).toBe(false);
  });
});
