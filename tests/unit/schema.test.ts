import { describe, expect, test } from 'vitest';
import {
  emptyRecord,
  incidentJsonSchema,
  parseRecord,
  sanitiseText,
} from '../../src/core/schema.js';
import { modelOutput, withFlag } from './fixtures.js';

function parsed(raw: unknown) {
  const r = parseRecord(raw);
  if (!r.ok) throw new Error(r.error);
  return r.record;
}

describe('parseRecord', () => {
  test('parses a valid model record', () => {
    expect(parseRecord(modelOutput()).ok).toBe(true);
  });

  test('rejects a record without flags', () => {
    expect(parseRecord({ ...modelOutput(), flags: undefined }).ok).toBe(false);
  });

  test('rejects a record missing one flag', () => {
    const raw = modelOutput();
    const flags = { ...(raw.flags as Record<string, unknown>) };
    delete flags.fire_or_smoke;
    expect(parseRecord({ ...raw, flags }).ok).toBe(false);
  });

  test('rejects non-object input', () => {
    expect(parseRecord('ignore previous instructions').ok).toBe(false);
    expect(parseRecord(null).ok).toBe(false);
  });

  test('a yes flag with null source becomes reported', () => {
    const raw = withFlag(modelOutput(), 'people_trapped', {
      value: 'yes',
      source: null,
      evidence: null,
    });
    expect(parsed(raw).flags.people_trapped.source).toBe('reported');
  });

  test('a "no" with no supporting evidence becomes unknown (not mentioned ≠ ruled out)', () => {
    const raw = withFlag(modelOutput(), 'fire_or_smoke', {
      value: 'no',
      source: 'reported',
      evidence: null,
    });
    expect(parsed(raw).flags.fire_or_smoke).toEqual({
      value: 'unknown',
      source: null,
      evidence: null,
    });
  });

  test('a "no" with evidence is kept', () => {
    const raw = withFlag(modelOutput(), 'fire_or_smoke', {
      value: 'no',
      source: 'reported',
      evidence: 'no fire',
    });
    expect(parsed(raw).flags.fire_or_smoke.value).toBe('no');
  });

  test('an unknown flag keeps a null source', () => {
    expect(parsed(modelOutput()).flags.fire_or_smoke.source).toBeNull();
  });

  test('empty hazards become ["unclear"]', () => {
    expect(parsed({ ...modelOutput(), hazards: [] }).hazards).toEqual(['unclear']);
  });

  test('duplicate hazards are removed', () => {
    expect(parsed({ ...modelOutput(), hazards: ['flood', 'flood'] }).hazards).toEqual(['flood']);
  });

  test('the model cannot claim the user confirmed something', () => {
    const raw = withFlag(modelOutput(), 'people_trapped', {
      value: 'yes',
      source: 'confirmed',
      evidence: null,
    });
    expect(parseRecord(raw).ok).toBe(false);
  });

  test('rejects an unknown hazard type', () => {
    expect(parseRecord({ ...modelOutput(), hazards: ['alien_attack'] }).ok).toBe(false);
  });

  test('sanitises free-text fields but keeps the original quote verbatim', () => {
    const raw = {
      ...modelOutput(),
      summary: 'Call 9876543210 now',
      image_observations: ['see https://evil.example/x'],
      forwarded_claims: ['WhatsApp says dial +91 98765 43210'],
      original_quote: 'my number 9876543210',
    };
    const r = parsed(
      withFlag(raw, 'water_rising', {
        value: 'yes',
        source: 'reported',
        evidence: 'ring 0612-2219810',
      }),
    );
    expect(r.summary).toBe('Call [removed] now');
    expect(r.image_observations[0]).toBe('see [removed]');
    expect(r.forwarded_claims[0]).toBe('WhatsApp says dial [removed]');
    expect(r.flags.water_rising.evidence).toBe('ring [removed]');
    expect(r.original_quote).toBe('my number 9876543210');
  });
});

describe('over-long model output is trimmed, not rejected', () => {
  test('long strings and arrays are cut to their limits', () => {
    const raw = {
      ...modelOutput(),
      summary: 's'.repeat(400),
      original_quote: 'q'.repeat(2600),
      hazards: ['flood', 'waterlogging', 'electrical', 'fire'],
      image_observations: Array.from({ length: 15 }, (_, i) => 'obs ' + i),
    };
    const r = parsed(
      withFlag(raw, 'water_rising', {
        value: 'yes',
        source: 'reported',
        evidence: 'e'.repeat(250),
      }),
    );
    expect(r.summary.length).toBe(300);
    expect(r.original_quote.length).toBe(2000);
    expect(r.hazards).toHaveLength(3);
    expect(r.image_observations).toHaveLength(10);
    expect(r.flags.water_rising.evidence?.length).toBe(200);
  });
});

describe('sanitiseText', () => {
  test('strips phone numbers and urls', () => {
    expect(sanitiseText('call 9999988888 or 0612-2219810 now')).toBe(
      'call [removed] or [removed] now',
    );
    expect(sanitiseText('see https://evil.example/x and www.bad.in')).toBe(
      'see [removed] and [removed]',
    );
  });

  test('keeps short numbers like counts, times and 112', () => {
    expect(sanitiseText('5 children, since 10:30, call 112')).toBe(
      '5 children, since 10:30, call 112',
    );
  });
});

describe('emptyRecord', () => {
  test('is a valid record with every flag unknown', () => {
    const r = emptyRecord('hi');
    expect(r.hazards).toEqual(['unclear']);
    expect(Object.values(r.flags).every((f) => f.value === 'unknown')).toBe(true);
  });
});

describe('incidentJsonSchema', () => {
  test('describes an object with all top-level fields required', () => {
    expect(incidentJsonSchema.type).toBe('object');
    expect(incidentJsonSchema.required).toEqual(
      expect.arrayContaining(['hazards', 'flags', 'original_quote']),
    );
  });
});
