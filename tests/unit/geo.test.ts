import { describe, expect, test } from 'vitest';
import { districtFromFix, isInPatna, mapsPointUrl, mapsSearchUrl } from '../../src/core/geo.js';

describe('isInPatna', () => {
  test('points inside Patna district', () => {
    expect(isInPatna(25.6197, 85.146)).toBe(true); // Gandhi Maidan
    expect(isInPatna(25.63, 85.05)).toBe(true); // Danapur
    expect(isInPatna(25.4833, 85.7167)).toBe(true); // Barh
  });

  test('points outside', () => {
    expect(isInPatna(25.69, 85.2)).toBe(false); // Hajipur, across the Ganga
    expect(isInPatna(24.79, 85.0)).toBe(false); // Gaya
    expect(isInPatna(28.61, 77.21)).toBe(false); // Delhi
  });
});

describe('districtFromFix', () => {
  test('null or imprecise fixes give unknown', () => {
    expect(districtFromFix(null)).toBe('unknown');
    expect(districtFromFix({ lat: 25.6197, lng: 85.146, accuracyM: 1500 })).toBe('unknown');
  });

  test('precise fixes give yes or no', () => {
    expect(districtFromFix({ lat: 25.6197, lng: 85.146, accuracyM: 30 })).toBe('yes');
    expect(districtFromFix({ lat: 28.61, lng: 77.21, accuracyM: 30 })).toBe('no');
    expect(districtFromFix({ lat: 24.79, lng: 85.0, accuracyM: 30 })).toBe('no'); // Gaya
  });

  test('points just outside the simplified line are unknown, never outside (e.g. Mokama town)', () => {
    expect(districtFromFix({ lat: 25.3953, lng: 85.9228, accuracyM: 20 })).toBe('unknown');
  });
});

describe('Google Maps links', () => {
  test('point link uses Maps URLs search with 6 decimals', () => {
    expect(mapsPointUrl(25.61971234, 85.1460987)).toBe(
      'https://www.google.com/maps/search/?api=1&query=25.619712%2C85.146099',
    );
  });

  test('search link adds Patna, Bihar and encodes Hindi', () => {
    const url = mapsSearchUrl('कंकड़बाग');
    expect(url.startsWith('https://www.google.com/maps/search/?api=1&query=')).toBe(true);
    expect(decodeURIComponent(url.split('query=')[1] ?? '')).toBe('कंकड़बाग, Patna, Bihar');
  });

  test('search link stays within 2048 characters for very long text', () => {
    expect(mapsSearchUrl('पटना '.repeat(400)).length).toBeLessThanOrEqual(2048);
  });
});

describe('mapsSearchUrl with emoji', () => {
  test('never splits a surrogate pair when trimming long text', () => {
    expect(() => mapsSearchUrl('🌊'.repeat(700))).not.toThrow();
    expect(mapsSearchUrl('🌊'.repeat(700)).length).toBeLessThanOrEqual(2048);
  });
});
