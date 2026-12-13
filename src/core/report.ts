import { MAX_ACCURACY_M, mapsPointUrl, mapsSearchUrl } from './geo.js';
import { HAZARDS } from './hazards.js';
import {
  ACCESS_LABEL,
  DISCLAIMER,
  LEVEL_LABEL,
  SOURCE_LABEL,
  VULNERABLE_LABEL,
  listJoin,
} from './labels.js';
import { placeText } from './place.js';
import type {
  DirectoryEntry,
  GeoFix,
  IncidentRecord,
  Lang,
  Question,
  UrgencyResult,
} from './types.js';

export interface ReportContext {
  lang: Lang;
  fix: GeoFix | null;
  entries: DirectoryEntry[];
  openQuestions: Question[];
  callback?: string;
  now: Date;
}

export const SHORT_MAX = 320;

const L = {
  title: { en: 'JalSetu incident report', hi: 'जलसेतु घटना रिपोर्ट' },
  urgency: { en: 'Urgency (rule-based estimate)', hi: 'गंभीरता (नियम-आधारित अनुमान)' },
  provisional: {
    en: 'provisional — some key facts are unknown',
    hi: 'अस्थायी — कुछ ज़रूरी बातें पता नहीं',
  },
  what: { en: 'What', hi: 'क्या' },
  summary: { en: 'Summary', hi: 'सारांश' },
  where: { en: 'Where', hi: 'कहाँ' },
  landmark: { en: 'Landmark', hi: 'पहचान की जगह' },
  district: { en: 'In Patna district', hi: 'पटना ज़िले में' },
  map: { en: 'Map', hi: 'नक्शा' },
  gps: { en: 'GPS pin, accuracy about', hi: 'GPS पिन, सटीकता लगभग' },
  people: { en: 'People', hi: 'लोग' },
  access: { en: 'Can be reached', hi: 'पहुँच' },
  danger: { en: 'Danger signs', hi: 'खतरे के संकेत' },
  notConfirmed: { en: 'Not confirmed', hi: 'पुष्टि नहीं' },
  forwarded: { en: 'Forwarded message says', hi: 'फॉरवर्ड संदेश में लिखा है' },
  photo: { en: 'Photo or audio appears to show', hi: 'फोटो या ऑडियो में ऐसा लगता है' },
  open: { en: 'Still unknown', hi: 'अभी पता नहीं' },
  contacts: { en: 'Official contacts', hi: 'आधिकारिक संपर्क' },
  callback: { en: 'Call back', hi: 'वापस कॉल करें' },
  time: { en: 'Generated', hi: 'बनाई गई' },
  quote: { en: 'Original message', hi: 'मूल संदेश' },
} as const;

const TRI_LABEL = {
  yes: { en: 'yes', hi: 'हाँ' },
  no: { en: 'no', hi: 'नहीं' },
  unknown: { en: 'not confirmed', hi: 'पुष्टि नहीं' },
};

/** Precise GPS pin if we have one; otherwise the described place; a rough fix only as a last resort. */
function mapLink(r: IncidentRecord, fix: GeoFix | null): string | null {
  if (fix && fix.accuracyM <= MAX_ACCURACY_M) return mapsPointUrl(fix.lat, fix.lng);
  const place = [placeText(r), r.location.landmark].filter(Boolean).join(', ');
  if (place) return mapsSearchUrl(place);
  return fix ? mapsPointUrl(fix.lat, fix.lng) : null;
}

function stamp(d: Date): string {
  return (
    d.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short',
    }) + ' IST'
  );
}

/** Plain-text report (full) and an SMS-sized version, with unconfirmed items labelled. */
export function buildReport(
  r: IncidentRecord,
  u: UrgencyResult,
  ctx: ReportContext,
): { full: string; short: string } {
  const lang = ctx.lang;
  const t = (k: keyof typeof L) => L[k][lang];
  const hazardText = listJoin(
    r.hazards.map((h) => HAZARDS[h].label[lang]),
    lang,
  );
  const level = LEVEL_LABEL[u.level][lang] + (u.provisional ? ` (${t('provisional')})` : '');
  const place = placeText(r);
  const link = mapLink(r, ctx.fix);
  const vulnerable = r.people.vulnerable.map((v) => VULNERABLE_LABEL[v][lang]);
  const people = [r.people.count_text, vulnerable.length ? listJoin(vulnerable, lang) : null]
    .filter(Boolean)
    .join(' — ');

  const out: string[] = [
    `${t('title')} · ${t('time')}: ${stamp(ctx.now)}`,
    '',
    `${t('urgency')}: ${level}`,
    `${t('what')}: ${hazardText}`,
  ];
  if (r.summary) out.push(`${t('summary')}: ${r.summary}`);
  if (place) out.push(`${t('where')}: ${place}`);
  if (r.location.landmark) out.push(`${t('landmark')}: ${r.location.landmark}`);
  out.push(`${t('district')}: ${TRI_LABEL[r.location.in_patna_district][lang]}`);
  if (ctx.fix) out.push(`${t('gps')} ${Math.round(ctx.fix.accuracyM)} m`);
  if (link) out.push(`${t('map')}: ${link}`);
  if (people) out.push(`${t('people')}: ${people}`);
  if (r.access !== 'unknown') out.push(`${t('access')}: ${ACCESS_LABEL[r.access][lang]}`);

  const danger = u.reasons.filter((x) => x.flag !== null);
  if (danger.length > 0) {
    out.push('', `${t('danger')}:`);
    for (const d of danger) {
      out.push(`- ${d.text[lang]}${d.source ? ` (${SOURCE_LABEL[d.source][lang]})` : ''}`);
    }
  }

  const unconfirmed = [
    ...r.forwarded_claims.map((c) => `- ${t('forwarded')}: ${c}`),
    ...r.image_observations.map((c) => `- ${t('photo')}: ${c}`),
  ];
  if (unconfirmed.length > 0) out.push('', `${t('notConfirmed')}:`, ...unconfirmed);

  if (ctx.openQuestions.length > 0) {
    out.push('', `${t('open')}:`, ...ctx.openQuestions.map((q) => `- ${q.text[lang]}`));
  }
  if (ctx.entries.length > 0) {
    out.push('', `${t('contacts')}:`);
    for (const e of ctx.entries) {
      out.push(
        `- ${lang === 'hi' ? e.name_hi : e.name_en}: ${e.phone}${e.phone_alt ? ` / ${e.phone_alt}` : ''}`,
      );
    }
  }
  if (ctx.callback?.trim()) out.push('', `${t('callback')}: ${ctx.callback.trim()}`);
  if (r.original_quote) out.push('', `${t('quote')}: "${r.original_quote}"`);
  out.push('', DISCLAIMER[lang]);

  return { full: out.join('\n'), short: buildShort(r, u, lang, place, link, people) };
}

function buildShort(
  r: IncidentRecord,
  u: UrgencyResult,
  lang: Lang,
  place: string | null,
  link: string | null,
  people: string,
): string {
  const head = `[JalSetu] ${LEVEL_LABEL[u.level][lang]}: ${listJoin(
    r.hazards.map((h) => HAZARDS[h].label[lang]),
    lang,
  )}`;
  const danger = u.reasons
    .filter((x) => x.flag !== null)
    .map((x) => x.text[lang])
    .join('; ');
  const tail = lang === 'hi' ? 'आधिकारिक आकलन नहीं।' : 'Not an official assessment.';
  const parts = [
    head,
    danger,
    place
      ? `${lang === 'hi' ? 'जगह' : 'Where'}: ${place}${r.location.landmark ? `, ${r.location.landmark}` : ''}`
      : '',
    people ? `${lang === 'hi' ? 'लोग' : 'People'}: ${people}` : '',
    link && link.length < 120 ? link : '',
    tail,
  ];
  let text = parts.filter(Boolean).join('. ');
  // Fixed positions: [head, danger, place, people, link, tail]. Drop people, then danger, then link; then hard-trim.
  for (const drop of [3, 1, 4]) {
    if (text.length <= SHORT_MAX) break;
    parts[drop] = '';
    text = parts.filter(Boolean).join('. ');
  }
  return text.length <= SHORT_MAX ? text : text.slice(0, SHORT_MAX - 1) + '…';
}
