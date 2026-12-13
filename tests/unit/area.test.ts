import { describe, expect, it } from 'vitest';
import {
  assessArea,
  assignRoutes,
  dangerZones,
  distanceM,
  statusOf,
  type MapReport,
} from '../../src/core/area.js';
import { SIM_HOME, SIM_PEOPLE, SIM_SPOTS, SIM_STEPS } from '../../src/ui/sim/flood.js';

const T = Date.parse('2026-09-05T18:00:00+05:30');
const rep = (id: string, lat: number, lng: number, p: Partial<MapReport> = {}): MapReport => ({
  id,
  lat,
  lng,
  kind: 'flood',
  severity: 2,
  at: T,
  origin: 'resident',
  text: { en: id, hi: id },
  ...p,
});

describe('verification', () => {
  it('one report alone is not confirmed', () => {
    const a = rep('a', 25.6, 85.1);
    expect(statusOf(a, [a])).toBe('unconfirmed');
  });
  it('three similar reports within 500 m and 2 h are verified', () => {
    const all = [
      rep('a', 25.6, 85.1),
      rep('b', 25.6015, 85.1),
      rep('c', 25.6, 85.1025, { kind: 'waterlogging' }),
    ];
    expect(all.every((r) => statusOf(r, all) === 'verified')).toBe(true);
  });
  it('reports too far apart, too old or of another kind do not count', () => {
    const a = rep('a', 25.6, 85.1);
    const far = rep('far', 25.62, 85.1);
    const old = rep('old', 25.6005, 85.1, { at: T - 3 * 3600_000 });
    const road = rep('road', 25.6005, 85.1005, { kind: 'road_blocked' });
    expect(statusOf(a, [a, far, old, road])).toBe('unconfirmed');
  });
  it('official notices are verified and confirm nearby reports of the same kind', () => {
    const notice = rep('n', 25.6, 85.1, { origin: 'official', zoneM: 700 });
    const a = rep('a', 25.604, 85.1);
    expect(statusOf(notice, [notice])).toBe('verified');
    expect(statusOf(a, [a, notice])).toBe('verified');
  });
  it('news alone never verifies a report', () => {
    const a = rep('a', 25.6, 85.1);
    const n1 = rep('n1', 25.6001, 85.1, { origin: 'news' });
    const n2 = rep('n2', 25.6002, 85.1, { origin: 'news' });
    expect(statusOf(a, [a, n1, n2])).toBe('unconfirmed');
    expect(statusOf(n1, [a, n1, n2])).toBe('unconfirmed');
  });
});

describe('danger zones', () => {
  it('forms no zone from unconfirmed reports', () => {
    expect(dangerZones([rep('a', 25.6, 85.1)])).toEqual([]);
  });
  it('covers every verified report it groups', () => {
    const all = [
      rep('a', 25.6, 85.1),
      rep('b', 25.6015, 85.1),
      rep('c', 25.6, 85.1025, { severity: 3 }),
    ];
    const [z] = dangerZones(all);
    expect(z).toBeDefined();
    expect(z!.severity).toBe(3);
    for (const r of all) expect(distanceM(z!, r)).toBeLessThan(z!.radiusM);
  });
});

describe('area report', () => {
  const all = [rep('a', 25.6, 85.1), rep('b', 25.6015, 85.1), rep('c', 25.6, 85.1025)];
  it('inside a zone is danger and asks the person to report', () => {
    const r = assessArea({ lat: 25.6005, lng: 85.1005 }, all, []);
    expect(r.level).toBe('danger');
    expect(r.askToReport).toBe(true);
  });
  it('near a zone is watch, far away is clear', () => {
    expect(assessArea({ lat: 25.61, lng: 85.1 }, all, []).level).toBe('watch');
    expect(assessArea({ lat: 25.7, lng: 85.1 }, all, []).level).toBe('clear');
  });
  it('never suggests a safe spot inside a zone', () => {
    const spots = [
      { ...SIM_SPOTS[0]!, id: 'inside', lat: 25.6, lng: 85.1 },
      { ...SIM_SPOTS[0]!, id: 'outside', lat: 25.58, lng: 85.1 },
    ];
    expect(assessArea({ lat: 25.6, lng: 85.1 }, all, spots).spot?.spot.id).toBe('outside');
  });
});

describe('safe routes', () => {
  const allSim = SIM_STEPS.flatMap((s) =>
    s.actions.flatMap((a) => (a.type === 'reports' ? a.reports : [])),
  );
  const zones = dangerZones(allSim);
  const people = [{ id: 'you', ...SIM_HOME }, ...SIM_PEOPLE];
  const routes = assignRoutes(people, SIM_SPOTS, zones);

  it('plans a route for everyone, ending at a safe spot', () => {
    expect(routes).toHaveLength(people.length);
    for (const r of routes) {
      const end = r.path[r.path.length - 1]!;
      expect(SIM_SPOTS.some((s) => s.lat === end[0] && s.lng === end[1])).toBe(true);
    }
  });
  it('spreads people across more than one safe spot', () => {
    expect(new Set(routes.map((r) => r.spotId)).size).toBeGreaterThan(1);
  });
  it('leaves the zone quickly and never ends inside one', () => {
    for (const r of routes) {
      const end = r.path[r.path.length - 1]!;
      for (const z of zones) {
        expect(distanceM({ lat: end[0], lng: end[1] }, z)).toBeGreaterThan(z.radiusM);
      }
    }
  });
});

describe('simulation script', () => {
  it('takes the home from watch to danger as the water rises', () => {
    const upTo = (i: number) =>
      SIM_STEPS.slice(0, i + 1).flatMap((s) =>
        s.actions.flatMap((a) => (a.type === 'reports' ? a.reports : [])),
      );
    const watchStep = SIM_STEPS.findIndex((s) => s.actions.some((a) => a.type === 'areaReport'));
    expect(assessArea(SIM_HOME, upTo(watchStep), SIM_SPOTS).level).toBe('watch');
    const askStep = SIM_STEPS.findIndex((s) => s.actions.some((a) => a.type === 'askReport'));
    expect(assessArea(SIM_HOME, upTo(askStep), SIM_SPOTS).level).toBe('danger');
  });
  it('labels every official or news item as a sample', () => {
    const items = SIM_STEPS.flatMap((s) =>
      s.actions.flatMap((a) => (a.type === 'reports' ? a.reports : [])),
    ).filter((r) => r.origin !== 'resident');
    expect(items.length).toBeGreaterThan(0);
    for (const r of items) expect(r.sourceName).toMatch(/sample/i);
  });
});
