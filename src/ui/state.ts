import { selectSteps } from '../core/actions.js';
import { buildCallScript } from '../core/callScript.js';
import { districtFromFix } from '../core/geo.js';
import { applyOverrides } from '../core/overrides.js';
import { selectQuestions } from '../core/questions.js';
import { buildReport } from '../core/report.js';
import { matchResources } from '../core/resources.js';
import { assessUrgency } from '../core/urgency.js';
import type { ErrorCode } from '../core/request.js';
import type { RainCategory } from '../core/conditions.js';
import type {
  Answers,
  GeoFix,
  IncidentRecord,
  Lang,
  Question,
  ReporterMode,
} from '../core/types.js';

export interface Media {
  mime: string;
  base64: string;
}

export interface AppState {
  lang: Lang;
  mode: ReporterMode;
  modeTouched: boolean;
  view: 'input' | 'analysing' | 'result';
  text: string;
  image: (Media & { previewUrl: string }) | null;
  audio: (Media & { durationMs: number }) | null;
  recordingSeconds: number | null;
  fix: GeoFix | null;
  locOn: boolean;
  locStatus: 'idle' | 'locating' | 'denied' | 'done';
  base: IncidentRecord | null;
  answers: Answers;
  initialQuestions: Question[];
  checklist: boolean;
  demo: { recordedOn: string; imageUrl?: string; note?: { en: string; hi: string } } | null;
  error: ErrorCode | 'network' | 'empty' | 'mic' | 'voice_unsupported' | null;
  callback: string;
  reportDraft: string | null;
  rain: { mm24: number; category: RainCategory } | null;
  online: boolean;
  tab: 'area' | 'report';
}

export function initialState(): AppState {
  return {
    lang: 'en',
    mode: 'on_site',
    modeTouched: false,
    view: 'input',
    text: '',
    image: null,
    audio: null,
    recordingSeconds: null,
    fix: null,
    locOn: false,
    locStatus: 'idle',
    base: null,
    answers: {},
    initialQuestions: [],
    checklist: false,
    demo: null,
    error: null,
    callback: '',
    reportDraft: null,
    rain: null,
    online: typeof navigator === 'undefined' ? true : navigator.onLine,
    tab: 'area',
  };
}

export type Listener = (s: AppState) => void;

export function createStore(initial: AppState) {
  let state = initial;
  const listeners = new Set<Listener>();
  return {
    get: () => state,
    set(patch: Partial<AppState>, opts: { render?: boolean } = {}) {
      state = { ...state, ...patch };
      if (opts.render !== false) listeners.forEach((l) => l(state));
    },
    subscribe(l: Listener) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
}
export type Store = ReturnType<typeof createStore>;

/** Everything shown on the result screen, computed from state by the pure core. */
export function derive(s: AppState) {
  if (!s.base) return null;
  const record = applyOverrides(s.base, s.answers, districtFromFix(s.fix));
  const urgency = assessUrgency(record);
  const questions = s.checklist ? selectQuestions(record, { all: true }) : s.initialQuestions;
  const open = selectQuestions(record);
  const steps = selectSteps(record, s.mode);
  const resources = matchResources(record);
  const callScript = buildCallScript(record, urgency, s.lang);
  const report = buildReport(record, urgency, {
    lang: s.lang,
    fix: s.fix,
    entries: resources.entries,
    openQuestions: open,
    callback: s.callback,
    now: new Date(),
  });
  return { record, urgency, questions, steps, resources, callScript, report };
}
export type Derived = NonNullable<ReturnType<typeof derive>>;
