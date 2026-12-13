import { describe, expect, test } from 'vitest';
import { selectQuestions } from '../../src/core/questions.js';
import { allNo, make } from './helpers.js';

const ids = (qs: { id: string }[]) => qs.map((q) => q.id);

describe('selectQuestions', () => {
  test('asks at most 4, most important first', () => {
    const qs = selectQuestions(make({ hazards: ['flood'] }));
    expect(qs).toHaveLength(4);
    expect(ids(qs)).toEqual(['immediate_danger', 'exact_location', 'access_route', 'people']);
  });

  test('skips location when place and landmark are known', () => {
    const r = make({
      hazards: ['flood'],
      location: {
        text: 'Kankarbagh',
        locality_or_block: 'Kankarbagh',
        landmark: 'near the post office',
        in_patna_district: 'yes',
        source: 'reported',
      },
    });
    expect(ids(selectQuestions(r))).not.toContain('exact_location');
  });

  test('skips immediate danger when every danger flag is answered', () => {
    expect(ids(selectQuestions(make({ hazards: ['flood'], flags: allNo() })))).not.toContain(
      'immediate_danger',
    );
  });

  test('immediate danger lists only the unknown danger flags for the hazard', () => {
    const q = selectQuestions(make({ hazards: ['flood'], flags: { people_trapped: 'yes' } }))[0];
    expect(q?.id).toBe('immediate_danger');
    expect(q?.flags).not.toContain('people_trapped');
    expect(q?.flags).toContain('water_rising');
  });

  test('missing person asks when last seen; flood asks about road or boat access', () => {
    expect(
      ids(selectQuestions(make({ hazards: ['missing_person'], flags: { person_missing: 'yes' } }))),
    ).toContain('last_seen');
    expect(ids(selectQuestions(make({ hazards: ['flood'] })))).toContain('access_route');
  });

  test('checklist mode returns every question for the hazard with no cap and no filtering', () => {
    const qs = selectQuestions(make({ hazards: ['flood'], flags: allNo() }), { all: true });
    expect(ids(qs)).toEqual([
      'immediate_danger',
      'exact_location',
      'access_route',
      'people',
      'medical_need',
      'authorities_contacted',
    ]);
    expect(qs[0]?.flags).toEqual(expect.arrayContaining(['people_trapped', 'water_rising']));
  });

  test('every question has English and Hindi text', () => {
    for (const q of selectQuestions(make({ hazards: ['flood'] }), { all: true })) {
      expect(q.text.en.length).toBeGreaterThan(0);
      expect(q.text.hi.length).toBeGreaterThan(0);
    }
  });
});
