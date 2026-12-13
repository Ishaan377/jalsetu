import { describe, expect, test } from 'vitest';
import { STRINGS, t } from '../../src/core/i18n.js';

describe('i18n', () => {
  test('English and Hindi have exactly the same keys, none empty', () => {
    expect(Object.keys(STRINGS.hi).sort()).toEqual(Object.keys(STRINGS.en).sort());
    for (const lang of ['en', 'hi'] as const) {
      for (const [k, v] of Object.entries(STRINGS[lang])) {
        expect(v.trim().length, `${lang}.${k}`).toBeGreaterThan(0);
      }
    }
  });

  test('placeholders match between languages', () => {
    const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const k of Object.keys(STRINGS.en) as (keyof typeof STRINGS.en)[]) {
      expect(vars(STRINGS.hi[k]), k).toEqual(vars(STRINGS.en[k]));
    }
  });

  test('t interpolates variables', () => {
    expect(t('charCount', 'en', { n: '12' })).toBe('12 / 2000');
  });

  test('the not-official disclaimer exists in both languages', () => {
    expect(t('notOfficial', 'en')).toContain('112');
    expect(t('notOfficial', 'hi')).toContain('112');
  });
});
