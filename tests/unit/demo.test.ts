import { describe, expect, test } from 'vitest';
import { parseRecord } from '../../src/core/schema.js';
import { assessUrgency } from '../../src/core/urgency.js';
import { DEMOS } from '../../src/ui/demo.js';

describe('recorded demos', () => {
  test('every demo record passes the same validation as live output', () => {
    for (const d of DEMOS) expect(parseRecord(d.record).ok, d.id).toBe(true);
  });

  test('the challenge example (children stuck near school) is Critical', () => {
    expect(assessUrgency(DEMOS.find((d) => d.id === 'school-flood')!.record).level).toBe(
      'critical',
    );
  });

  test('the relayed Diara call is remote and Critical (labour, boat only)', () => {
    const d = DEMOS.find((x) => x.id === 'diara-relay')!;
    expect(d.record.reporter_relation).toBe('remote');
    expect(assessUrgency(d.record).level).toBe('critical');
  });

  test('the forwarded screenshot keeps its claims as forwarded, not first-hand', () => {
    const d = DEMOS.find((x) => x.id === 'forwarded')!;
    expect(d.record.forwarded_claims.length).toBeGreaterThan(0);
    expect(
      Object.values(d.record.flags).every((f) => f.source !== 'reported' || f.value === 'unknown'),
    ).toBe(true);
  });

  test('every demo has both labels and a recording date', () => {
    for (const d of DEMOS) {
      expect(d.label.en && d.label.hi).toBeTruthy();
      expect(d.recordedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});
