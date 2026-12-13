import { at } from '../../core/areaText.js';
import type { Lang } from '../../core/types.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { SIM_STEPS, type SimStep } from '../sim/flood.js';
import type { Notice } from './areaBulletin.js';

interface Playback {
  stepIdx: number;
  paused: boolean;
  asking: boolean;
  answered: boolean;
  showReport: boolean;
  noticeLog: Notice[];
  setPause(value: boolean): void;
  runStep(index: number): void;
  skip(): void;
  startSim(): Promise<void>;
  stopSim(): void;
  answer(value: 'safe' | 'water' | 'help'): void;
}
export function hud(l: Lang, step: SimStep) {
  const time = new Date(step.clock).toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
  });
  return h(
    'div',
    { class: 'sim-hud' },
    h(
      'div',
      { class: 'sim-label' },
      h('strong', { class: 'sim-badge' }, at('simBadge', l)),
      h('span', { 'aria-label': at('simClock', l) }, icon('clock'), time),
    ),
    h(
      'div',
      { class: 'sim-stats' },
      h(
        'span',
        { class: step.gauge > 48.6 ? 'over-mark' : '' },
        icon('wave'),
        at('gauge', l),
        ' ',
        h('strong', {}, step.gauge.toFixed(2) + ' m'),
      ),
      h('span', {}, icon('rain'), at('rainRate', l, { mm: step.rainMm })),
    ),
    h(
      'div',
      { class: 'gauge-meter', 'aria-hidden': 'true' },
      h('progress', { max: 100, value: Math.round((step.gauge - 48.3) * 100) }),
    ),
    h('span', { class: 'danger-mark' }, at('dangerMark', l)),
  );
}

export function renderSim(lang: Lang, playback: Playback) {
  const { stepIdx, paused, setPause, runStep, skip, startSim, stopSim, noticeLog, showReport } =
    playback;
  const clock = SIM_STEPS[stepIdx]!.clock;
  const last = stepIdx === SIM_STEPS.length - 1;
  return h(
    'div',
    { class: 'sim-panel', tabindex: -1 },
    h(
      'div',
      { class: 'sim-top' },
      h('h2', { id: 'area-title' }, at('simStory', lang)),
      h(
        'span',
        { class: 'small muted' },
        at('step', lang, { i: stepIdx + 1, n: SIM_STEPS.length }),
      ),
    ),
    h(
      'div',
      { class: 'sim-progress', 'aria-hidden': 'true' },
      ...SIM_STEPS.map((_, i) => h('span', { class: i <= stepIdx ? 'on' : '' })),
    ),
    h(
      'div',
      { class: 'sim-actions' },
      !last
        ? h(
            'button',
            {
              type: 'button',
              id: 'sim-pause',
              class: 'btn btn-secondary',
              onClick: () => setPause(!paused),
            },
            icon(paused ? 'play' : 'pause'),
            at(paused ? 'resume' : 'pause', lang),
          )
        : null,
      !last
        ? h(
            'button',
            {
              type: 'button',
              id: 'sim-next',
              class: 'btn btn-primary',
              onClick: () => runStep(stepIdx + 1),
            },
            at('next', lang),
            icon('arrow'),
          )
        : null,
      !last
        ? h('button', { type: 'button', class: 'btn-text', onClick: skip }, at('skip', lang))
        : h(
            'button',
            { type: 'button', class: 'btn btn-secondary', onClick: () => void startSim() },
            icon('play'),
            at('replay', lang),
          ),
      h(
        'button',
        { type: 'button', id: 'sim-end', class: 'btn-text', onClick: stopSim },
        at('stopSim', lang),
      ),
    ),
    renderAsk(lang, playback),
    noticeLog[0]?.at === clock
      ? h(
          'div',
          {
            class: 'sim-notice' + (noticeLog[0].urgent ? ' urgent' : ''),
            role: noticeLog[0].urgent ? 'alert' : 'status',
          },
          h(
            'strong',
            {},
            at(noticeLog[0].urgent ? 'urgent' : 'notice', lang),
            ' · ',
            noticeLog[0].title[lang],
          ),
          h('p', {}, noticeLog[0].body[lang]),
        )
      : null,
    !showReport && !noticeLog.length
      ? h('p', { class: 'sim-only muted small' }, at('simOnly', lang))
      : null,
  );
}

function renderAsk(lang: Lang, { asking, answered, answer, stepIdx }: Playback) {
  if (!asking && !answered) return null;
  if (!asking && !SIM_STEPS[stepIdx]!.actions.some((a) => a.type === 'askReport')) return null;
  if (!asking) return h('p', { class: 'note ok', role: 'status' }, at('askThanks', lang));
  return h(
    'div',
    { class: 'card ask', role: 'group', 'aria-labelledby': 'ask-title' },
    h('h3', { id: 'ask-title' }, at('askTitle', lang)),
    h('p', { class: 'small muted' }, at('askBody', lang)),
    h(
      'div',
      { class: 'row' },
      h(
        'button',
        { type: 'button', class: 'btn btn-secondary', onClick: () => answer('safe') },
        at('askSafe', lang),
      ),
      h(
        'button',
        { type: 'button', class: 'btn btn-secondary', onClick: () => answer('water') },
        at('askWater', lang),
      ),
      h(
        'button',
        { type: 'button', class: 'btn btn-secondary', onClick: () => answer('help') },
        at('askHelp', lang),
      ),
    ),
  );
}
