import { t } from '../../core/i18n.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { telHref } from '../share.js';
import type { AppState, Derived } from '../state.js';
import { dmy, section } from './common.js';

export function renderContacts(
  s: AppState,
  d: Derived,
  speakBtn: (text: string) => HTMLElement | null,
): HTMLElement {
  const L = s.lang;
  const { entries, note } = d.resources;
  return section(
    'contacts',
    t('sectionContacts', L),
    note === 'confirm_location' ? h('p', { class: 'note' }, t('noteConfirmLocation', L)) : null,
    note === 'outside_area' ? h('p', { class: 'note warn' }, t('noteOutsideArea', L)) : null,
    h(
      'ul',
      { class: 'contacts' },
      ...entries.map((e) =>
        h(
          'li',
          { class: `contact${e.tags.includes('emergency') ? ' emergency' : ''}` },
          h('div', { class: 'contact-name' }, L === 'hi' ? e.name_hi : e.name_en),
          h(
            'a',
            {
              class: 'btn btn-call',
              href: telHref(e.phone),
              'aria-label': `${t('callNow', L)} ${L === 'hi' ? e.name_hi : e.name_en} ${e.phone}`,
            },
            icon('phone'),
            h('span', { class: 'num' }, e.phone),
          ),
          e.phone_alt ? h('div', { class: 'muted small' }, e.phone_alt) : null,
          h(
            'div',
            { class: 'provenance small' },
            h(
              'a',
              { href: e.source_url, target: '_blank', rel: 'noopener noreferrer' },
              t('source', L),
            ),
            ' · ',
            e.source_last_updated
              ? t('pageUpdated', L, { date: dmy(e.source_last_updated) }) + ' · '
              : '',
            t('checkedByUs', L, { date: dmy(e.verified_on) }),
          ),
        ),
      ),
    ),
    h(
      'details',
      { class: 'call-script' },
      h('summary', {}, t('callScriptTitle', L)),
      h('p', { id: 'call-script-text' }, d.callScript),
      speakBtn(d.callScript),
    ),
  );
}
