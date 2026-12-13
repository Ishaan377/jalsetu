import { describe, expect, it } from 'vitest';
import {
  feedStatusKey,
  rainFact,
  rainFigure,
  reportHeadingKey,
} from '../../src/core/areaStatus.js';

describe('reportHeadingKey', () => {
  it('says there is no data when the live feed cannot speak for this point', () => {
    expect(reportHeadingKey({ unavailable: true, caution: true, level: 'danger' })).toBe('noData');
  });
  it('flags an official alert even when nearby reports look clear', () => {
    expect(reportHeadingKey({ unavailable: false, caution: true, level: 'clear' })).toBe(
      'levelOfficial',
    );
  });
  it('maps each level to its own heading', () => {
    const base = { unavailable: false, caution: false } as const;
    expect(reportHeadingKey({ ...base, level: 'danger' })).toBe('levelDanger');
    expect(reportHeadingKey({ ...base, level: 'watch' })).toBe('levelWatch');
    expect(reportHeadingKey({ ...base, level: 'clear' })).toBe('levelClear');
  });
});

describe('feedStatusKey', () => {
  it('names the loading, off and error states', () => {
    expect(feedStatusKey('loading')).toBe('liveLoading');
    expect(feedStatusKey('off')).toBe('liveOff');
    expect(feedStatusKey('error')).toBe('liveError');
  });
});

describe('rain', () => {
  it('shows an ellipsis while the forecast loads and a dash when it failed', () => {
    expect(rainFigure(undefined)).toBe('…');
    expect(rainFigure(null)).toBe('–');
    expect(rainFigure(12)).toBe('12');
  });
  it('writes the forecast fact in both languages', () => {
    expect(rainFact(undefined, 'en')).toBe('…');
    expect(rainFact(null, 'en')).not.toBe('…');
    expect(rainFact(4, 'en')).toContain('4');
    expect(rainFact(4, 'hi')).toContain('4');
  });
});
