import type { Answers, FlagName, IncidentRecord, MissingKey, Tri } from './types.js';

type Answered = Set<MissingKey>;

function setFlag(out: IncidentRecord, f: FlagName, value: Tri) {
  out.flags[f] = { value, source: value === 'unknown' ? null : 'confirmed', evidence: null };
}

/** Hazards, how the place can be reached, and the yes/no danger flags. */
function applySituation(out: IncidentRecord, a: Answers, answered: Answered) {
  if (a.hazards && a.hazards.length > 0) out.hazards = [...a.hazards];
  if (a.access) {
    out.access = a.access;
    if (a.access !== 'unknown') setFlag(out, 'access_cut_off', a.access === 'road' ? 'no' : 'yes');
    answered.add('access_route');
  }
  const flags = Object.entries(a.flags ?? {}) as [FlagName, Tri][];
  for (const [f, v] of flags) setFlag(out, f, v);
  if (flags.length > 0) answered.add('immediate_danger');
  if (a.flags?.injury_or_illness || a.flags?.severe_medical) answered.add('medical_need');
}

/** Where it is: the place in the person's own words and a landmark. */
function applyLocation(out: IncidentRecord, a: Answers, answered: Answered) {
  const text = a.locationText?.trim();
  if (text) {
    out.location.text = text;
    out.location.source = 'confirmed';
    answered.add('exact_location');
  }
  const landmark = a.landmark?.trim();
  if (landmark) {
    out.location.landmark = landmark;
    out.location.source = 'confirmed';
  }
}

/** Who is affected, who was already called, and when they were last seen. */
function applyPeople(out: IncidentRecord, a: Answers, answered: Answered) {
  const count = a.peopleCount?.trim();
  if (count) {
    out.people.count_text = count;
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
  const lastSeen = a.lastSeen?.trim();
  if (lastSeen) {
    out.time_text = lastSeen;
    answered.add('last_seen');
  }
}

/**
 * Apply the person's own answers (and an on-device district check) to a record.
 * Pure and idempotent: answered facts get source `confirmed`.
 */
export function applyOverrides(r: IncidentRecord, a: Answers, district?: Tri): IncidentRecord {
  const out: IncidentRecord = structuredClone(r);
  const answered: Answered = new Set();
  applySituation(out, a, answered);
  applyLocation(out, a, answered);
  applyPeople(out, a, answered);
  if (district && district !== 'unknown') out.location.in_patna_district = district;
  out.missing = out.missing.filter((m) => !answered.has(m));
  return out;
}
