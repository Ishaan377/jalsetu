import { at } from '../../core/areaText.js';
import type { Bi, Lang } from '../../core/types.js';
import { h } from '../dom.js';
import { REGIONS } from '../../core/regions.js';
import { stateName } from '../../core/states.js';
import { icon } from '../icons.js';
import { myReports, type MyReport } from '../myReports.js';
import { KIND_LABEL } from './areaPins.js';
import { LIVE_WINDOW_MS } from '../../core/live.js';
import type { OfficialAlert } from '../../server/alerts.js';

export interface Notice {
  title: Bi;
  body: Bi;
  urgent: boolean;
  at: number;
}

interface Bulletin {
  sim: boolean;
  state: string | null;
  noticeLog: Notice[];
  alerts: OfficialAlert[];
  alertsState: 'loading' | 'error' | 'ok';
}

function when(t: number | null, lang: Lang) {
  if (t === null) return '';
  const d = new Date(t);
  return d.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

const safeAlertLink = (l: string | null) => {
  if (!l) return null;
  try {
    const u = new URL(l);
    return u.protocol === 'https:' && u.hostname === 'sachet.ndma.gov.in' ? u.href : null;
  } catch {
    return null;
  }
};

/** One list entry for an announcement, official or sample. */
function annItem(
  lang: Lang,
  a: {
    title: string;
    body: string;
    source: string;
    at: number | null;
    urgent: boolean;
    link?: string | null;
  },
) {
  const link = safeAlertLink(a.link ?? null);
  return h(
    'li',
    { class: `ann${a.urgent ? ' ann-urgent' : ''}` },
    h(
      'p',
      { class: 'ann-top' },
      h('span', { class: 'chip chip-official' }, '★ ', at('official', lang)),
      a.urgent ? h('span', { class: 'chip chip-urgent' }, at('annUrgent', lang)) : null,
      h('span', { class: 'ann-time' }, when(a.at, lang)),
    ),
    h('p', { class: 'ann-title' }, a.title),
    a.body && a.body !== a.title ? h('p', { class: 'ann-body' }, a.body) : null,
    h(
      'p',
      { class: 'ann-src' },
      a.source,
      link ? ' · ' : '',
      link
        ? h('a', { href: link, target: '_blank', rel: 'noopener noreferrer' }, at('annOpen', lang))
        : null,
    ),
  );
}

export function annList(
  lang: Lang,
  { sim, state, noticeLog, alerts, alertsState }: Bulletin,
  limit?: number,
): Node[] {
  if (sim) {
    const items = noticeLog.slice(0, limit ?? noticeLog.length);
    if (!items.length) {
      return [
        h(
          'p',
          { class: 'small muted' },
          at('annEmpty', lang, { region: REGIONS.patna.name[lang] }),
        ),
      ];
    }
    return [
      h(
        'ul',
        { class: 'ann-list' },
        ...items.map((n) =>
          annItem(lang, {
            title: n.title[lang],
            body: n.body[lang],
            source: at('simFrom', lang),
            at: n.at,
            urgent: n.urgent,
          }),
        ),
      ),
    ];
  }
  if (alertsState === 'loading') {
    return [h('p', { class: 'small muted', role: 'status' }, at('annLoading', lang))];
  }
  if (alertsState === 'error') {
    return [
      h(
        'p',
        { class: 'note warn small' },
        at('annError', lang),
        ' ',
        h(
          'a',
          { href: 'https://sachet.ndma.gov.in/', target: '_blank', rel: 'noopener noreferrer' },
          at('noticeFeed', lang),
        ),
      ),
    ];
  }
  const items = alerts.slice(0, limit);
  const parts: Node[] = [];
  if (!items.length) {
    parts.push(
      h('p', { class: 'small muted' }, at('annEmpty', lang, { region: stateName(state, lang) })),
    );
  } else {
    parts.push(
      h(
        'ul',
        { class: 'ann-list' },
        ...items.map((a) =>
          annItem(
            lang,
            lang === 'hi' && a.titleHi ? { ...a, title: a.titleHi, body: a.bodyHi || '' } : a,
          ),
        ),
      ),
    );
  }
  parts.push(
    h(
      'p',
      { class: 'ann-note' },
      h(
        'a',
        { href: 'https://sachet.ndma.gov.in/', target: '_blank', rel: 'noopener noreferrer' },
        at('annSource', lang),
      ),
    ),
  );
  return parts;
}

export function renderAnnouncements(lang: Lang, bulletin: Bulletin, openAll: () => void) {
  const { sim, noticeLog, alerts } = bulletin;
  const count = sim ? noticeLog.length : alerts.length;
  const urgent = sim ? noticeLog.some((n) => n.urgent) : alerts.some((a) => a.urgent);
  return h(
    'aside',
    { class: `ann-panel${urgent ? ' ann-panel-urgent' : ''}`, 'aria-labelledby': 'ann-title' },
    h(
      'h3',
      { id: 'ann-title', class: 'ann-head' },
      icon('bell'),
      sim ? at('annSim', lang) : at('announcements', lang),
      count ? h('span', { class: 'ann-count' }, String(count)) : null,
    ),
    ...annList(lang, bulletin, 2),
    count > 2
      ? h('button', { type: 'button', class: 'btn-text', onClick: openAll }, at('annAll', lang))
      : null,
  );
}

// ---------- menu (side panel) ----------

function stateText(m: MyReport, lang: Lang): string {
  if (Date.now() - m.at > LIVE_WINDOW_MS) return at('mrExpired', lang);
  if (m.state === 'local') return at('mrLocal', lang);
  if (m.state === 'failed') return at('mrFailed', lang);
  if (m.state === 'sending') return '…';

  return m.status === 'verified' ? at('mrVerified', lang) : at('mrWaiting', lang);
}

export function myReportsList(lang: Lang): Node[] {
  const items = myReports.list();
  if (!items.length) return [h('p', { class: 'small muted' }, at('myReportsEmpty', lang))];
  return [
    h(
      'ul',
      { class: 'mr-list' },
      ...items.map((m) =>
        h(
          'li',
          { class: `mr mr-${m.state === 'sent' ? (m.status ?? 'unconfirmed') : m.state}` },
          h(
            'p',
            { class: 'ann-top' },
            h('strong', {}, KIND_LABEL[m.kind][lang]),
            m.state === 'sent' && m.status === 'verified' && Date.now() - m.at <= LIVE_WINDOW_MS
              ? h('span', { class: 'chip chip-verified' }, '✓ ', at('verified', lang))
              : h('span', { class: 'chip chip-unconfirmed' }, '? ', at('unconfirmed', lang)),
            h('span', { class: 'ann-time' }, when(m.at, lang)),
          ),
          m.text ? h('p', { class: 'ann-body' }, m.text) : null,
          m.photo
            ? h('img', {
                src: m.photo,
                alt: at('photoOf', lang),
                class: 'rcard-img',
                width: 240,
                height: 150,
              })
            : null,
          h(
            'p',
            { class: 'ann-src' },
            (m.region ? REGIONS[m.region].name[lang] + ' · ' : '') + stateText(m, lang),
          ),
          Date.now() - m.at <= LIVE_WINDOW_MS &&
            (m.state === 'failed' || (m.state === 'local' && m.region))
            ? h(
                'button',
                {
                  type: 'button',
                  class: 'btn btn-secondary btn-sm',
                  onClick: () => void myReports.send(m.id),
                },
                at('mrRetry', lang),
              )
            : null,
        ),
      ),
    ),
    h(
      'button',
      { type: 'button', class: 'btn-text', onClick: () => myReports.clear() },
      at('mrClear', lang),
    ),
  ];
}
