import './styles.css';
import { rainUrl, summariseRain } from './core/conditions.js';
import { t } from './core/i18n.js';
import { emptyRecord } from './core/schema.js';
import { selectQuestions } from './core/questions.js';
import { applyOverrides } from './core/overrides.js';
import { districtFromFix } from './core/geo.js';
import { baseMime } from './core/request.js';
import type { AnalyzeRequest, AudioMime } from './core/request.js';
import type { GeoFix } from './core/types.js';
import { analyze } from './client/api.js';
import { DEMOS } from './ui/demo.js';
import { captureFocus, h, restoreFocus } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { getFix } from './ui/location.js';
import { compressImage, startVoice, voiceSupported } from './ui/media.js';
import type { VoiceHandle } from './ui/media.js';
import type { PinMap } from './ui/map.js';
import { canSpeak, onVoicesReady, speak, stopSpeaking } from './ui/speak.js';
import { createStore, derive, initialState } from './ui/state.js';
import { renderAnalysing, renderInput } from './ui/views/input.js';
import { renderContacts } from './ui/views/contacts.js';
import { renderQuestions } from './ui/views/questions.js';
import { renderReport } from './ui/views/report.js';
import {
  renderConditions,
  renderSteps,
  renderUnderstood,
  renderUrgency,
} from './ui/views/result.js';

const store = createStore(initialState());
const app = document.getElementById('app')!;
const mapHost = h('div', { class: 'map', id: 'map' });
let pinMap: PinMap | null = null;
let voice: VoiceHandle | null = null;
let rainKey = '';
let textTimer: ReturnType<typeof setTimeout> | undefined;

// ---------- actions ----------

function setLang(lang: 'en' | 'hi') {
  document.documentElement.lang = lang;
  stopSpeaking();
  store.set({ lang, reportDraft: null });
}

async function onPhoto(file: File) {
  try {
    const img = await compressImage(file);
    store.set({ image: img, error: null });
  } catch {
    store.set({ error: 'unsupported_media' });
  }
}

async function toggleVoice() {
  if (voice) {
    const v = voice;
    voice = null;
    const audio = await v.stop().catch(() => null);
    store.set({ recordingSeconds: null, audio });
    return;
  }
  if (!voiceSupported()) return store.set({ error: 'voice_unsupported' });
  try {
    voice = await startVoice(
      (sec) => store.set({ recordingSeconds: sec }),
      () => void toggleVoice(),
    );
    store.set({ recordingSeconds: 0, error: null });
  } catch {
    voice = null;
    store.set({ error: 'mic', recordingSeconds: null });
  }
}

async function loadRain(fix: GeoFix) {
  const key = `${fix.lat.toFixed(2)},${fix.lng.toFixed(2)}`;
  if (key === rainKey || !navigator.onLine) return;
  rainKey = key;
  try {
    const res = await fetch(rainUrl(fix.lat, fix.lng), { signal: AbortSignal.timeout(8000) });
    store.set({ rain: summariseRain(await res.json(), new Date()) });
  } catch {
    /* forecast is optional */
  }
}

function setFix(fix: GeoFix) {
  store.set({ fix, locStatus: 'done' });
  void loadRain(fix);
}

async function locate() {
  store.set({ locStatus: 'locating' });
  const fix = await getFix();
  if (!fix) return store.set({ locStatus: 'denied' });
  setFix(fix);
  pinMap?.setFix(fix);
}

function toRequest(): AnalyzeRequest {
  const s = store.get();
  return {
    text: s.text,
    lang: s.lang,
    reporterMode: s.modeTouched ? s.mode : 'unknown',
    ...(s.image ? { image: { mime: 'image/jpeg' as const, base64: s.image.base64 } } : {}),
    ...(s.audio
      ? { audio: { mime: baseMime(s.audio.mime) as AudioMime, base64: s.audio.base64 } }
      : {}),
  };
}

async function runAnalysis() {
  const s = store.get();
  if (!s.text.trim() && !s.image && !s.audio) return store.set({ error: 'empty' });
  store.set({ view: 'analysing', error: null });
  const result = await analyze(toRequest());
  if (!result.ok) return store.set({ view: 'input', error: result.error });
  const record = result.record;
  const mode =
    store.get().modeTouched || record.reporter_relation === 'unknown'
      ? store.get().mode
      : record.reporter_relation;
  const applied = applyOverrides(record, {}, districtFromFix(store.get().fix));
  store.set({
    base: record,
    mode,
    answers: {},
    checklist: false,
    demo: null,
    reportDraft: null,
    initialQuestions: selectQuestions(applied),
    view: 'result',
  });
  window.scrollTo({ top: 0 });
}

function openChecklist() {
  const s = store.get();
  const base = { ...emptyRecord(s.lang), original_quote: s.text.slice(0, 2000) };
  store.set({
    base,
    answers: {},
    checklist: true,
    demo: null,
    reportDraft: null,
    initialQuestions: [],
    view: 'result',
    error: null,
  });
  window.scrollTo({ top: 0 });
}

function loadDemo(id: string) {
  const d = DEMOS.find((x) => x.id === id);
  if (!d) return;
  const mode = d.input.reporterMode === 'remote' ? 'remote' : 'on_site';
  store.set({
    base: d.record,
    text: d.input.text,
    mode,
    modeTouched: true,
    answers: {},
    checklist: false,
    demo: { recordedOn: d.recordedOn, imageUrl: d.input.imageUrl, note: d.input.audioNote },
    reportDraft: null,
    initialQuestions: selectQuestions(d.record),
    view: 'result',
    error: null,
  });
  window.scrollTo({ top: 0 });
}

function newReport() {
  stopSpeaking();
  const s = store.get();
  store.set({
    ...initialState(),
    lang: s.lang,
    online: s.online,
    fix: s.fix,
    locStatus: s.locStatus,
    rain: s.rain,
  });
}

// ---------- rendering ----------

function speakButton(text: string): HTMLElement | null {
  const L = store.get().lang;
  if (!canSpeak(L)) return null;
  return h(
    'div',
    { class: 'row' },
    h(
      'button',
      { type: 'button', class: 'btn btn-secondary', onClick: () => speak(text, L) },
      icon('speaker'),
      t('readAloud', L),
    ),
    h('button', { type: 'button', class: 'btn-text', onClick: stopSpeaking }, t('stopReading', L)),
  );
}

function header() {
  const s = store.get();
  const L = s.lang;
  return h(
    'header',
    { class: 'top' },
    h(
      'div',
      { class: 'brand' },
      icon('wave', 'logo'),
      h(
        'div',
        {},
        h('strong', {}, t('appName', L)),
        h('span', { class: 'muted small' }, ' · ', t('tagline', L)),
      ),
    ),
    h(
      'div',
      { class: 'top-actions' },
      h(
        'button',
        {
          type: 'button',
          class: 'btn-text lang',
          lang: L === 'en' ? 'hi' : 'en',
          'aria-label': t('langToggleLabel', L),
          onClick: () => setLang(L === 'en' ? 'hi' : 'en'),
        },
        t('langToggle', L),
      ),
      h('a', { class: 'btn btn-112', href: 'tel:112' }, icon('phone'), t('call112', L)),
    ),
  );
}

function render() {
  const s = store.get();
  const L = s.lang;
  const focus = captureFocus();
  const main: (Node | null)[] = [];

  main.push(h('p', { class: 'banner' }, t('notOfficial', L)));
  if (!s.online) main.push(h('p', { class: 'note warn', role: 'status' }, t('offline', L)));

  if (s.view === 'analysing') main.push(renderAnalysing(s));
  if (s.view === 'input') {
    main.push(
      renderInput(
        s,
        {
          onText: (text) =>
            store.set({ text, error: s.error === 'empty' ? null : s.error }, { render: false }),
          onPhoto: (f) => void onPhoto(f),
          removePhoto: () => store.set({ image: null }),
          toggleVoice: () => void toggleVoice(),
          removeVoice: () => store.set({ audio: null }),
          locate: () => void locate(),
          setMode: (mode) => store.set({ mode, modeTouched: true }),
          analyse: () => void runAnalysis(),
          checklist: openChecklist,
          demo: loadDemo,
        },
        DEMOS.map((d) => ({ id: d.id, label: d.label[L] })),
      ),
    );
  }
  const d = s.view === 'result' ? derive(s) : null;
  if (d) {
    main.push(
      h(
        'div',
        { class: 'row space result-top' },
        h(
          'button',
          { type: 'button', class: 'btn btn-secondary', onClick: newReport },
          icon('back'),
          t('newReport', L),
        ),
        h(
          'fieldset',
          { class: 'mode compact' },
          h('legend', { class: 'visually-hidden' }, t('modeLegend', L)),
          ...(['on_site', 'remote'] as const).map((m) =>
            h(
              'label',
              { class: `chip-radio${s.mode === m ? ' on' : ''}` },
              h('input', {
                id: `mode-r-${m}`,
                type: 'radio',
                name: 'mode-r',
                checked: s.mode === m,
                onChange: () => store.set({ mode: m, modeTouched: true }),
              }),
              m === 'on_site' ? t('modeOnSite', L) : t('modeRemote', L),
            ),
          ),
        ),
      ),
    );
    if (s.demo)
      main.push(
        h(
          'div',
          { class: 'note demo-banner', role: 'note' },
          h('p', {}, t('demoBanner', L, { date: s.demo.recordedOn })),
          h(
            'p',
            { class: 'demo-input' },
            s.demo.note ? `${s.demo.note[L]}: ` : '',
            '“',
            s.text,
            '”',
          ),
          s.demo.imageUrl
            ? h('img', {
                src: s.demo.imageUrl,
                alt: t('demoImageAlt', L),
                class: 'demo-img',
                width: 360,
                height: 300,
              })
            : null,
        ),
      );
    main.push(renderUrgency(s, d));
    main.push(renderContacts(s, d, speakButton));
    main.push(renderSteps(s, d, speakButton));
    main.push(
      renderQuestions(s, d.questions, {
        answer: (patch) => store.set({ answers: { ...store.get().answers, ...patch } }),
        answerText: (patch) => {
          store.set({ answers: { ...store.get().answers, ...patch } }, { render: false });
          clearTimeout(textTimer);
          textTimer = setTimeout(render, 700);
        },
        locate: () => void locate(),
      }),
    );
    if (s.fix) main.push(h('div', { 'data-slot': 'map', class: 'card map-card' }));
    if (!s.checklist) main.push(renderUnderstood(s, d));
    main.push(renderConditions(s, d));
    main.push(
      renderReport(s, d, {
        setCallback: (callback) => store.set({ callback }),
        editDraft: (v) => store.set({ reportDraft: v }, { render: false }),
        resetDraft: () => store.set({ reportDraft: null }),
      }),
    );
  }

  app.replaceChildren(
    header(),
    h('main', { id: 'main', tabindex: -1 }, ...main),
    h(
      'footer',
      { class: 'foot small muted' },
      h('p', {}, t('privacy', L)),
      L === 'hi' ? h('p', {}, t('translationNote', L)) : null,
      h(
        'p',
        {},
        h(
          'a',
          {
            href: 'https://github.com/Ishaan377/jalsetu#readme',
            target: '_blank',
            rel: 'noopener noreferrer',
          },
          t('footerSources', L),
        ),
      ),
    ),
  );

  const slot = app.querySelector('[data-slot="map"]');
  if (slot && s.fix) {
    slot.replaceWith(mapHost);
    if (!pinMap) {
      void import('./ui/map.js').then(({ openMap }) =>
        openMap(mapHost, s.fix, (fix) => setFix(fix), t('adjustPin', L)).then((m) => (pinMap = m)),
      );
    } else {
      requestAnimationFrame(() => pinMap?.refresh());
    }
  }
  restoreFocus(focus);
}

store.subscribe(render);
window.addEventListener('online', () => store.set({ online: true }));
window.addEventListener('offline', () => store.set({ online: false }));
onVoicesReady(() => store.get().view === 'result' && render());
document.documentElement.lang = 'en';
render();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener(
    'load',
    () => void navigator.serviceWorker.register('/sw.js').catch(() => undefined),
  );
}
