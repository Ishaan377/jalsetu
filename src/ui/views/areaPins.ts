import { at } from '../../core/areaText.js';
import type { Bi, Lang } from '../../core/types.js';
import { h } from '../dom.js';
import { distanceM, type MapReport, type ReportKind, type Status } from '../../core/area.js';
import type { MarkerContent } from '../areaMap.js';

export const KIND_LABEL: Record<ReportKind, Bi> = {
  flood: { en: 'Flooding', hi: 'बाढ़' },
  waterlogging: { en: 'Waterlogging', hi: 'जलजमाव' },
  road_blocked: { en: 'Road blocked', hi: 'सड़क बंद' },
  power: { en: 'Electricity danger', hi: 'बिजली का ख़तरा' },
  rescue: { en: 'People need help', hi: 'लोगों को मदद चाहिए' },
  other: { en: 'Other', hi: 'अन्य' },
};

function ago(t: number, now: number, lang: Lang) {
  const m = Math.max(0, Math.floor((now - t) / 60000));
  if (m < 1) return at('justNow', lang);
  if (m < 60) return at('ago', lang, { n: m });
  return m < 1440
    ? at('hoursAgo', lang, { n: Math.floor(m / 60) })
    : at('daysAgo', lang, { n: Math.floor(m / 1440) });
}
export function markerContent(
  r: MapReport,
  s: Status,
  lang: Lang,
  now: () => number,
  youPos: () => { lat: number; lng: number } | null,
): MarkerContent {
  const type = r.origin === 'resident' ? s : r.origin;
  const mark = { verified: '✓', unconfirmed: '?', official: '★', news: 'N' }[type];
  const status = at(type, lang);
  return {
    badge: h('span', { class: 'rb rb-' + type, 'aria-hidden': 'true' }, mark),
    label: r.text[lang] + ', ' + status,
    card: () => {
      const l = lang,
        user = youPos();
      const m = user ? distanceM(user, r) : null;
      const count = r.reporters ?? 1;
      return h(
        'div',
        { class: 'rcard' },
        h('span', { class: 'chip chip-' + type }, status),
        h('p', { class: 'rcard-text' }, h('strong', {}, r.text[l] || KIND_LABEL[r.kind][l])),
        r.photo
          ? h('img', {
              src: r.photo,
              alt: at('photoOf', l),
              class: 'rcard-img',
              width: 240,
              height: 150,
            })
          : null,
        h(
          'p',
          { class: 'rcard-meta' },
          ago(r.at, now(), lang),
          m !== null
            ? ' · ' +
                (m < 1000
                  ? at('metres', l, { m: Math.round(m) })
                  : at('distance', l, { km: (m / 1000).toFixed(1) }))
            : '',
        ),
        h(
          'p',
          { class: 'rcard-meta' },
          r.origin === 'resident'
            ? at(count === 1 ? 'onePerson' : 'reporters', l, { n: count })
            : r.sourceName,
          r.mine ? ' · ' + at('mine', l) : '',
        ),
        r.link
          ? h(
              'p',
              { class: 'rcard-meta' },
              at('approx', l),
              ' · ',
              h(
                'a',
                { href: r.link, target: '_blank', rel: 'noopener noreferrer' },
                at('article', l),
              ),
            )
          : null,
      );
    },
  };
}

export function legend(lang: Lang, sim: boolean, hasPosition: boolean) {
  const item = (cls: string, mark: string, text: string) =>
    h('li', {}, h('span', { class: 'lg ' + cls, 'aria-hidden': 'true' }, mark), text);
  return h(
    'ul',
    { class: 'legend', 'aria-label': at('legend', lang) },
    item('rb rb-verified', '✓', at('lgVerified', lang)),
    sim ? item('rb rb-unconfirmed', '?', at('lgUnconfirmed', lang)) : null,
    item('lg-zone', '', at('lgZone', lang)),
    sim ? item('rb rb-official', '★', at('lgOfficial', lang)) : null,
    item('rb rb-news', 'N', at('lgNews', lang)),
    sim ? item('spin', '+', at('lgSpot', lang)) : null,
    hasPosition ? item('you', '', at('lgYou', lang)) : null,
  );
}
