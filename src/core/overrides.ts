import type { Answers, FlagName, IncidentRecord, MissingKey, Tri } from './types.js';

/**
 * Apply the person's own answers (and an on-device district check) to a record.
 * Pure and idempotent: answered facts get source `confirmed`.
 */
export function applyOverrides(r: IncidentRecord, a: Answers, district?: Tri): IncidentRecord {
  const out: IncidentRecord = structuredClone(r);
  const answered = new Set<MissingKey>();
  const setFlag = (f: FlagName, value: Tri) => {
    out.flags[f] = { value, source: value === 'unknown' ? null : 'confirmed', evidence: null };
  };

  if (a.hazards && a.hazards.length > 0) out.hazards = [...a.hazards];
  if (a.access) {
    out.access = a.access;
    if (a.access !== 'unknown') setFlag('access_cut_off', a.access === 'road' ? 'no' : 'yes');
    answered.add('access_route');
  }
  for (const [f, v] of Object.entries(a.flags ?? {}) as [FlagName, Tri][]) setFlag(f, v);
  if (a.flags && Object.keys(a.flags).length > 0) answered.add('immediate_danger');

  if (a.locationText?.trim()) {
    out.location.text = a.locationText.trim();
    out.location.source = 'confirmed';
    answered.add('exact_location');
  }
  if (a.landmark?.trim()) {
    out.location.landmark = a.landmark.trim();
    out.location.source = 'confirmed';
  }
  if (a.peopleCount?.trim()) {
    out.people.count_text = a.peopleCount.trim();
    out.people.source = 'confirmed';
    answered.add('people_count');
  }
  if (a.vulnerable) {
    out.people.vulnerable = [...a.vulnerable];
    out.people.source = 'confirmed';
  }
  if (a.contacted) {
    out.already_contacted_authorities = a.contacted;
    answered.add('authorities_contacted');
  }
  if (a.lastSeen?.trim()) {
    out.time_text = a.lastSeen.trim();
    answered.add('last_seen');
  }
  if (a.flags?.injury_or_illness || a.flags?.severe_medical) answered.add('medical_need');
  if (district && district !== 'unknown') out.location.in_patna_district = district;

  out.missing = out.missing.filter((m) => !answered.has(m));
  return out;
}
