import { LIMITS } from '../core/request.js';
import { once } from './once.js';

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/**
 * Re-encode a photo on the device: longest side ≤ 1,600 px, JPEG. Re-encoding through a canvas
 * also drops EXIF metadata such as GPS location.
 */
export async function compressImage(
  file: File,
): Promise<{ mime: 'image/jpeg'; base64: string; previewUrl: string }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, LIMITS.imageMaxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/jpeg', 0.85),
  );
  return {
    mime: 'image/jpeg',
    base64: await blobToBase64(blob),
    previewUrl: URL.createObjectURL(blob),
  };
}

export interface VoiceHandle {
  stop(): Promise<{ mime: string; base64: string; durationMs: number }>;
  cancel(): void;
}

export function voiceSupported(): boolean {
  return typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}

/** Record up to 60 s of audio. Prefers Opus/WebM (Android, desktop), falls back to MP4 (iOS Safari). */
export async function startVoice(
  onTick: (seconds: number) => void,
  onAutoStop: () => void,
): Promise<VoiceHandle> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mime =
    ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) =>
      MediaRecorder.isTypeSupported(m),
    ) ?? '';
  const rec = new MediaRecorder(
    stream,
    mime ? { mimeType: mime, audioBitsPerSecond: 32_000 } : undefined,
  );
  const chunks: Blob[] = [];
  const started = Date.now();
  rec.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
  rec.start(1000);
  const autoStop = once(onAutoStop);
  const tick = setInterval(() => {
    const s = Math.floor((Date.now() - started) / 1000);
    onTick(s);
    if (s >= LIMITS.audioSeconds) autoStop();
  }, 500);
  const finish = () => {
    clearInterval(tick);
    stream.getTracks().forEach((t) => t.stop());
  };
  return {
    stop: () =>
      new Promise((resolve, reject) => {
        clearInterval(tick); // no tick may fire between stop and onstop
        rec.onstop = async () => {
          finish();
          const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
          try {
            resolve({
              mime: blob.type,
              base64: await blobToBase64(blob),
              durationMs: Date.now() - started,
            });
          } catch (e) {
            reject(e);
          }
        };
        rec.stop();
      }),
    cancel: () => {
      rec.onstop = null;
      if (rec.state !== 'inactive') rec.stop();
      finish();
    },
  };
}
