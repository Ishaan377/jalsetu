/**
 * Pure decisions behind the "My area" panel: which heading, status line and
 * rain figure to show. Kept out of the view so they are unit-tested.
 */
import type { AreaLevel } from './area.js';
import { at, type AreaTextKey } from './areaText.js';
import type { Lang } from './types.js';

/** State of a remote feed (shared reports, alerts) as the panel sees it. */
export type FeedState = 'loading' | 'ok' | 'error' | 'off';

/** Rain in mm for the next hours: a number, `null` when the forecast failed, `undefined` while loading. */
export type Rain = number | null | undefined;

export interface HeadingInput {
  /** The live feed cannot speak for this point (offline, outside every region, lost GPS). */
  unavailable: boolean;
  /** An official alert covers the area although nearby reports look clear. */
  caution: boolean;
  level: AreaLevel;
}

const LEVEL_HEADING: Record<AreaLevel, AreaTextKey> = {
  danger: 'levelDanger',
  watch: 'levelWatch',
  clear: 'levelClear',
};

/** The coloured band at the top of the area report. */
export function reportHeadingKey({ unavailable, caution, level }: HeadingInput): AreaTextKey {
  if (unavailable) return 'noData';
  if (caution) return 'levelOfficial';
  return LEVEL_HEADING[level];
}

const FEED_STATUS: Record<Exclude<FeedState, 'ok'>, AreaTextKey> = {
  loading: 'liveLoading',
  off: 'liveOff',
  error: 'liveError',
};

/** The status line shown while the shared-report feed is not live. */
export function feedStatusKey(state: Exclude<FeedState, 'ok'>): AreaTextKey {
  return FEED_STATUS[state];
}

/** The short rain figure in the snapshot tile. */
export function rainFigure(rain: Rain): string {
  if (rain === undefined) return '…';
  if (rain === null) return '–';
  return String(rain);
}

/** The rain line in the area report. */
export function rainFact(rain: Rain, lang: Lang): string {
  if (rain === undefined) return '…';
  if (rain === null) return at('forecastUnavailable', lang);
  return at('forecast', lang, { mm: rain });
}
