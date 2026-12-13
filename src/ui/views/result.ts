import { HAZARDS } from '../../core/hazards.js';
import { t } from '../../core/i18n.js';
import type { StringKey } from '../../core/i18n.js';
import {
  DISCLAIMER,
  FLAG_LABEL,
  LEVEL_LABEL,
  MISSING_LABEL,
  SOURCE_LABEL,
  VULNERABLE_LABEL,
} from '../../core/labels.js';
import { FLAG_NAMES } from '../../core/types.js';
import type { Source, Step } from '../../core/types.js';
import type { RainCategory } from '../../core/conditions.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import type { AppState, Derived } from '../state.js';
import { section, sourceLink } from './common.js';

const SRC_KEY: Record<Source, StringKey> = {
  reported: 'srcReported',
  forwarded: 'srcForwarded',
  observed: 'srcObserved',
  confirmed: 'srcConfirmed',
};

export function renderUnderstood(s: AppState, d: Derived): HTMLElement {
  const L = s.lang;
  const r = d.record;
  const groups: Record<Source | 'missing', string[]> = {
    reported: [],
    forwarded: [],
    observed: [],
    confirmed: [],
    missing: [],
  };

  const place = [r.location.locality_or_block, r.location.text, r.location.landmark]
    .filter(Boolean)
    .join(', ');
  if (place) groups[r.location.source ?? 'reported'].push(place);
  const people = [r.people.count_text, ...r.people.vulnerable.map((v) => VULNERABLE_LABEL[v][L])]
    .filter(Boolean)
    .join(', ');
  if (people) groups[r.people.source ?? 'reported'].push(people);
  for (const f of FLAG_NAMES) {
    const flag = r.flags[f];
    if (flag.value === 'unknown' || !flag.source) continue;
    const ev = flag.evidence ? ` — “${flag.evidence}”` : '';
    groups[flag.source].push(
      `${FLAG_LABEL[f][L]}: ${flag.value === 'yes' ? t('yes', L) : t('no', L)}${ev}`,
    );
  }
  groups.forwarded.push(...r.forwarded_claims);
  groups.observed.push(...r.image_observations);
  const critical = new Set(r.hazards.flatMap((hz) => HAZARDS[hz].criticalFlags));
  for (const f of critical)
    if (r.flags[f].value === 'unknown') groups.missing.push(FLAG_LABEL[f][L]);
  for (const m of r.missing) groups.missing.push(MISSING_LABEL[m][L]);

  const order: (Source | 'missing')[] = [
    'reported',
    'confirmed',
    'forwarded',
    'observed',
    'missing',
  ];
  return section(
    'understood',
    t('sectionUnderstood', L),
    s.demo ? null : h('p', { class: 'ai-note' }, t('aiLabel', L)),
    h(
      'div',
      { class: 'chips static' },
      ...r.hazards.map((hz) => h('span', { class: 'tag' }, HAZARDS[hz].label[L])),
    ),
    r.summary ? h('p', { class: 'summary' }, r.summary) : null,
    ...order
      .filter((k) => groups[k].length > 0)
      .map((k) =>
        h(
          'div',
          { class: `facts facts-${k}` },
          h('h3', {}, k === 'missing' ? t('srcMissing', L) : t(SRC_KEY[k], L)),
          h('ul', {}, ...[...new Set(groups[k])].map((x) => h('li', {}, x))),
        ),
      ),
  );
}

export function renderUrgency(s: AppState, d: Derived): HTMLElement {
  const L = s.lang;
  const u = d.urgency;
  return section(
    'urgency',
    t('sectionUrgency', L),
    h('p', { class: `level level-${u.level}` }, LEVEL_LABEL[u.level][L]),
    h(
      'ul',
      { class: 'reasons' },
      ...u.reasons.map((x) =>
        h(
          'li',
          {},
          x.text[L],
          x.source
            ? h('span', { class: `src src-${x.source}` }, ` · ${SOURCE_LABEL[x.source][L]}`)
            : null,
        ),
      ),
    ),
    u.provisional ? h('p', { class: 'note' }, t('provisionalNote', L)) : null,
    u.forwardedOnly ? h('p', { class: 'note warn' }, t('forwardedNote', L)) : null,
    h('p', { class: 'disclaimer' }, DISCLAIMER[L]),
  );
}

/** Steps the reporter does themselves; in remote mode everything else is prefixed "Tell them:". */
/** Steps shown before the "more" expander: enough to act on, short enough to read under stress. */
export const VISIBLE_STEPS = 6;

const SELF_STEP =
  /^(call_|report_|relay_|tell_|child_helpline|women_helpline|food_supply|stay_calm)/;

export function stepText(step: Step, s: AppState): string {
  const text = s.lang === 'hi' ? step.hi : step.en;
  return s.mode === 'remote' && !SELF_STEP.test(step.id)
    ? `${t('tellThem', s.lang)} ${text}`
    : text;
}

export function renderSteps(
  s: AppState,
  d: Derived,
  speakBtn: (text: string) => HTMLElement | null,
): HTMLElement {
  const L = s.lang;
  const texts = d.steps.map((st) => stepText(st, s));
  const item = (i: number) =>
    h(
      'li',
      {},
      h('span', {}, texts[i]),
      sourceLink(L, d.steps[i]!.source_url, d.steps[i]!.source_name),
    );
  const first = d.steps.slice(0, VISIBLE_STEPS).map((_, i) => item(i));
  const more = d.steps.slice(VISIBLE_STEPS).map((_, i) => item(i + VISIBLE_STEPS));
  return section(
    'steps',
    t('sectionSteps', L),
    speakBtn(texts.join('. ')),
    h('ol', { class: 'steps' }, ...first),
    more.length > 0
      ? h(
          'details',
          { class: 'more-steps' },
          h('summary', {}, t('moreSteps', L, { n: String(more.length) })),
          h('ol', { class: 'steps', start: VISIBLE_STEPS + 1 }, ...more),
        )
      : null,
  );
}

const CAT_KEY: Record<RainCategory, StringKey> = {
  none: 'catNone',
  very_light: 'catVeryLight',
  light: 'catLight',
  moderate: 'catModerate',
  heavy: 'catHeavy',
  very_heavy: 'catVeryHeavy',
  extremely_heavy: 'catExtreme',
};

export function renderConditions(s: AppState, d: Derived): HTMLElement | null {
  const L = s.lang;
  const floodHub = d.record.hazards.some((hz) => HAZARDS[hz].floodHub);
  if (!s.rain && !floodHub) return null;
  return section(
    'conditions',
    t('sectionConditions', L),
    s.rain
      ? h(
          'p',
          {},
          t('rainNote', L, { mm: String(s.rain.mm24), cat: t(CAT_KEY[s.rain.category], L) }),
        )
      : null,
    s.rain ? h('p', { class: 'muted small' }, t('rainSource', L)) : null,
    floodHub
      ? h(
          'a',
          {
            class: 'btn btn-secondary',
            href: 'https://sites.research.google/floods/',
            target: '_blank',
            rel: 'noopener noreferrer',
          },
          icon('external'),
          t('floodHub', L),
        )
      : null,
  );
}
