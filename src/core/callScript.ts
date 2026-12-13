import { HAZARDS } from './hazards.js';
import { ACCESS_LABEL, VULNERABLE_LABEL, listJoin } from './labels.js';
import { placeText } from './place.js';
import type { IncidentRecord, Lang, UrgencyResult } from './types.js';

/**
 * What to say when calling for help, built only from known facts: unknowns are left out,
 * never guessed. The caller fills in their own number.
 */
export function buildCallScript(r: IncidentRecord, u: UrgencyResult, lang: Lang): string {
  const hi = lang === 'hi';
  const hazards = r.hazards
    .filter((h) => h !== 'unclear')
    .map((h) => HAZARDS[h].label[lang].toLowerCase());
  const what = hazards.length > 0 ? listJoin(hazards, lang) : hi ? 'एक आपात स्थिति' : 'an emergency';
  const place = placeText(r);
  const landmark = r.location.landmark;
  const lines: string[] = [];

  if (hi) {
    const where = [place, landmark ? `${landmark} के पास` : null].filter(Boolean).join(', ');
    lines.push(
      `नमस्ते, मैं ${where ? `${where}, ` : ''}पटना ज़िले में ${what} की सूचना देने के लिए कॉल कर रहा/रही हूँ।`,
    );
  } else {
    const where = [place ? `at ${place}` : null, landmark ? `near ${landmark}` : null]
      .filter(Boolean)
      .join(', ');
    lines.push(
      `Hello, I am calling to report ${what}${where ? ` ${where},` : ''} in Patna district.`,
    );
  }

  const vulnerable = r.people.vulnerable.map((v) => VULNERABLE_LABEL[v][lang]);
  if (r.people.count_text || vulnerable.length > 0) {
    const count = r.people.count_text
      ? hi
        ? `लगभग ${r.people.count_text} लोग`
        : `About ${r.people.count_text} people`
      : hi
        ? 'वहाँ लोग हैं'
        : 'There are people there';
    const incl =
      vulnerable.length > 0
        ? hi
          ? `, जिनमें ${listJoin(vulnerable, lang)} शामिल हैं`
          : `, including ${listJoin(vulnerable, lang)}`
        : '';
    lines.push(`${count}${incl}.`);
  }

  const danger = u.reasons.filter((x) => x.flag !== null).map((x) => x.text[lang]);
  if (danger.length > 0) lines.push(`${danger.join('; ')}.`);

  if (r.access !== 'unknown') {
    lines.push(
      hi
        ? `वहाँ ${ACCESS_LABEL[r.access].hi} पहुँचा जा सकता है।`
        : `The place can be reached ${ACCESS_LABEL[r.access].en}.`,
    );
  }
  if (r.already_contacted_authorities === 'no') {
    lines.push(
      hi ? 'अभी तक किसी ने अधिकारियों को कॉल नहीं किया है।' : 'No one has called the authorities yet.',
    );
  }
  if (r.already_contacted_authorities === 'yes') {
    lines.push(
      hi ? 'अधिकारियों को पहले भी कॉल किया गया है।' : 'The authorities have already been called once.',
    );
  }

  lines.push(hi ? 'मेरा फ़ोन नंबर है ____।' : 'My phone number is ____.');
  return lines.join(' ');
}
