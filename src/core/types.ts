/** Shared domain types for JalSetu. Pure data; no runtime dependencies. */

export const LANGS = ['en', 'hi'] as const;
export type Lang = (typeof LANGS)[number];
export type Bi = { en: string; hi: string };

export const TRI = ['yes', 'no', 'unknown'] as const;
export type Tri = (typeof TRI)[number];

/** Where a fact came from. `confirmed` is set only on the device, never by the model. */
export const MODEL_SOURCES = ['reported', 'forwarded', 'observed'] as const;
export type Source = (typeof MODEL_SOURCES)[number] | 'confirmed';

export const HAZARD_TYPES = [
  'flood',
  'waterlogging',
  'road_accident',
  'medical',
  'fire',
  'electrical',
  'missing_person',
  'food_water_shortage',
  'public_safety',
  'building_damage',
  'other',
  'unclear',
] as const;
export type HazardType = (typeof HAZARD_TYPES)[number];

export const FLAG_NAMES = [
  'people_trapped',
  'person_in_water',
  'person_missing',
  'severe_medical',
  'injury_or_illness',
  'fire_or_smoke',
  'electrical_hazard',
  'water_rising',
  'access_cut_off',
  'vehicle_crash',
  'violence_or_threat',
  'shelter_food_water_need',
  'building_damage',
] as const;
export type FlagName = (typeof FLAG_NAMES)[number];

export const VULNERABLE = ['children', 'elderly', 'pregnant', 'disabled', 'ill'] as const;
export type Vulnerable = (typeof VULNERABLE)[number];

export const ACCESS = ['road', 'boat_only', 'blocked', 'unknown'] as const;
export type Access = (typeof ACCESS)[number];

export const MISSING_KEYS = [
  'exact_location',
  'people_count',
  'immediate_danger',
  'authorities_contacted',
  'access_route',
  'medical_need',
  'last_seen',
] as const;
export type MissingKey = (typeof MISSING_KEYS)[number];

export const INPUT_LANGUAGES = ['en', 'hi', 'hinglish', 'mixed', 'other'] as const;
export type InputLanguage = (typeof INPUT_LANGUAGES)[number];

export interface Flag {
  value: Tri;
  source: Source | null;
  evidence: string | null;
}

export interface IncidentRecord {
  hazards: HazardType[];
  summary: string;
  reporter_relation: 'on_site' | 'remote' | 'unknown';
  location: {
    text: string | null;
    locality_or_block: string | null;
    landmark: string | null;
    in_patna_district: Tri;
    source: Source | null;
  };
  time_text: string | null;
  people: { count_text: string | null; vulnerable: Vulnerable[]; source: Source | null };
  flags: Record<FlagName, Flag>;
  access: Access;
  image_observations: string[];
  forwarded_claims: string[];
  already_contacted_authorities: Tri;
  missing: MissingKey[];
  input_language: InputLanguage;
  original_quote: string;
  /** Short neutral pin title for the shared map (≤ 60 chars), in both languages. */
  map_title: { en: string; hi: string };
  /** False for jokes, tests, spam, abuse or anything that is not a real situation. */
  is_genuine: boolean;
  not_genuine_reason: string | null;
}

export type ReporterMode = 'on_site' | 'remote';
export type Level = 'critical' | 'high' | 'moderate' | 'low' | 'needs_info';

export interface Reason {
  id: string;
  flag: FlagName | null;
  source: Source | null;
  text: Bi;
}

export interface UrgencyResult {
  level: Level;
  reasons: Reason[];
  provisional: boolean;
  forwardedOnly: boolean;
}

export type QuestionId =
  | 'immediate_danger'
  | 'exact_location'
  | 'people'
  | 'medical_need'
  | 'access_route'
  | 'last_seen'
  | 'authorities_contacted';

export interface Question {
  id: QuestionId;
  flags: FlagName[];
  text: Bi;
}

export interface Answers {
  flags?: Partial<Record<FlagName, Tri>>;
  locationText?: string;
  landmark?: string;
  peopleCount?: string;
  vulnerable?: Vulnerable[];
  access?: Access;
  contacted?: Tri;
  lastSeen?: string;
  hazards?: HazardType[];
}

export interface GeoFix {
  lat: number;
  lng: number;
  accuracyM: number;
}

export interface DirectoryEntry {
  id: string;
  name_en: string;
  name_hi: string;
  phone: string;
  /** Other numbers for the same service, as printed on the source page. */
  phone_alt: string | null;
  tags: string[];
  scope: 'national' | 'bihar' | 'patna_district';
  source_url: string;
  source_last_updated: string | null;
  verified_on: string;
}

export interface Step {
  id: string;
  en: string;
  hi: string;
  hazards: HazardType[] | 'all';
  flags: FlagName[];
  mode: ReporterMode | 'both';
  source_url: string;
  source_name: string;
}
