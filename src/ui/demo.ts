import diara from '../data/demo/diara-relay.json';
import forwarded from '../data/demo/forwarded.json';
import road from '../data/demo/road-accident.json';
import school from '../data/demo/school-flood.json';
import type { Bi, IncidentRecord, Lang, ReporterMode } from '../core/types.js';

export interface Demo {
  id: string;
  label: Bi;
  input: {
    text: string;
    lang: Lang;
    reporterMode: ReporterMode | 'unknown';
    imageUrl?: string;
    audioNote?: Bi;
  };
  record: IncidentRecord;
  recordedOn: string;
  model: string;
}

/** Fictional incidents with real Gemini output recorded once (scripts/record-demos.ts). No network call. */
export const DEMOS = [school, diara, road, forwarded] as Demo[];
