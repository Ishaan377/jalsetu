import './styles.css';
import { rainUrl, summariseRain } from './core/conditions.js';
import { t } from './core/i18n.js';
import { emptyRecord } from './core/schema.js';
import { selectQuestions } from './core/questions.js';
import { applyOverrides } from './core/overrides.js';
import { districtFromFix } from './core/geo.js';
import { baseMime } from './core/request.js';
import type { AnalyzeRequest, AudioMime } from './core/request.js';
import type { GeoFix, Lang } from './core/types.js';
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
import type { AppState, Derived } from './ui/state.js';
import { at } from './core/areaText.js';
import type { ReportKind } from './core/area.js';
import { createAreaTab } from './ui/views/area.js';
import { myReports } from './ui/myReports.js';
import { modeControl, renderAnalysing, renderInput } from './ui/views/input.js';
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
const newMapHost = () => h('div', { class: 'map', id: 'map' });
let mapHost = newMapHost();
let pinMap: PinMap | null = null;
let voice: VoiceHandle | null = null;
let rainKey = '';
let textTimer: ReturnType<typeof setTimeout> | undefined;

// ---------- actions ----------

function setLang(lang: Lang) {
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
  store.set({ rain: null }, { render: false });
  try {
    const res = await fetch(rainUrl(fix.lat, fix.lng), { signal: AbortSignal.timeout(8000) });
    const rain = summariseRain(await res.json(), new Date());
    if (key === rainKey) store.set({ rain });
  } catch {
    /* forecast is optional */
  }
}

function setFix(fix: GeoFix) {
  store.set({ fix, locStatus: 'done' });
  void loadRain(fix);
}

/** Location is opt-in and can be switched off again: off forgets the pin, map and forecast. */
async function toggleLocation(on: boolean) {
  if (!on) {
    pinMap?.destroy();
    pinMap = null;
    mapHost = newMapHost();
    rainKey = '';
    store.set({ locOn: false, fix: null, locStatus: 'idle', rain: null });
    return;
  }
  store.set({ locOn: true, locStatus: 'locating' });
  const fix = await getFix();
  if (!store.get().locOn) return; // switched off while waiting
  if (!fix) return store.set({ locOn: false, locStatus: 'denied' });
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
  mapToken = result.mapToken;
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
  mapToken = null;
  addedId = null;
  addedNote = null;
  const s = store.get();
  store.set({
    ...initialState(),
    lang: s.lang,
    online: s.online,
    fix: s.fix,
    locOn: s.locOn,
    locStatus: s.locStatus,
    rain: s.rain,
    tab: s.tab,
  });
}

// ---------- My area tab ----------

const area = createAreaTab({
  lang: () => store.get().lang,
  openReport: () => setTab('report'),
});
let addedId: string | null = null;
let addedNote: 'sentShared' | 'sentLocal' | 'sentFailed' | null = null;
/** Server stamp for the current report's pin title (null for demo, checklist or non-genuine). */
let mapToken: string | null = null;

function setTab(tab: 'area' | 'report') {
  if (tab === store.get().tab) return;
  if (tab === 'report') area.hide();
  store.set({ tab });
  window.scrollTo({ top: 0 });
}

function kindFor(d: Derived): ReportKind {
  const hz = d.record.hazards;
  if (d.urgency.level === 'critical' && (hz.includes('flood') || hz.includes('waterlogging'))) {
    return 'rescue';
  }
  if (hz.includes('flood')) return 'flood';
  if (hz.includes('waterlogging')) return 'waterlogging';
  if (hz.includes('electrical')) return 'power';
  if (hz.includes('road_accident')) return 'road_blocked';
  return 'other';
}

function addToMap(d: Derived) {
  const s = store.get();
  if (
    !s.fix ||
    s.demo ||
    !d.record.is_genuine ||
    addedId === 'sending' ||
    myReports.list().some((r) => r.id === addedId)
  ) {
    return;
  }
  const summary = (d.record.summary || s.text).slice(0, 240);
  const t = d.record.map_title;
  const title = mapToken && t.en && t.hi ? { title: t, token: mapToken } : {};
  addedId = 'sending';
  render();
  void myReports
    .add({
      lat: s.fix.lat,
      lng: s.fix.lng,
      kind: kindFor(d),
      severity: d.urgency.level === 'critical' ? 3 : d.urgency.level === 'high' ? 2 : 1,
      text: summary,
      ...title,
      ...(s.image ? { photo: s.image.previewUrl } : {}),
    })
    .then((m) => {
      if (store.get().base !== s.base) return;
      addedId = m?.id ?? null;
      addedNote =
        m?.state === 'sent' ? 'sentShared' : m?.state === 'failed' ? 'sentFailed' : 'sentLocal';
      render();
    });
}

function renderAddToMap(d: Derived) {
  const s = store.get();
  const L = s.lang;
  const added = myReports.list().find((r) => r.id === addedId);
  return h(
    'section',
    { class: 'card add-map' },
    h('h2', {}, at('addToMap', L)),
    d.record.is_genuine && !added
      ? h('p', { class: 'small muted' }, at(s.fix ? 'addToMapHint' : 'addNeedsLocation', L))
      : null,
    !added && d.record.is_genuine && s.fix && mapToken
      ? h('p', { class: 'pin-preview' }, icon('pin'), d.record.map_title[L])
      : null,
    !d.record.is_genuine
      ? h(
          'p',
          { class: 'note warn', role: 'status' },
          at('notGenuine', L, { why: d.record.not_genuine_reason ?? '' }),
        )
      : added
        ? h(
            'p',
            { class: 'note ok', role: 'status' },
            at(addedNote ?? 'addedToMap', L),
            ' ',
            h(
              'button',
              {
                type: 'button',
                class: 'btn-text',
                onClick: () => {
                  setTab('area');
                  area.focusMine(added, addedNote ?? 'sentLocal');
                },
              },
              at('viewMap', L),
            ),
          )
        : s.fix
          ? h(
              'button',
              {
                type: 'button',
                class: 'btn btn-secondary',
                onClick: () => addToMap(d),
                disabled: addedId === 'sending',
              },
              at('addToMap', L),
            )
          : null,
  );
}

function tabs() {
  const L = store.get().lang;
  const cur = store.get().tab;
  const tab = (id: 'area' | 'report', label: string) =>
    h(
      'button',
      {
        type: 'button',
        role: 'tab',
        id: `tab-${id}`,
        class: 'tab',
        'aria-selected': cur === id ? 'true' : 'false',
        'aria-controls': 'main',
        tabindex: cur === id ? 0 : -1,
        onClick: () => setTab(id),
        onKeydown: (e: Event) => {
          const k = (e as KeyboardEvent).key;
          if (k === 'ArrowLeft' || k === 'ArrowRight') {
            const next = id === 'area' ? 'report' : 'area';
            setTab(next);
            requestAnimationFrame(() => document.getElementById(`tab-${next}`)?.focus());
          }
        },
      },
      icon(id === 'area' ? 'map' : 'report'),
      label,
    );
  return h(
    'nav',
    { class: 'tabs', role: 'tablist', 'aria-label': at('tabsLabel', L) },
    tab('area', at('tabArea', L)),
    tab('report', at('tabReport', L)),
  );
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
    { class: 'masthead' },
    h(
      'div',
      { class: 'masthead-inner' },
      h(
        'div',
        { class: 'brand' },
        icon('wave', 'logo'),
        h(
          'span',
          { class: 'brand-text' },
          h('span', { class: 'brand-name', lang: 'en' }, 'JalSetu'),
          h('span', { class: 'brand-hi', lang: 'hi' }, 'जलसेतु'),
          h('span', { class: 'brand-sub' }, t('tagline', L)),
        ),
      ),
      tabs(),
      h(
        'div',
        { class: 'top-actions' },
        h(
          'button',
          {
            type: 'button',
            class: 'lang menu-btn',
            'aria-haspopup': 'dialog',
            'aria-label': at('menu', L),
            id: 'menu-button',
            onClick: () => area.openMenu(),
          },
          h('span', { class: 'menu-icon', 'aria-hidden': 'true' }),
          h('span', { class: 'menu-text' }, at('menu', L)),
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'lang',
            lang: L === 'en' ? 'hi' : 'en',
            'aria-label': `${t('langToggle', L)} · ${t('langToggleLabel', L)}`,
            onClick: () => setLang(L === 'en' ? 'hi' : 'en'),
          },
          t('langToggle', L),
        ),
        h(
          'a',
          { class: 'btn btn-112', href: 'tel:112' },
          icon('phone'),
          h('span', {}, t('call112', L)),
        ),
      ),
    ),
    h(
      'p',
      { class: 'notice' },
      h('span', { class: 'notice-inner' }, icon('alert'), t('notOfficial', L)),
    ),
  );
}

function inputView(s: AppState): HTMLElement {
  return renderInput(
    s,
    {
      onText: (text) =>
        store.set({ text, error: s.error === 'empty' ? null : s.error }, { render: false }),
      onPhoto: (f) => void onPhoto(f),
      removePhoto: () => store.set({ image: null }),
      toggleVoice: () => void toggleVoice(),
      removeVoice: () => store.set({ audio: null }),
      toggleLocation: (on) => void toggleLocation(on),
      setMode: (mode) => store.set({ mode, modeTouched: true }),
      analyse: () => void runAnalysis(),
      checklist: openChecklist,
      demo: loadDemo,
    },
    DEMOS.map((d) => ({ id: d.id, label: d.label[s.lang] })),
  );
}

/** Banner shown above a recorded demo so it is never mistaken for a live report. */
function demoBanner(s: AppState): HTMLElement | null {
  const L = s.lang;
  if (!s.demo) return null;
  return h(
    'div',
    { class: 'note demo-banner', role: 'note' },
    h('p', {}, t('demoBanner', L, { date: s.demo.recordedOn })),
    h('p', { class: 'demo-input' }, s.demo.note ? `${s.demo.note[L]}: ` : '', '“', s.text, '”'),
    s.demo.imageUrl
      ? h('img', {
          src: s.demo.imageUrl,
          alt: t('demoImageAlt', L),
          class: 'demo-img',
          width: 360,
          height: 300,
        })
      : null,
  );
}

function updateAnswers(patch: AppState['answers'], opts?: { render: false }) {
  store.set({ answers: { ...store.get().answers, ...patch } }, opts);
}

/** Every card of the result screen, top to bottom. */
function resultView(s: AppState, d: Derived): (Node | null)[] {
  const L = s.lang;
  return [
    h(
      'div',
      { class: 'result-top' },
      h(
        'button',
        { type: 'button', class: 'back-link', onClick: newReport },
        icon('back'),
        t('newReport', L),
      ),
      modeControl(s, (mode) => store.set({ mode, modeTouched: true }), 'mode-r'),
    ),
    demoBanner(s),
    renderUrgency(s, d),
    renderContacts(s, d, speakButton),
    renderSteps(s, d, speakButton),
    renderQuestions(s, d.questions, {
      answer: (patch) => updateAnswers(patch),
      answerText: (patch) => {
        updateAnswers(patch, { render: false });
        clearTimeout(textTimer);
        textTimer = setTimeout(render, 700);
      },
      toggleLocation: (on) => void toggleLocation(on),
    }),
    s.fix ? h('div', { 'data-slot': 'map', class: 'card map-card' }) : null,
    s.demo ? null : renderAddToMap(d),
    s.checklist ? null : renderUnderstood(s, d),
    renderConditions(s, d),
    renderReport(s, d, {
      setCallback: (callback) => store.set({ callback }),
      editDraft: (v) => store.set({ reportDraft: v }, { render: false }),
      resetDraft: () => store.set({ reportDraft: null }),
    }),
  ];
}

/** What goes inside <main> for the current tab and view. */
function mainContent(s: AppState): (Node | null)[] {
  const offline = s.online
    ? null
    : h('p', { class: 'note warn', role: 'status' }, t('offline', s.lang));
  if (s.tab === 'area') return [offline, area.el];
  if (s.view === 'analysing') return [offline, renderAnalysing(s)];
  if (s.view === 'input') return [offline, inputView(s)];
  const d = s.view === 'result' ? derive(s) : null;
  return d ? [offline, ...resultView(s, d)] : [offline];
}

function footer(L: Lang): HTMLElement {
  return h(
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
  );
}

/** Put the shared pin map into its slot; the map module loads only the first time. */
function mountPinMap(s: AppState) {
  const slot = app.querySelector('[data-slot="map"]');
  if (!slot || !s.fix) return;
  slot.replaceWith(mapHost);
  if (pinMap) {
    requestAnimationFrame(() => pinMap?.refresh());
    return;
  }
  void import('./ui/map.js').then(({ openMap }) =>
    openMap(mapHost, s.fix, (fix) => setFix(fix), t('adjustPin', s.lang)).then((m) => (pinMap = m)),
  );
}

function render() {
  const s = store.get();
  const focus = captureFocus();
  const onArea = s.tab === 'area';
  app.classList.toggle('is-area', onArea);
  app.replaceChildren(
    h('a', { class: 'skip-link', href: '#main' }, t('skipToMain', s.lang)),
    h('div', { class: 'topbar' }, header()),
    h(
      'main',
      { id: 'main', tabindex: -1, role: 'tabpanel', 'aria-labelledby': `tab-${s.tab}` },
      ...mainContent(s),
    ),
    footer(s.lang),
  );
  mountPinMap(s);
  if (onArea) area.show();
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
