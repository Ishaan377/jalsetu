/**
 * Live Gemini check (manual, needs .env.local with GEMINI_API_KEY). Never prints the key.
 * Usage: node --env-file=.env.local --import tsx scripts/live-check.ts [model ...]
 */
import { GoogleGenAI } from '@google/genai';
import { parseRecord } from '../src/core/schema.js';
import { assessUrgency } from '../src/core/urgency.js';
import { geminiExtract } from '../src/server/gemini.js';
import type { AnalyzeRequest } from '../src/core/request.js';

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) throw new Error('GEMINI_API_KEY missing (create .env.local)');

/** One second of a quiet 440 Hz tone as 16 kHz mono WAV — enough to test audio acceptance. */
function toneWav(): string {
  const rate = 16000;
  const n = rate;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 2000), 44 + i * 2);
  }
  return buf.toString('base64');
}

const ai = new GoogleGenAI({ apiKey });
const listed: string[] = [];
for await (const m of await ai.models.list()) {
  if (m.name && /gemini/.test(m.name) && m.supportedActions?.includes('generateContent')) {
    listed.push(m.name.replace('models/', ''));
  }
}
console.log('models available:', listed.filter((m) => /flash|hydrogen|lite/.test(m)).join(', '));

const candidates = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-4-hydrogen'];
const req: AnalyzeRequest = {
  text: 'Children are stuck near the school, roads are blocked and water levels are rising.',
  lang: 'en',
  reporterMode: 'on_site',
  audio: { mime: 'audio/wav', base64: toneWav() },
};
for (const model of candidates) {
  const t0 = Date.now();
  try {
    const raw = await geminiExtract(req, { apiKey, model });
    const r = parseRecord(JSON.parse(raw));
    console.log(
      model,
      Date.now() - t0,
      'ms',
      r.ok
        ? `OK hazards=${r.record.hazards} level=${assessUrgency(r.record).level}`
        : `INVALID ${r.error}`,
    );
  } catch (e) {
    console.log(
      model,
      'ERROR',
      (e as { status?: number }).status ?? '',
      String((e as Error).message).slice(0, 160),
    );
  }
}
