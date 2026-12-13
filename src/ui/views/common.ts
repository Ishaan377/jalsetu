import { t } from '../../core/i18n.js';
import type { StringKey } from '../../core/i18n.js';
import type { Lang } from '../../core/types.js';
import { h } from '../dom.js';
import type { AppState } from '../state.js';

export const ERROR_KEY: Record<NonNullable<AppState['error']>, StringKey> = {
  bad_request: 'errBadRequest',
  forbidden: 'errServer',
  too_large: 'errTooLarge',
  unsupported_media: 'errUnsupported',
  rate_limited: 'errRateLimited',
  ai_busy: 'errAiBusy',
  ai_timeout: 'errAiTimeout',
  ai_bad_output: 'errAiBadOutput',
  server_error: 'errServer',
  network: 'errNetwork',
  empty: 'emptyInput',
  mic: 'micDenied',
  voice_unsupported: 'voiceUnsupported',
};

/** Errors where the AI path failed and the checklist is the way forward. */
export const AI_FAILURES = new Set<AppState['error']>([
  'ai_busy',
  'ai_timeout',
  'ai_bad_output',
  'server_error',
  'network',
  'rate_limited',
]);

export function section(id: string, title: string, ...body: (Node | null | false)[]): HTMLElement {
  return h(
    'section',
    { class: 'card', 'aria-labelledby': `${id}-h` },
    h('h2', { id: `${id}-h` }, title),
    ...body,
  );
}

export function sourceLink(lang: Lang, url: string, name: string): HTMLElement {
  return h(
    'a',
    { class: 'source', href: url, target: '_blank', rel: 'noopener noreferrer' },
    `${t('source', lang)}: ${name}`,
  );
}

/** dd-mm-yyyy from yyyy-mm-dd, as printed for Indian readers. */
export function dmy(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}-${m}-${y}`;
}
