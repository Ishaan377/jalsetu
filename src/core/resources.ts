import { DIRECTORY } from './data.js';
import { HAZARDS } from './hazards.js';
import type { DirectoryEntry, FlagName, IncidentRecord } from './types.js';

export type ResourceNote = 'none' | 'confirm_location' | 'outside_area';

/** Services a confirmed or reported danger always calls for, whatever the hazard. */
const FLAG_TAGS: Partial<Record<FlagName, string>> = {
  injury_or_illness: 'health',
  severe_medical: 'health',
  fire_or_smoke: 'fire',
  electrical_hazard: 'electricity',
  violence_or_threat: 'police',
  person_missing: 'police',
  people_trapped: 'disaster_control',
  shelter_food_water_need: 'food_supply',
};

/** Verified contacts for this incident. Never invents entries: everything comes from DIRECTORY. */
export function matchResources(r: IncidentRecord): {
  entries: DirectoryEntry[];
  note: ResourceNote;
} {
  const tags = new Set<string>(['emergency', ...r.hazards.flatMap((h) => HAZARDS[h].contactTags)]);
  for (const [flag, tag] of Object.entries(FLAG_TAGS) as [FlagName, string][]) {
    if (r.flags[flag].value === 'yes') tags.add(tag);
  }
  if (r.people.vulnerable.includes('children')) tags.add('child');

  const district = r.location.in_patna_district;
  const inScope = (e: DirectoryEntry) => district !== 'no' || e.scope === 'national';
  const matched = DIRECTORY.filter((e) => inScope(e) && e.tags.some((t) => tags.has(t)));
  const entries = [
    ...matched.filter((e) => e.tags.includes('emergency')),
    ...matched.filter((e) => !e.tags.includes('emergency')),
  ];
  const note: ResourceNote =
    district === 'no' ? 'outside_area' : district === 'unknown' ? 'confirm_location' : 'none';
  return { entries, note };
}
