import { describe, expect, test } from 'vitest';
import { buildCallScript } from '../../src/core/callScript.js';
import { assessUrgency } from '../../src/core/urgency.js';
import { make } from './helpers.js';

const full = make({
  hazards: ['flood'],
  location: {
    text: 'Kankarbagh',
    locality_or_block: null,
    landmark: 'near the post office',
    in_patna_district: 'yes',
    source: 'reported',
  },
  people: { count_text: '6', vulnerable: ['children'], source: 'reported' },
  access: 'boat_only',
  already_contacted_authorities: 'no',
  flags: { people_trapped: 'yes' },
});

describe('buildCallScript', () => {
  test('English script names hazard, place, people, danger, access and leaves a blank for the number', () => {
    const s = buildCallScript(full, assessUrgency(full), 'en');
    expect(s).toContain('flood');
    expect(s).toContain('Kankarbagh');
    expect(s).toContain('near the post office');
    expect(s).toContain('Patna district');
    expect(s).toContain('6');
    expect(s).toContain('children');
    expect(s).toContain('People are trapped');
    expect(s).toContain('boat');
    expect(s).toContain('____');
  });

  test('Hindi script mentions Patna in Hindi', () => {
    expect(buildCallScript(full, assessUrgency(full), 'hi')).toContain('पटना');
  });

  test('omits what is unknown instead of guessing', () => {
    const r = make({ hazards: ['unclear'] });
    const s = buildCallScript(r, assessUrgency(r), 'en');
    expect(s).not.toMatch(/undefined|null|unknown/i);
    expect(s).not.toContain('people,');
  });
});
