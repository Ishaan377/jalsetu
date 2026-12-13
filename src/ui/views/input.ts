import { t } from '../../core/i18n.js';
import { LIMITS } from '../../core/request.js';
import { districtFromFix } from '../../core/geo.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import type { AppState } from '../state.js';
import { AI_FAILURES, ERROR_KEY } from './common.js';

export interface InputActions {
  onText(text: string): void;
  onPhoto(file: File): void;
  removePhoto(): void;
  toggleVoice(): void;
  removeVoice(): void;
  toggleLocation(on: boolean): void;
  setMode(mode: AppState['mode']): void;
  analyse(): void;
  checklist(): void;
  demo(id: string): void;
}

export interface DemoButton {
  id: string;
  label: string;
}

/** One-line status under the location switch: where the pin landed, or why there is none. */
export function locationStatus(s: AppState): HTMLElement | null {
  const L = s.lang;
  if (s.locStatus === 'locating') {
    return h('p', { class: 'loc-status', role: 'status' }, t('locating', L));
  }
  if (s.locStatus === 'denied') {
    return h('p', { class: 'loc-status', role: 'status' }, t('locationDenied', L));
  }
  if (!s.fix) return null;
  const d = districtFromFix(s.fix);
  const msg =
    d === 'yes'
      ? t('locationInside', L, { m: String(Math.round(s.fix.accuracyM)) })
      : d === 'no'
        ? t('locationOutside', L)
        : t('locationUnsure', L);
  return h('p', { class: `loc-status loc-${d}`, role: 'status' }, msg);
}

/** Opt-in location: a real switch, so it can be turned off again (which forgets the pin). */
export function locationSwitch(
  s: AppState,
  onToggle: (on: boolean) => void,
  id = 'loc-switch',
): HTMLElement {
  const L = s.lang;
  const on = s.locOn;
  return h(
    'div',
    { class: 'switch-row' },
    h('span', { class: 'switch-icon' }, icon('pin')),
    h(
      'span',
      { class: 'switch-text' },
      h('span', { class: 'switch-label', id: `${id}-label` }, t('shareLocation', L)),
      h('span', { class: 'switch-hint', id: `${id}-hint` }, t('shareLocationHint', L)),
    ),
    h(
      'button',
      {
        id,
        type: 'button',
        role: 'switch',
        class: 'switch',
        'aria-checked': on ? 'true' : 'false',
        'aria-labelledby': `${id}-label`,
        'aria-describedby': `${id}-hint`,
        onClick: () => onToggle(!on),
      },
      h('span', { class: 'switch-thumb', 'aria-hidden': 'true' }),
    ),
  );
}

/** Two-way segmented control used for "who is reporting". */
export function modeControl(
  s: AppState,
  setMode: (m: AppState['mode']) => void,
  name: string,
): HTMLElement {
  const L = s.lang;
  return h(
    'fieldset',
    { class: 'seg-field' },
    h('legend', {}, t('modeLegend', L)),
    h(
      'div',
      { class: 'seg' },
      ...(['on_site', 'remote'] as const).map((m) =>
        h(
          'label',
          { class: `seg-option${s.mode === m ? ' on' : ''}` },
          h('input', {
            id: `${name}-${m}`,
            type: 'radio',
            name,
            value: m,
            checked: s.mode === m,
            onChange: () => setMode(m),
          }),
          m === 'on_site' ? t('modeOnSite', L) : t('modeRemote', L),
        ),
      ),
    ),
  );
}

export function renderInput(s: AppState, a: InputActions, demos: DemoButton[]): HTMLElement {
  const L = s.lang;
  const recording = s.recordingSeconds !== null;
  const counter = h(
    'span',
    { id: 'char-count', class: 'counter', 'aria-live': 'off' },
    t('charCount', L, { n: String(s.text.length) }),
  );
  const textarea = h('textarea', {
    id: 'report-text',
    name: 'report',
    rows: 6,
    maxlength: LIMITS.textChars,
    placeholder: t('inputPlaceholder', L),
    'aria-describedby': 'report-hint char-count',
    value: s.text,
    onInput: (e: Event) => {
      const v = (e.target as HTMLTextAreaElement).value;
      counter.textContent = t('charCount', L, { n: String(v.length) });
      a.onText(v);
    },
  });

  const photo = s.image
    ? h(
        'div',
        { class: 'tile tile-filled' },
        h('img', { src: s.image.previewUrl, alt: t('photoAdded', L), class: 'thumb' }),
        h(
          'button',
          { type: 'button', class: 'link-btn', onClick: a.removePhoto },
          t('removePhoto', L),
        ),
      )
    : h(
        'label',
        { class: 'tile' },
        h('input', {
          type: 'file',
          accept: 'image/jpeg,image/png,image/webp',
          class: 'visually-hidden',
          onChange: (e: Event) => {
            const f = (e.target as HTMLInputElement).files?.[0];
            if (f) a.onPhoto(f);
          },
        }),
        icon('camera', 'icon tile-icon'),
        h('span', {}, t('addPhoto', L)),
      );

  const voice = s.audio
    ? h(
        'div',
        { class: 'tile tile-filled' },
        h(
          'span',
          { class: 'tile-note' },
          icon('mic'),
          t('voiceAdded', L, { s: String(Math.round(s.audio.durationMs / 1000)) }),
        ),
        h(
          'button',
          { type: 'button', class: 'link-btn', onClick: a.removeVoice },
          t('removeVoice', L),
        ),
      )
    : h(
        'button',
        {
          type: 'button',
          class: `tile${recording ? ' recording' : ''}`,
          'aria-pressed': recording ? 'true' : 'false',
          onClick: a.toggleVoice,
        },
        icon(recording ? 'stop' : 'mic', 'icon tile-icon'),
        h(
          'span',
          {},
          recording ? t('recording', L, { s: String(s.recordingSeconds) }) : t('recordVoice', L),
        ),
      );

  const errorMsg = s.error
    ? h(
        'div',
        { class: 'alert', role: 'alert' },
        h('p', {}, t(ERROR_KEY[s.error], L)),
        AI_FAILURES.has(s.error)
          ? h(
              'button',
              { type: 'button', class: 'btn btn-secondary', onClick: a.checklist },
              t('useChecklist', L),
            )
          : null,
      )
    : null;

  return h(
    'div',
    { class: 'input-view' },
    h(
      'form',
      {
        class: 'report-form',
        'aria-labelledby': 'input-h',
        onSubmit: (e: Event) => {
          e.preventDefault();
          a.analyse();
        },
      },
      h('h1', { id: 'input-h' }, h('label', { for: 'report-text' }, t('inputLabel', L))),
      h('p', { id: 'report-hint', class: 'lede' }, t('inputHint', L)),
      h('div', { class: 'field-box' }, textarea, counter),
      h('div', { class: 'tiles' }, photo, voice),
      locationSwitch(s, a.toggleLocation),
      locationStatus(s),
      s.fix ? h('div', { 'data-slot': 'map' }) : null,
      modeControl(s, a.setMode, 'mode'),
      errorMsg,
      h(
        'button',
        { type: 'submit', class: 'btn btn-primary btn-wide', disabled: recording },
        t('analyse', L),
        icon('arrow'),
      ),
      h(
        'button',
        { type: 'button', class: 'link-btn checklist-link', onClick: a.checklist },
        t('checklistInstead', L),
      ),
    ),
    demos.length
      ? h(
          'section',
          { class: 'demos', 'aria-labelledby': 'demos-h' },
          h('h2', { id: 'demos-h' }, t('demoTitle', L)),
          h(
            'ul',
            { class: 'demo-list' },
            ...demos.map((d) =>
              h(
                'li',
                {},
                h(
                  'button',
                  { type: 'button', class: 'demo-row', onClick: () => a.demo(d.id) },
                  h('span', {}, d.label),
                  icon('arrow'),
                ),
              ),
            ),
          ),
        )
      : null,
  );
}

export function renderAnalysing(s: AppState): HTMLElement {
  return h(
    'div',
    { class: 'analysing', role: 'status', 'aria-live': 'polite' },
    h('div', { class: 'spinner', 'aria-hidden': 'true' }),
    h('p', {}, t('analysing', s.lang)),
  );
}
