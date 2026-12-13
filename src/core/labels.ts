import type { Access, Bi, FlagName, Level, MissingKey, Source, Vulnerable } from './types.js';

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

export const FLAG_LABEL: Record<FlagName, Bi> = {
  people_trapped: { en: 'People trapped', hi: 'लोग फंसे हैं' },
  person_in_water: { en: 'Someone in the water or swept away', hi: 'कोई पानी में है या बह गया' },
  person_missing: { en: 'Person missing', hi: 'व्यक्ति लापता' },
  severe_medical: {
    en: 'Unconscious, not breathing, heavy bleeding or in labour',
    hi: 'बेहोश, सांस नहीं, ज़्यादा खून बह रहा या प्रसव पीड़ा',
  },
  injury_or_illness: { en: 'Someone injured or ill', hi: 'कोई घायल या बीमार' },
  fire_or_smoke: { en: 'Fire or smoke', hi: 'आग या धुआं' },
  electrical_hazard: {
    en: 'Live wire or electric pole in danger',
    hi: 'करंट वाला तार या बिजली का खंभा',
  },
  water_rising: { en: 'Water rising', hi: 'पानी बढ़ रहा है' },
  access_cut_off: { en: 'Place cut off', hi: 'रास्ता कट गया है' },
  vehicle_crash: { en: 'Vehicle crash', hi: 'वाहन दुर्घटना' },
  violence_or_threat: { en: 'Violence or threat', hi: 'हिंसा या धमकी' },
  shelter_food_water_need: { en: 'Need food, water or shelter', hi: 'भोजन, पानी या आश्रय की ज़रूरत' },
  building_damage: { en: 'Building damaged', hi: 'इमारत क्षतिग्रस्त' },
};

export const MISSING_LABEL: Record<MissingKey, Bi> = {
  exact_location: { en: 'Exact location', hi: 'सटीक जगह' },
  people_count: { en: 'How many people', hi: 'कितने लोग' },
  immediate_danger: { en: 'Whether anyone is in immediate danger', hi: 'क्या कोई तुरंत खतरे में है' },
  authorities_contacted: { en: 'Whether help was already called', hi: 'क्या पहले ही मदद बुलाई गई' },
  access_route: { en: 'How the place can be reached', hi: 'वहाँ कैसे पहुँचा जा सकता है' },
  medical_need: { en: 'Whether anyone needs medical help', hi: 'क्या किसी को इलाज की ज़रूरत है' },
  last_seen: { en: 'When and where last seen', hi: 'आखिरी बार कब और कहाँ देखा' },
};
