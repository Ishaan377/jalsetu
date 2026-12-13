import { describe, expect, test } from 'vitest';
import { DIRECTORY, STEPS } from '../../src/core/data.js';
import { HAZARDS } from '../../src/core/hazards.js';
import { HAZARD_TYPES } from '../../src/core/types.js';
import type { QuestionId } from '../../src/core/types.js';

const QUESTION_IDS: QuestionId[] = [
  'immediate_danger',
  'exact_location',
  'people',
  'medical_need',
  'access_route',
  'last_seen',
  'authorities_contacted',
];

describe('directory', () => {
  test('every entry has an official https source and our check date', () => {
    for (const e of DIRECTORY) {
      expect(e.source_url).toMatch(/^https:\/\/[^/]*\.(gov|nic)\.in\//);
      expect(e.verified_on).toBe('2026-12-13');
      expect(e.name_en.length).toBeGreaterThan(0);
      expect(e.name_hi.length).toBeGreaterThan(0);
    }
  });

  test('exactly one emergency entry, and it is 112', () => {
    const em = DIRECTORY.filter((e) => e.tags.includes('emergency'));
    expect(em).toHaveLength(1);
    expect(em[0]?.phone).toBe('112');
  });

  test('ids are unique and phones are dialable digits', () => {
    expect(new Set(DIRECTORY.map((e) => e.id)).size).toBe(DIRECTORY.length);
    for (const e of DIRECTORY) expect(e.phone).toMatch(/^[0-9-]+$/);
  });
});

describe('steps', () => {
  test('every step has en, hi and a source', () => {
    for (const s of STEPS) {
      expect(s.en.length).toBeGreaterThan(0);
      expect(s.hi.length).toBeGreaterThan(0);
      expect(s.source_url).toMatch(/^https:\/\/[^/]*\.(gov|nic)\.in\//);
    }
  });

  test('basic steps apply to every hazard in both modes', () => {
    for (const id of ['call_112', 'stay_calm']) {
      const s = STEPS.find((x) => x.id === id);
      expect(s?.hazards).toBe('all');
      expect(s?.mode).toBe('both');
    }
  });

  test('remote relay step exists', () => {
    expect(STEPS.find((s) => s.id === 'relay_to_patna')?.mode).toBe('remote');
  });

  test('no step mentions a phone number other than those in the directory', () => {
    const known = new Set(
      DIRECTORY.flatMap((e) => [e.phone, ...(e.phone_alt ? e.phone_alt.split(/\s*\/\s*/) : [])]),
    );
    for (const s of STEPS) {
      for (const n of s.en.match(/\d{3,}[\d-]*/g) ?? []) expect(known.has(n)).toBe(true);
    }
  });
});

describe('hazard config', () => {
  test('every hazard type has a row', () => {
    for (const h of HAZARD_TYPES) expect(HAZARDS[h]).toBeDefined();
  });

  test('every contact tag matches at least one directory entry', () => {
    for (const h of HAZARD_TYPES) {
      for (const tag of HAZARDS[h].contactTags) {
        expect(
          DIRECTORY.some((e) => e.tags.includes(tag)),
          `${h}:${tag}`,
        ).toBe(true);
      }
    }
  });

  test('questions are valid and start with immediate danger then location', () => {
    for (const h of HAZARD_TYPES) {
      const q = HAZARDS[h].questions;
      for (const id of q) expect(QUESTION_IDS).toContain(id);
      expect(q.slice(0, 2)).toEqual(['immediate_danger', 'exact_location']);
    }
  });

  test('flood links to Flood Hub, road accident does not', () => {
    expect(HAZARDS.flood.floodHub).toBe(true);
    expect(HAZARDS.road_accident.floodHub).toBe(false);
  });
});
