import { HAZARDS } from '../../core/hazards.js';
import { t } from '../../core/i18n.js';
import { FLAG_LABEL, VULNERABLE_LABEL } from '../../core/labels.js';
import { HAZARD_TYPES, VULNERABLE } from '../../core/types.js';
import type {
  Access,
  Answers,
  FlagName,
  HazardType,
  Question,
  Tri,
  Vulnerable,
} from '../../core/types.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import type { AppState } from '../state.js';
import { section } from './common.js';

export interface QuestionActions {
  answer(patch: Answers): void;
  /** Typing: store without re-rendering on every key, so focus and taps are never lost. */
  answerText(patch: Answers): void;
  locate(): void;
}

function triChips(
  name: string,
  legend: string,
  value: Tri | undefined,
  onPick: (v: Tri) => void,
  L: AppState['lang'],
): HTMLElement {
  const opts: [Tri, string][] = [
    ['yes', t('yes', L)],
    ['no', t('no', L)],
    ['unknown', t('notSure', L)],
  ];
  return h(
    'fieldset',
    { class: 'tri' },
    h('legend', {}, legend),
    h(
      'div',
      { class: 'chips' },
      ...opts.map(([v, label]) =>
        h(
          'label',
          { class: `chip-radio${value === v ? ' on' : ''}` },
          h('input', {
            id: `${name}-${v}`,
            type: 'radio',
            name,
            value: v,
            checked: value === v,
            onChange: () => onPick(v),
          }),
          label,
        ),
      ),
    ),
  );
}

function textField(
  id: string,
  label: string,
  value: string | undefined,
  onChange: (v: string) => void,
): HTMLElement {
  return h(
    'label',
    { class: 'field' },
    h('span', {}, label),
    h('input', {
      id,
      type: 'text',
      value: value ?? '',
      maxlength: 200,
      onInput: (e: Event) => onChange((e.target as HTMLInputElement).value),
    }),
  );
}

function renderQuestion(q: Question, s: AppState, a: QuestionActions): HTMLElement {
  const L = s.lang;
  const ans = s.answers;
  const flagAnswer = (f: FlagName, v: Tri) => a.answer({ flags: { ...ans.flags, [f]: v } });
  const wrap = (...body: (Node | null)[]) =>
    h('div', { class: 'question' }, h('p', { class: 'q-text' }, q.text[L]), ...body);

  switch (q.id) {
    case 'immediate_danger':
    case 'medical_need':
      return wrap(
        ...q.flags.map((f) =>
          triChips(`q-${f}`, FLAG_LABEL[f][L], ans.flags?.[f], (v) => flagAnswer(f, v), L),
        ),
      );
    case 'exact_location':
      return wrap(
        textField('q-location', t('locationPlaceholder', L), ans.locationText, (v) =>
          a.answerText({ locationText: v }),
        ),
        textField('q-landmark', t('landmarkPlaceholder', L), ans.landmark, (v) =>
          a.answerText({ landmark: v }),
        ),
        h(
          'button',
          { type: 'button', class: 'btn btn-secondary', onClick: a.locate },
          icon('pin'),
          t('useLocation', L),
        ),
      );
    case 'people':
      return wrap(
        textField('q-people', t('peoplePlaceholder', L), ans.peopleCount, (v) =>
          a.answerText({ peopleCount: v }),
        ),
        h(
          'div',
          { class: 'chips' },
          ...VULNERABLE.map((v) => {
            const on = (ans.vulnerable ?? []).includes(v);
            return h(
              'label',
              { class: `chip-radio${on ? ' on' : ''}` },
              h('input', {
                id: `q-vulnerable-${v}`,
                type: 'checkbox',
                checked: on,
                onChange: () => {
                  const cur = new Set<Vulnerable>(ans.vulnerable ?? []);
                  if (on) cur.delete(v);
                  else cur.add(v);
                  a.answer({ vulnerable: [...cur] });
                },
              }),
              VULNERABLE_LABEL[v][L],
            );
          }),
        ),
      );
    case 'access_route': {
      const opts: [Access, string][] = [
        ['road', t('accessRoad', L)],
        ['boat_only', t('accessBoat', L)],
        ['blocked', t('accessBlocked', L)],
      ];
      return wrap(
        h(
          'div',
          { class: 'chips', role: 'radiogroup', 'aria-label': q.text[L] },
          ...opts.map(([v, label]) =>
            h(
              'label',
              { class: `chip-radio${ans.access === v ? ' on' : ''}` },
              h('input', {
                id: `q-access-${v}`,
                type: 'radio',
                name: 'q-access',
                checked: ans.access === v,
                onChange: () => a.answer({ access: v }),
              }),
              label,
            ),
          ),
        ),
      );
    }
    case 'last_seen':
      return wrap(
        textField('q-lastseen', t('lastSeenPlaceholder', L), ans.lastSeen, (v) =>
          a.answerText({ lastSeen: v }),
        ),
      );
    case 'authorities_contacted':
      return wrap(
        triChips('q-contacted', q.text[L], ans.contacted, (v) => a.answer({ contacted: v }), L),
      );
  }
}

function hazardPicker(s: AppState, a: QuestionActions): HTMLElement {
  const L = s.lang;
  const chosen = new Set<HazardType>(s.answers.hazards ?? []);
  return h(
    'fieldset',
    { class: 'hazards' },
    h('legend', {}, t('hazardPicker', L)),
    h(
      'div',
      { class: 'chips' },
      ...HAZARD_TYPES.filter((x) => x !== 'unclear').map((hz) =>
        h(
          'label',
          { class: `chip-radio${chosen.has(hz) ? ' on' : ''}` },
          h('input', {
            id: `q-hazard-${hz}`,
            type: 'checkbox',
            checked: chosen.has(hz),
            onChange: () => {
              if (chosen.has(hz)) chosen.delete(hz);
              else chosen.add(hz);
              a.answer({ hazards: [...chosen].slice(0, 3) });
            },
          }),
          HAZARDS[hz].label[L],
        ),
      ),
    ),
  );
}

export function renderQuestions(
  s: AppState,
  questions: Question[],
  a: QuestionActions,
): HTMLElement | null {
  if (!s.checklist && questions.length === 0) return null;
  const L = s.lang;
  return section(
    'questions',
    s.checklist ? t('checklistTitle', L) : t('sectionQuestions', L),
    h('p', { class: 'muted' }, t('sectionQuestionsHint', L)),
    s.checklist ? hazardPicker(s, a) : null,
    ...questions.map((q) => renderQuestion(q, s, a)),
  );
}
