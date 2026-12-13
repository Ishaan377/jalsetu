import { t } from '../../core/i18n.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { smsUrl, whatsappUrl } from '../share.js';
import type { AppState, Derived } from '../state.js';
import { section } from './common.js';

export interface ReportActions {
  setCallback(v: string): void;
  editDraft(v: string): void;
  resetDraft(): void;
}

function download(text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const a = h('a', {
    href: url,
    download: `jalsetu-report-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.txt`,
  });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function copyButton(label: string, done: string, getText: () => string): HTMLButtonElement {
  const btn = h('button', { type: 'button', class: 'btn btn-secondary' }, label);
  btn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(getText());
      btn.textContent = done;
      setTimeout(() => (btn.textContent = label), 2000);
    } catch {
      /* clipboard blocked: the text stays selectable in the box */
    }
  });
  return btn;
}

export function renderReport(s: AppState, d: Derived, a: ReportActions): HTMLElement {
  const L = s.lang;
  const full = s.reportDraft ?? d.report.full;
  const area = h('textarea', {
    id: 'report-full',
    rows: 14,
    'aria-label': t('sectionReport', L),
    value: full,
    onInput: (e: Event) => a.editDraft((e.target as HTMLTextAreaElement).value),
  });
  const current = () =>
    (document.getElementById('report-full') as HTMLTextAreaElement | null)?.value ?? full;
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator;

  return section(
    'report',
    t('sectionReport', L),
    h('p', { class: 'note' }, t('shareWarning', L)),
    h(
      'label',
      { class: 'field' },
      h('span', {}, t('callbackLabel', L)),
      h('input', {
        id: 'callback',
        type: 'tel',
        inputmode: 'tel',
        maxlength: 20,
        value: s.callback,
        onChange: (e: Event) => a.setCallback((e.target as HTMLInputElement).value),
      }),
    ),
    area,
    s.reportDraft !== null
      ? h(
          'p',
          { class: 'muted small' },
          t('editedNote', L),
          ' ',
          h(
            'button',
            { type: 'button', class: 'btn-text', onClick: a.resetDraft },
            t('regenerate', L),
          ),
        )
      : null,
    h(
      'div',
      { class: 'share-row' },
      h(
        'a',
        {
          class: 'btn btn-share wa',
          href: whatsappUrl(full),
          // Build the link at tap time so edits (e.g. removed private details) are what gets shared.
          onClick: (e: Event) => {
            (e.currentTarget as HTMLAnchorElement).href = whatsappUrl(current());
          },
          target: '_blank',
          rel: 'noopener noreferrer',
        },
        icon('message'),
        t('shareWhatsApp', L),
      ),
      h(
        'a',
        { class: 'btn btn-secondary', href: smsUrl(d.report.short, navigator.userAgent) },
        icon('message'),
        t('shareSms', L),
      ),
      canShare
        ? h(
            'button',
            {
              type: 'button',
              class: 'btn btn-secondary',
              onClick: () =>
                void navigator.share({ title: 'JalSetu', text: current() }).catch(() => undefined),
            },
            icon('share'),
            t('shareNative', L),
          )
        : null,
      copyButton(t('copy', L), t('copied', L), current),
      h(
        'button',
        { type: 'button', class: 'btn btn-secondary', onClick: () => download(current()) },
        icon('download'),
        t('download', L),
      ),
    ),
    h('h3', {}, t('shortVersion', L)),
    h('p', { class: 'short', id: 'report-short' }, d.report.short),
  );
}
