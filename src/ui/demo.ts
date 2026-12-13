import type { IncidentRecord, Lang, ReporterMode } from '../core/types';
import type { Bi } from '../core/types';

export interface Demo {
  id: string;
  label: Bi;
  input: {
    text: string;
    lang: Lang;
    reporterMode: ReporterMode;
    imageUrl?: string;
    audioNote?: Bi;
  };
  record: IncidentRecord;
  recordedOn: string;
  model: string;
}

/** Fictional demo incidents with recorded Gemini output (filled in Task 13). */
export const DEMOS: Demo[] = [];
