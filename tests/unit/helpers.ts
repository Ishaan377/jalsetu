import { emptyRecord } from '../../src/core/schema.js';
import type { FlagName, IncidentRecord, Source, Tri } from '../../src/core/types.js';

export type FlagPatch = Partial<Record<FlagName, Tri | [Tri, Source]>>;

/** Build a record from an empty one: flags given as 'yes' or ['yes','forwarded']; other fields merged. */
export function make(
  patch: Omit<Partial<IncidentRecord>, 'flags'> & { flags?: FlagPatch } = {},
): IncidentRecord {
  const r = emptyRecord('en');
  const { flags, ...rest } = patch;
  const out: IncidentRecord = { ...r, ...rest, flags: { ...r.flags } };
  for (const [name, v] of Object.entries(flags ?? {}) as [FlagName, Tri | [Tri, Source]][]) {
    const [value, source] = Array.isArray(v) ? v : [v, 'reported' as Source];
    out.flags[name] = { value, source: value === 'unknown' ? null : source, evidence: null };
  }
  return out;
}

/** Every flag 'no' — a fully answered record with no danger. */
export function allNo(): FlagPatch {
  const r = emptyRecord('en');
  return Object.fromEntries(Object.keys(r.flags).map((k) => [k, 'no'])) as FlagPatch;
}
