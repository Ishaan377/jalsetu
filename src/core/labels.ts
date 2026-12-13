import type { Access, Bi, Level, Source, Vulnerable } from './types';

export const LEVEL_LABEL: Record<Level, Bi> = {
  critical: { en: 'CRITICAL', hi: 'अति गंभीर' },
  high: { en: 'HIGH', hi: 'गंभीर' },
  moderate: { en: 'MODERATE', hi: 'मध्यम' },
  low: { en: 'LOW', hi: 'कम' },
  needs_info: { en: 'NEEDS MORE INFO', hi: 'और जानकारी चाहिए' },
};

export const SOURCE_LABEL: Record<Source, Bi> = {
  reported: { en: 'reported by the sender', hi: 'भेजने वाले ने बताया' },
  forwarded: { en: 'forwarded message, not confirmed', hi: 'फॉरवर्ड किया गया संदेश, पुष्टि नहीं' },
  observed: { en: 'the photo or audio appears to show', hi: 'फोटो या ऑडियो में ऐसा लगता है' },
  confirmed: { en: 'confirmed by the sender', hi: 'भेजने वाले ने पुष्टि की' },
};

export const VULNERABLE_LABEL: Record<Vulnerable, Bi> = {
  children: { en: 'children', hi: 'बच्चे' },
  elderly: { en: 'elderly people', hi: 'बुज़ुर्ग' },
  pregnant: { en: 'a pregnant woman', hi: 'गर्भवती महिला' },
  disabled: { en: 'a person with disability', hi: 'दिव्यांग व्यक्ति' },
  ill: { en: 'someone ill', hi: 'बीमार व्यक्ति' },
};

export const ACCESS_LABEL: Record<Access, Bi> = {
  road: { en: 'by road', hi: 'सड़क से' },
  boat_only: { en: 'only by boat', hi: 'सिर्फ़ नाव से' },
  blocked: { en: 'not at all right now', hi: 'अभी बिल्कुल नहीं' },
  unknown: { en: 'unknown', hi: 'पता नहीं' },
};

export const DISCLAIMER: Bi = {
  en: 'Rule-based estimate from your report — not an official emergency assessment. If life is at risk, call 112 now.',
  hi: 'आपकी रिपोर्ट से नियमों पर आधारित अनुमान — यह आधिकारिक आपातकालीन आकलन नहीं है। अगर जान खतरे में है, तो अभी 112 पर कॉल करें।',
};

/** Join with commas and a final "and"/"और". */
export function listJoin(items: string[], lang: 'en' | 'hi'): string {
  if (items.length <= 1) return items.join('');
  const and = lang === 'hi' ? ' और ' : ' and ';
  return items.slice(0, -1).join(', ') + and + items[items.length - 1];
}
