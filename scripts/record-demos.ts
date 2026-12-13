/**
 * Records the fictional demo incidents through live Gemini and saves the validated output.
 * Usage: node --env-file=.env.local --import tsx scripts/record-demos.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseRecord } from '../src/core/schema.js';
import { geminiExtract } from '../src/server/gemini.js';
import type { AnalyzeRequest } from '../src/core/request.js';
import type { Bi } from '../src/core/types.js';

const env = {
  apiKey: process.env.GEMINI_API_KEY ?? '',
  model: process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite',
  fallbackModel: process.env.GEMINI_FALLBACK_MODEL,
};

interface DemoInput {
  id: string;
  label: Bi;
  req: AnalyzeRequest;
  imageUrl?: string;
  audioNote?: Bi;
}

const demos: DemoInput[] = [
  {
    id: 'school-flood',
    label: { en: 'Children stuck near school', hi: 'स्कूल के पास फंसे बच्चे' },
    req: {
      text: 'Children are stuck near the school, roads are blocked and water levels are rising.',
      lang: 'en',
      reporterMode: 'on_site',
    },
  },
  {
    id: 'diara-relay',
    label: { en: 'हिंदी: दियारा से फ़ोन (relay)', hi: 'हिंदी: दियारा से फ़ोन' },
    audioNote: { en: 'Typed version of a voice note', hi: 'वॉइस नोट का लिखा हुआ रूप' },
    req: {
      text: 'मैं दिल्ली से बोल रहा हूँ। अभी मेरी माँ का फ़ोन आया था, वो मनेर के दियारा इलाके में हैं, गाँव के मंदिर के पास वाले घर में। घर के चारों ओर पानी है, सिर्फ़ नाव से ही पहुँचा जा सकता है। मेरी भाभी गर्भवती हैं और उन्हें दर्द शुरू हो गया है। घर में 6 लोग हैं।',
      lang: 'hi',
      reporterMode: 'remote',
    },
  },
  {
    id: 'road-accident',
    label: { en: 'Hinglish: road accident', hi: 'हिंग्लिश: सड़क दुर्घटना' },
    req: {
      text: 'Bailey Road pe Raja Bazar ke paas bike aur auto ka accident hua hai, ek aadmi road pe gira hua hai, pata nahi hosh mein hai ya nahi. Traffic jam hai.',
      lang: 'en',
      reporterMode: 'on_site',
    },
  },
  {
    id: 'forwarded',
    label: { en: 'Forwarded message screenshot', hi: 'फॉरवर्ड संदेश का स्क्रीनशॉट' },
    imageUrl: '/demo/forwarded-chat.jpg',
    req: {
      text: 'Got this in our mohalla group, is it real? What should we do?',
      lang: 'en',
      reporterMode: 'on_site',
      image: {
        mime: 'image/jpeg',
        base64: readFileSync('public/demo/forwarded-chat.jpg').toString('base64'),
      },
    },
  },
];

const recordedOn = new Date().toISOString().slice(0, 10);
for (const d of demos) {
  let raw = '';
  for (let attempt = 1; attempt <= 3 && !raw; attempt++) {
    try {
      raw = await geminiExtract(d.req, env);
    } catch (e) {
      console.log(
        d.id,
        'attempt',
        attempt,
        'failed',
        (e as { status?: number }).status ?? (e as Error).name,
      );
    }
  }
  const parsed = parseRecord(JSON.parse(raw || 'null'));
  if (!parsed.ok) throw new Error(`${d.id}: ${parsed.error}`);
  const { image: _image, ...input } = d.req;
  void _image;
  writeFileSync(
    `src/data/demo/${d.id}.json`,
    JSON.stringify(
      {
        id: d.id,
        label: d.label,
        input: { ...input, imageUrl: d.imageUrl, audioNote: d.audioNote },
        record: parsed.record,
        recordedOn,
        model: env.model,
      },
      null,
      2,
    ) + '\n',
  );
  console.log(d.id, 'saved', parsed.record.hazards.join(','));
}
