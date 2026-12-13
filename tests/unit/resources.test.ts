import { describe, expect, test } from 'vitest';
import { DIRECTORY } from '../../src/core/data.js';
import { matchResources } from '../../src/core/resources.js';
import { make } from './helpers.js';

const loc = (d: 'yes' | 'no' | 'unknown') => ({
  text: null,
  locality_or_block: null,
  landmark: null,
  in_patna_district: d,
  source: null,
});

describe('matchResources', () => {
  test('112 is always first', () => {
    for (const h of ['flood', 'fire', 'unclear'] as const) {
      expect(matchResources(make({ hazards: [h], location: loc('yes') })).entries[0]?.phone).toBe(
        '112',
      );
    }
  });

  test('fire shows the fire brigade', () => {
    expect(
      matchResources(make({ hazards: ['fire'], location: loc('yes') })).entries.map((e) => e.id),
    ).toContain('fire_control');
  });

  test('flags add services: injury adds health, live wire adds electricity, children add child helpline', () => {
    const r = make({
      hazards: ['flood'],
      location: loc('yes'),
      people: { count_text: null, vulnerable: ['children'], source: 'reported' },
      flags: { injury_or_illness: 'yes', electrical_hazard: 'yes' },
    });
    const got = matchResources(r).entries.map((e) => e.id);
    expect(got).toEqual(
      expect.arrayContaining(['health', 'energy_control', 'child_helpline', 'disaster_control']),
    );
  });

  test('outside Patna district: only national entries and an outside-area note', () => {
    const m = matchResources(make({ hazards: ['flood'], location: loc('no') }));
    expect(m.note).toBe('outside_area');
    expect(m.entries.every((e) => e.scope === 'national')).toBe(true);
  });

  test('unknown district: Patna entries with a confirm-location note', () => {
    const m = matchResources(make({ hazards: ['flood'], location: loc('unknown') }));
    expect(m.note).toBe('confirm_location');
    expect(m.entries.length).toBeGreaterThan(1);
  });

  test('inside district: no note', () => {
    expect(matchResources(make({ hazards: ['flood'], location: loc('yes') })).note).toBe('none');
  });

  test('never returns an entry that is not in the directory, and no duplicates', () => {
    const m = matchResources(
      make({ hazards: ['flood', 'waterlogging', 'electrical'], location: loc('yes') }),
    );
    for (const e of m.entries) expect(DIRECTORY).toContain(e);
    expect(new Set(m.entries.map((e) => e.id)).size).toBe(m.entries.length);
  });
});
