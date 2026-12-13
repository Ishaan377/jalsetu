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
  locate(): void;
  setMode(mode: AppState['mode']): void;
  analyse(): void;
  checklist(): void;
  demo(id: string): void;
}

export interface DemoButton {
  id: string;
  label: string;
}

export function locationStatus(s: AppState): HTMLElement | null {
  const L = s.lang;
  if (s.locStatus === 'locating')
    return h('p', { class: 'muted', role: 'status' }, t('locating', L));
  if (s.locStatus === 'denied')
    return h('p', { class: 'muted', role: 'status' }, t('locationDenied', L));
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

export function renderInput(s: AppState, a: InputActions, demos: DemoButton[]): HTMLElement {
  const L = s.lang;
  const recording = s.recordingSeconds !== null;
  const counter = h(
    'span',
    { id: 'char-count', class: 'muted', 'aria-live': 'off' },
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
        { class: 'attachment' },
        h('img', { src: s.image.previewUrl, alt: t('photoAdded', L), class: 'thumb' }),
        h(
          'button',
          { type: 'button', class: 'btn-text', onClick: a.removePhoto },
          t('removePhoto', L),
        ),
      )
    : h(
        'label',
        { class: 'btn btn-secondary file-btn' },
        h('input', {
          type: 'file',
          accept: 'image/jpeg,image/png,image/webp',
          class: 'visually-hidden',
          onChange: (e: Event) => {
            const f = (e.target as HTMLInputElement).files?.[0];
            if (f) a.onPhoto(f);
          },
        }),
        icon('camera'),
        t('addPhoto', L),
      );

  const voice = s.audio
    ? h(
        'div',
        { class: 'attachment' },
        h(
          'span',
          { class: 'with-icon' },
          icon('mic'),
          t('voiceAdded', L, { s: String(Math.round(s.audio.durationMs / 1000)) }),
        ),
        h(
          'button',
          { type: 'button', class: 'btn-text', onClick: a.removeVoice },
          t('removeVoice', L),
        ),
      )
    : h(
        'button',
        {
          type: 'button',
          class: `btn btn-secondary${recording ? ' recording' : ''}`,
          'aria-pressed': recording ? 'true' : 'false',
          onClick: a.toggleVoice,
        },
        icon(recording ? 'stop' : 'mic'),
        recording ? t('recording', L, { s: String(s.recordingSeconds) }) : t('recordVoice', L),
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
    'form',
    {
      class: 'card input-card',
      'aria-labelledby': 'input-h',
      onSubmit: (e: Event) => {
        e.preventDefault();
        a.analyse();
      },
    },
    h('h2', { id: 'input-h' }, h('label', { for: 'report-text' }, t('inputLabel', L))),
    h('p', { id: 'report-hint', class: 'muted' }, t('inputHint', L)),
    textarea,
    h('div', { class: 'row space' }, counter),
    h(
      'div',
      { class: 'media-row' },
      photo,
      voice,
      h(
        'button',
        { type: 'button', class: 'btn btn-secondary', onClick: a.locate },
        icon('pin'),
        t('useLocation', L),
      ),
    ),
    locationStatus(s),
    s.fix ? h('div', { 'data-slot': 'map' }) : null,
    h(
      'fieldset',
      { class: 'mode' },
      h('legend', {}, t('modeLegend', L)),
      ...(['on_site', 'remote'] as const).map((m) =>
        h(
          'label',
          { class: 'radio' },
          h('input', {
            id: `mode-${m}`,
            type: 'radio',
            name: 'mode',
            value: m,
            checked: s.mode === m,
            onChange: () => a.setMode(m),
          }),
          m === 'on_site' ? t('modeOnSite', L) : t('modeRemote', L),
        ),
      ),
    ),
    errorMsg,
    h(
      'button',
      { type: 'submit', class: 'btn btn-primary btn-wide', disabled: recording },
      t('analyse', L),
    ),
    h(
      'button',
      { type: 'button', class: 'btn-text checklist-link', onClick: a.checklist },
      t('checklistInstead', L),
    ),
    demos.length
      ? h(
          'div',
          { class: 'demos' },
          h('h3', {}, t('demoTitle', L)),
          h(
            'div',
            { class: 'chips' },
            ...demos.map((d) =>
              h('button', { type: 'button', class: 'chip', onClick: () => a.demo(d.id) }, d.label),
            ),
          ),
        )
      : null,
  );
}

export function renderAnalysing(s: AppState): HTMLElement {
  return h(
    'div',
    { class: 'card analysing', role: 'status', 'aria-live': 'polite' },
    h('div', { class: 'spinner', 'aria-hidden': 'true' }),
    h('p', {}, t('analysing', s.lang)),
  );
}
