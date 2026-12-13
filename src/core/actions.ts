import { STEPS } from './data.js';
import type { IncidentRecord, ReporterMode, Step } from './types.js';

const BASICS = ['call_112', 'stay_calm'];

function hazardMatch(s: Step, r: IncidentRecord): boolean {
  return s.hazards === 'all' || s.hazards.some((h) => r.hazards.includes(h));
}

/**
 * A step applies when its hazard matches (general steps), or — for steps tied to flags —
 * when one of its flags is `yes`, or is still `unknown` for a hazard the step is written for.
 */
function applies(s: Step, r: IncidentRecord): boolean {
  if (s.flags.length === 0) return hazardMatch(s, r);
  const values = s.flags.map((f) => r.flags[f].value);
  if (values.includes('yes')) return true;
  return s.hazards !== 'all' && hazardMatch(s, r) && values.includes('unknown');
}

/** Ordered safety steps from the sourced library: basics first, then library order. */
export function selectSteps(r: IncidentRecord, mode: ReporterMode): Step[] {
  const fitsMode = (s: Step) => s.mode === 'both' || s.mode === mode;
  const basics = BASICS.map((id) => STEPS.find((s) => s.id === id)).filter(
    (s): s is Step => s !== undefined,
  );
  const rest = STEPS.filter((s) => !BASICS.includes(s.id) && fitsMode(s) && applies(s, r));
  return [...basics, ...rest];
}
