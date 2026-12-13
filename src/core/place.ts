import type { IncidentRecord } from './types.js';

/** Human-readable place from the record, or null if nothing is known. */
export function placeText(r: IncidentRecord): string | null {
  const parts = [r.location.locality_or_block, r.location.text].filter((p): p is string => !!p);
  const unique = parts.filter(
    (p, i) => parts.findIndex((q) => q.toLowerCase() === p.toLowerCase()) === i,
  );
  return unique.length > 0 ? unique.join(', ') : null;
}
