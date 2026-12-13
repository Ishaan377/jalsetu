import { HAZARDS } from './hazards.js';
import { FLAG_NAMES } from './types.js';
import type { Bi, FlagName, IncidentRecord, Level, Reason, UrgencyResult } from './types.js';

const RANK: Record<Level, number> = { needs_info: 0, low: 1, moderate: 2, high: 3, critical: 4 };

interface Rule {
  id: string;
  level: Level;
  flag: FlagName | null;
  when: (r: IncidentRecord) => boolean;
  text: Bi;
}

const yes = (r: IncidentRecord, f: FlagName): boolean => r.flags[f].value === 'yes';
const watery = (r: IncidentRecord): boolean =>
  r.hazards.includes('flood') || r.hazards.includes('waterlogging') || yes(r, 'water_rising');
const realHazard = (r: IncidentRecord): boolean =>
  r.hazards.some((h) => h !== 'unclear' && h !== 'other');

/** Someone is known to be at the scene: a count, a vulnerable group, or a person trapped / in water. */
export function peoplePresent(r: IncidentRecord): boolean {
  return (
    r.people.count_text !== null ||
    r.people.vulnerable.length > 0 ||
    yes(r, 'people_trapped') ||
    yes(r, 'person_in_water')
  );
}

const electricalNearPeopleOrWater = (r: IncidentRecord): boolean =>
  yes(r, 'electrical_hazard') && (watery(r) || peoplePresent(r));

/** Danger rules, evaluated in full: every match becomes a reason. */
const DANGER_RULES: Rule[] = [
  {
    id: 'trapped',
    level: 'critical',
    flag: 'people_trapped',
    when: (r) => yes(r, 'people_trapped'),
    text: { en: 'People are trapped', hi: 'लोग फंसे हुए हैं' },
  },
  {
    id: 'in_water',
    level: 'critical',
    flag: 'person_in_water',
    when: (r) => yes(r, 'person_in_water'),
    text: { en: 'Someone is in the water or swept away', hi: 'कोई पानी में है या बह गया है' },
  },
  {
    id: 'severe_medical',
    level: 'critical',
    flag: 'severe_medical',
    when: (r) => yes(r, 'severe_medical'),
    text: {
      en: 'Signs of a life-threatening medical emergency',
      hi: 'जानलेवा चिकित्सा आपात स्थिति के संकेत',
    },
  },
  {
    id: 'fire',
    level: 'critical',
    flag: 'fire_or_smoke',
    when: (r) => yes(r, 'fire_or_smoke'),
    text: { en: 'Fire or smoke', hi: 'आग या धुआं' },
  },
  {
    id: 'electrical_water',
    level: 'critical',
    flag: 'electrical_hazard',
    when: electricalNearPeopleOrWater,
    text: { en: 'Live electricity near water or people', hi: 'पानी या लोगों के पास बिजली का करंट' },
  },
  {
    id: 'violence',
    level: 'critical',
    flag: 'violence_or_threat',
    when: (r) => yes(r, 'violence_or_threat'),
    text: { en: 'Violence or a threat to people', hi: 'हिंसा या लोगों को खतरा' },
  },
  {
    id: 'missing_vulnerable',
    level: 'critical',
    flag: 'person_missing',
    when: (r) => yes(r, 'person_missing') && r.people.vulnerable.length > 0,
    text: { en: 'A child or vulnerable person is missing', hi: 'कोई बच्चा या कमज़ोर व्यक्ति लापता है' },
  },
  {
    id: 'injury',
    level: 'high',
    flag: 'injury_or_illness',
    when: (r) => yes(r, 'injury_or_illness'),
    text: { en: 'Someone is injured or ill', hi: 'कोई घायल या बीमार है' },
  },
  {
    id: 'crash',
    level: 'high',
    flag: 'vehicle_crash',
    when: (r) => yes(r, 'vehicle_crash'),
    text: { en: 'A vehicle crash', hi: 'वाहन दुर्घटना' },
  },
  {
    id: 'missing_adult',
    level: 'high',
    flag: 'person_missing',
    when: (r) => yes(r, 'person_missing') && r.people.vulnerable.length === 0,
    text: { en: 'A person is missing', hi: 'एक व्यक्ति लापता है' },
  },
  {
    id: 'electrical',
    level: 'high',
    flag: 'electrical_hazard',
    when: (r) => yes(r, 'electrical_hazard') && !electricalNearPeopleOrWater(r),
    text: { en: 'Live wire or electrical danger', hi: 'करंट वाला तार या बिजली का खतरा' },
  },
  {
    id: 'rising_people',
    level: 'high',
    flag: 'water_rising',
    when: (r) => yes(r, 'water_rising') && peoplePresent(r),
    text: { en: 'Water is rising where people are', hi: 'जहां लोग हैं वहां पानी बढ़ रहा है' },
  },
  {
    id: 'cutoff_people',
    level: 'high',
    flag: 'access_cut_off',
    when: (r) => yes(r, 'access_cut_off') && peoplePresent(r),
    text: { en: 'People are cut off', hi: 'लोगों का संपर्क/रास्ता कट गया है' },
  },
  {
    id: 'food_vulnerable',
    level: 'high',
    flag: 'shelter_food_water_need',
    when: (r) => yes(r, 'shelter_food_water_need') && r.people.vulnerable.length > 0,
    text: {
      en: 'Vulnerable people need food, water or shelter',
      hi: 'कमज़ोर लोगों को भोजन, पानी या आश्रय चाहिए',
    },
  },
  {
    id: 'building_people',
    level: 'high',
    flag: 'building_damage',
    when: (r) => yes(r, 'building_damage') && r.flags.people_trapped.value !== 'no',
    text: { en: 'A damaged building may have people inside', hi: 'क्षतिग्रस्त इमारत में लोग हो सकते हैं' },
  },
  {
    id: 'obstacles',
    level: 'moderate',
    flag: null,
    when: (r) =>
      realHazard(r) &&
      (r.access === 'blocked' ||
        r.access === 'boat_only' ||
        yes(r, 'access_cut_off') ||
        yes(r, 'building_damage') ||
        yes(r, 'shelter_food_water_need') ||
        yes(r, 'water_rising')),
    text: { en: 'Roads, buildings or supplies are affected', hi: 'सड़कें, इमारतें या आपूर्ति प्रभावित हैं' },
  },
];

const RULE_LEVEL = new Map<string, Level>(DANGER_RULES.map((d) => [d.id, d.level]));

const REPORTED_ONLY: Reason = {
  id: 'reported_only',
  flag: null,
  source: null,
  text: {
    en: 'An emergency is reported, but no one is said to be at risk',
    hi: 'आपात स्थिति बताई गई है, लेकिन किसी के खतरे में होने की बात नहीं कही गई',
  },
};
const NEEDS_INFO: Reason = {
  id: 'needs_info',
  flag: null,
  source: null,
  text: {
    en: 'Not enough information to tell what is happening',
    hi: 'क्या हो रहा है यह समझने के लिए पर्याप्त जानकारी नहीं है',
  },
};

/**
 * Deterministic urgency estimate. Level = highest matching rule; every matching rule is a reason.
 * Unknown flags never lower the level; they only mark the result provisional.
 */
export function assessUrgency(r: IncidentRecord): UrgencyResult {
  const matched = DANGER_RULES.filter((rule) => rule.when(r));
  const reasons: Reason[] = matched.map((rule) => ({
    id: rule.id,
    flag: rule.flag,
    source: rule.flag ? r.flags[rule.flag].source : null,
    text: rule.text,
  }));

  let level: Level = matched.reduce<Level>(
    (best, rule) => (RANK[rule.level] > RANK[best] ? rule.level : best),
    'needs_info',
  );
  if (matched.length === 0) {
    if (realHazard(r)) {
      level = 'low';
      reasons.push(REPORTED_ONLY);
    } else {
      reasons.push(NEEDS_INFO);
    }
  }

  const provisional = r.hazards.some((h) =>
    HAZARDS[h].criticalFlags.some((f) => r.flags[f].value === 'unknown'),
  );
  const danger = reasons.filter(
    (x) => x.flag !== null && RANK[RULE_LEVEL.get(x.id) ?? 'low'] >= RANK.high,
  );
  const yesSources = FLAG_NAMES.filter((f) => r.flags[f].value === 'yes').map(
    (f) => r.flags[f].source,
  );
  const restsOnRumour =
    danger.length === 0 &&
    r.forwarded_claims.length > 0 &&
    yesSources.every((src) => src === 'forwarded');
  const forwardedOnly =
    (danger.length > 0 && danger.every((x) => x.source === 'forwarded')) || restsOnRumour;

  return { level, reasons, provisional, forwardedOnly };
}
