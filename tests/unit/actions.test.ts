import { describe, expect, test } from 'vitest';
import { selectSteps } from '../../src/core/actions.js';
import { HAZARD_TYPES } from '../../src/core/types.js';
import { allNo, make } from './helpers.js';

const ids = (r: Parameters<typeof selectSteps>[0], mode: 'on_site' | 'remote' = 'on_site') =>
  selectSteps(r, mode).map((s) => s.id);

describe('selectSteps', () => {
  test('basics come first for every hazard and both modes', () => {
    for (const h of HAZARD_TYPES) {
      for (const mode of ['on_site', 'remote'] as const) {
        expect(ids(make({ hazards: [h] }), mode).slice(0, 2)).toEqual(['call_112', 'stay_calm']);
      }
    }
  });

  test('flood gets the official flood steps', () => {
    expect(ids(make({ hazards: ['flood'] }))).toEqual(
      expect.arrayContaining(['higher_ground', 'no_walk_drive', 'away_from_poles']),
    );
  });

  test('wire-report step shows when a live wire is reported or unknown in a flood, not when ruled out', () => {
    expect(ids(make({ hazards: ['flood'], flags: { electrical_hazard: 'yes' } }))).toContain(
      'report_wires',
    );
    expect(ids(make({ hazards: ['flood'] }))).toContain('report_wires');
    expect(ids(make({ hazards: ['flood'], flags: { electrical_hazard: 'no' } }))).not.toContain(
      'report_wires',
    );
  });

  test('a reported live wire shows the wire step even for a road accident', () => {
    expect(
      ids(make({ hazards: ['road_accident'], flags: { electrical_hazard: 'yes' } })),
    ).toContain('report_wires');
    expect(ids(make({ hazards: ['road_accident'] }))).not.toContain('report_wires');
  });

  test('remote mode adds the relay step and drops on-site-only steps', () => {
    const remote = ids(make({ hazards: ['flood'] }), 'remote');
    expect(remote[2]).toBe('relay_to_patna');
    expect(remote).not.toContain('power_off');
    expect(ids(make({ hazards: ['flood'] }), 'on_site')).not.toContain('relay_to_patna');
  });

  test('no duplicates for multiple hazards', () => {
    const s = ids(make({ hazards: ['flood', 'waterlogging'] }));
    expect(new Set(s).size).toBe(s.length);
  });

  test('fully answered flood with no danger still keeps basics and general flood steps', () => {
    const s = ids(make({ hazards: ['flood'], flags: allNo() }));
    expect(s).toContain('call_112');
    expect(s).not.toContain('tell_disaster_control');
  });
});
