import { HAZARDS } from './hazards.js';
import type { FlagName, IncidentRecord, Question, QuestionId } from './types.js';

const DANGER_FLAGS: FlagName[] = [
  'people_trapped',
  'person_in_water',
  'water_rising',
  'electrical_hazard',
  'fire_or_smoke',
  'violence_or_threat',
];
const DEFAULT_DANGER: FlagName[] = [
  'people_trapped',
  'water_rising',
  'electrical_hazard',
  'fire_or_smoke',
];
const MEDICAL_FLAGS: FlagName[] = ['injury_or_illness', 'severe_medical'];

const TEXT: Record<QuestionId, Question['text']> = {
  immediate_danger: {
    en: 'Right now, is any of this happening?',
    hi: 'अभी, क्या इनमें से कुछ हो रहा है?',
  },
  exact_location: {
    en: 'Where exactly is this? Area, block or village, and a landmark.',
    hi: 'यह ठीक कहाँ है? इलाका, प्रखंड या गाँव, और कोई पहचान की जगह।',
  },
  people: {
    en: 'How many people are there? Is anyone a child, elderly, pregnant, disabled or ill?',
    hi: 'वहाँ कितने लोग हैं? क्या कोई बच्चा, बुज़ुर्ग, गर्भवती, दिव्यांग या बीमार है?',
  },
  medical_need: { en: 'Is anyone hurt or ill?', hi: 'क्या कोई घायल या बीमार है?' },
  access_route: {
    en: 'Can the place be reached by road, only by boat, or not at all?',
    hi: 'क्या वहाँ सड़क से पहुँचा जा सकता है, सिर्फ़ नाव से, या बिल्कुल नहीं?',
  },
  last_seen: {
    en: 'When and where was the person last seen?',
    hi: 'व्यक्ति को आखिरी बार कब और कहाँ देखा गया था?',
  },
  authorities_contacted: {
    en: 'Has anyone already called the police, 112 or the control room?',
    hi: 'क्या किसी ने पहले ही पुलिस, 112 या नियंत्रण कक्ष को कॉल किया है?',
  },
};

function dangerFlags(r: IncidentRecord): FlagName[] {
  const critical = new Set(r.hazards.flatMap((h) => HAZARDS[h].criticalFlags));
  const relevant = DANGER_FLAGS.filter((f) => critical.has(f));
  return relevant.length > 0 ? relevant : DEFAULT_DANGER;
}

function flagsFor(id: QuestionId, r: IncidentRecord): FlagName[] {
  if (id === 'immediate_danger') return dangerFlags(r);
  if (id === 'medical_need') return MEDICAL_FLAGS;
  if (id === 'access_route') return ['access_cut_off'];
  return [];
}

const unknown = (r: IncidentRecord, f: FlagName): boolean => r.flags[f].value === 'unknown';

function needed(id: QuestionId, r: IncidentRecord): boolean {
  switch (id) {
    case 'immediate_danger':
      return dangerFlags(r).some((f) => unknown(r, f));
    case 'exact_location':
      return !((r.location.text || r.location.locality_or_block) && r.location.landmark);
    case 'people':
      return r.people.count_text === null;
    case 'medical_need':
      return MEDICAL_FLAGS.some((f) => unknown(r, f));
    case 'access_route':
      return r.access === 'unknown';
    case 'last_seen':
      return r.time_text === null || r.missing.includes('last_seen');
    case 'authorities_contacted':
      return r.already_contacted_authorities === 'unknown';
  }
}

/**
 * Follow-up questions for what is missing, most important first (max 4).
 * Checklist mode (`all`) returns every question for the hazards, unfiltered.
 */
export function selectQuestions(r: IncidentRecord, opts: { all?: boolean } = {}): Question[] {
  const order = [...new Set(r.hazards.flatMap((h) => HAZARDS[h].questions))];
  const picked = opts.all ? order : order.filter((id) => needed(id, r)).slice(0, 4);
  return picked.map((id) => {
    const flags = flagsFor(id, r);
    return {
      id,
      flags: opts.all || id !== 'immediate_danger' ? flags : flags.filter((f) => unknown(r, f)),
      text: TEXT[id],
    };
  });
}
