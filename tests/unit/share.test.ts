import { describe, expect, test } from 'vitest';
import { smsUrl, telHref, whatsappUrl } from '../../src/ui/share.js';

describe('share links', () => {
  test('WhatsApp link encodes the full text', () => {
    expect(whatsappUrl('Help: पानी बढ़ रहा है & more')).toBe(
      'https://wa.me/?text=' + encodeURIComponent('Help: पानी बढ़ रहा है & more'),
    );
  });

  test('SMS link uses ?body on Android and &body on iOS', () => {
    expect(smsUrl('hi there', 'Mozilla/5.0 (Linux; Android 14)')).toBe('sms:?body=hi%20there');
    expect(smsUrl('hi there', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe(
      'sms:&body=hi%20there',
    );
  });

  test('tel links keep only digits and a leading plus', () => {
    expect(telHref('0612-2219810')).toBe('tel:06122219810');
    expect(telHref('112')).toBe('tel:112');
  });
});
