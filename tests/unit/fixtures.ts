import type { FlagName } from '../../src/core/types.js';
import { FLAG_NAMES } from '../../src/core/types.js';

const unknownFlag = { value: 'unknown', source: null, evidence: null } as const;

/** A complete, valid record as Gemini would return it (challenge example scenario). */
export function modelOutput(): Record<string, unknown> {
  const flags: Record<string, unknown> = {};
  for (const f of FLAG_NAMES) flags[f] = { ...unknownFlag };
  flags.people_trapped = {
    value: 'yes',
    source: 'reported',
    evidence: 'Children are stuck near the school',
  };
  flags.water_rising = { value: 'yes', source: 'reported', evidence: 'water levels are rising' };
  flags.access_cut_off = { value: 'yes', source: 'observed', evidence: 'street appears flooded' };
  return {
    hazards: ['flood'],
    summary: 'Children stuck near a school; roads blocked; water rising.',
    reporter_relation: 'on_site',
    location: {
      text: 'near the school',
      locality_or_block: null,
      landmark: null,
      in_patna_district: 'unknown',
      source: 'reported',
    },
    time_text: null,
    people: { count_text: null, vulnerable: ['children'], source: 'reported' },
    flags,
    access: 'blocked',
    image_observations: ['The photo appears to show a street under water.'],
    forwarded_claims: [],
    already_contacted_authorities: 'unknown',
    missing: ['exact_location', 'people_count', 'authorities_contacted'],
    input_language: 'en',
    map_title: {
      en: 'Children stuck near school, water rising',
      hi: 'स्कूल के पास बच्चे फंसे, पानी बढ़ रहा',
    },
    is_genuine: true,
    not_genuine_reason: null,
    original_quote:
      'Children are stuck near the school, roads are blocked and water levels are rising.',
  };
}

export function withFlag(
  raw: Record<string, unknown>,
  name: FlagName,
  flag: unknown,
): Record<string, unknown> {
  return { ...raw, flags: { ...(raw.flags as object), [name]: flag } };
}
