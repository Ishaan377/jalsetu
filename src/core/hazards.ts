import type { Bi, FlagName, HazardType, QuestionId } from './types.js';

export interface HazardConfig {
  label: Bi;
  /** Flags whose `unknown` value makes the urgency provisional for this hazard. */
  criticalFlags: FlagName[];
  /** Follow-up questions in priority order. */
  questions: QuestionId[];
  /** Directory tags to show (112 is always added first). */
  contactTags: string[];
  floodHub: boolean;
}

const FIRST: QuestionId[] = ['immediate_danger', 'exact_location'];
const LAST: QuestionId = 'authorities_contacted';
const q = (...middle: QuestionId[]): QuestionId[] => [...FIRST, ...middle, LAST];

/** One row per hazard. Adding a hazard means adding a row, steps and tests — no code branches. */
export const HAZARDS: Record<HazardType, HazardConfig> = {
  flood: {
    label: { en: 'Flood', hi: 'बाढ़' },
    criticalFlags: [
      'people_trapped',
      'water_rising',
      'person_in_water',
      'electrical_hazard',
      'injury_or_illness',
    ],
    questions: q('access_route', 'people', 'medical_need'),
    contactTags: ['emergency', 'disaster_control', 'district_control'],
    floodHub: true,
  },
  waterlogging: {
    label: { en: 'Waterlogging', hi: 'जलजमाव' },
    criticalFlags: ['electrical_hazard', 'people_trapped', 'water_rising'],
    questions: q('access_route', 'people'),
    contactTags: ['emergency', 'municipal', 'electricity'],
    floodHub: false,
  },
  road_accident: {
    label: { en: 'Road accident', hi: 'सड़क दुर्घटना' },
    criticalFlags: ['injury_or_illness', 'severe_medical'],
    questions: q('medical_need', 'people'),
    contactTags: ['emergency', 'police', 'health'],
    floodHub: false,
  },
  medical: {
    label: { en: 'Medical emergency', hi: 'चिकित्सा आपात स्थिति' },
    criticalFlags: ['severe_medical', 'injury_or_illness'],
    questions: q('medical_need', 'access_route'),
    contactTags: ['emergency', 'health'],
    floodHub: false,
  },
  fire: {
    label: { en: 'Fire', hi: 'आग' },
    criticalFlags: ['people_trapped', 'injury_or_illness'],
    questions: q('people', 'medical_need'),
    contactTags: ['emergency', 'fire'],
    floodHub: false,
  },
  electrical: {
    label: { en: 'Electrical hazard', hi: 'बिजली का खतरा' },
    criticalFlags: ['electrical_hazard', 'injury_or_illness'],
    questions: q('people'),
    contactTags: ['emergency', 'electricity'],
    floodHub: false,
  },
  missing_person: {
    label: { en: 'Missing person', hi: 'लापता व्यक्ति' },
    criticalFlags: [],
    questions: q('last_seen', 'people'),
    contactTags: ['emergency', 'police'],
    floodHub: false,
  },
  food_water_shortage: {
    label: { en: 'Food or water shortage', hi: 'भोजन या पानी की कमी' },
    criticalFlags: [],
    questions: q('people'),
    contactTags: ['emergency', 'food_supply', 'district_control'],
    floodHub: false,
  },
  public_safety: {
    label: { en: 'Public safety threat', hi: 'सार्वजनिक सुरक्षा खतरा' },
    criticalFlags: ['violence_or_threat', 'injury_or_illness'],
    questions: q('people', 'medical_need'),
    contactTags: ['emergency', 'police', 'women'],
    floodHub: false,
  },
  building_damage: {
    label: { en: 'Building damage or collapse', hi: 'इमारत को नुकसान या ढहना' },
    criticalFlags: ['people_trapped', 'injury_or_illness'],
    questions: q('people', 'medical_need'),
    contactTags: ['emergency', 'disaster_control', 'district_control'],
    floodHub: false,
  },
  other: {
    label: { en: 'Other emergency', hi: 'अन्य आपात स्थिति' },
    criticalFlags: [],
    questions: q('people'),
    contactTags: ['emergency', 'district_control', 'citizen_info'],
    floodHub: false,
  },
  unclear: {
    label: { en: 'Not clear yet', hi: 'अभी स्पष्ट नहीं' },
    criticalFlags: [],
    questions: q('people'),
    contactTags: ['emergency', 'district_control'],
    floodHub: false,
  },
};
