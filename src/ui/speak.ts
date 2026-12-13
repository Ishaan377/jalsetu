import type { Lang } from '../core/types.js';

const LOCALE: Record<Lang, string> = { en: 'en-IN', hi: 'hi-IN' };

function voiceFor(lang: Lang): SpeechSynthesisVoice | null {
  if (typeof speechSynthesis === 'undefined') return null;
  const voices = speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang === LOCALE[lang]) ??
    voices.find((v) => v.lang.startsWith(lang)) ??
    null
  );
}

/** Whether read-aloud can be offered for this language on this device. */
export function canSpeak(lang: Lang): boolean {
  return voiceFor(lang) !== null;
}

export function speak(text: string, lang: Lang): void {
  const voice = voiceFor(lang);
  if (!voice) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = 0.95;
  speechSynthesis.speak(u);
}

export function stopSpeaking(): void {
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
}

/** Voices load asynchronously in some browsers; call back once they are ready. */
export function onVoicesReady(cb: () => void): void {
  if (typeof speechSynthesis === 'undefined') return;
  if (speechSynthesis.getVoices().length > 0) cb();
  speechSynthesis.addEventListener('voiceschanged', cb, { once: true });
}
