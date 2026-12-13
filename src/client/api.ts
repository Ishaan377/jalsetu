import type { AnalyzeRequest, ErrorCode } from '../core/request.js';
import { parseRecord } from '../core/schema.js';
import type { IncidentRecord } from '../core/types.js';

export type AnalyzeResult =
  | { ok: true; record: IncidentRecord; mapToken: string | null }
  | { ok: false; error: ErrorCode | 'network' };

/** POST the report to our function. The response is re-validated in the browser too. */
export async function analyze(req: AnalyzeRequest, signal?: AbortSignal): Promise<AnalyzeResult> {
  let res: Response;
  try {
    res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
      signal: signal ?? AbortSignal.timeout(35_000),
    });
  } catch {
    return { ok: false, error: 'network' };
  }
  const body = (await res.json().catch(() => null)) as {
    record?: unknown;
    mapToken?: unknown;
    error?: ErrorCode;
  } | null;
  if (!res.ok || !body?.record) return { ok: false, error: body?.error ?? 'server_error' };
  const parsed = parseRecord(body.record);
  return parsed.ok
    ? {
        ok: true,
        record: parsed.record,
        mapToken: typeof body.mapToken === 'string' ? body.mapToken : null,
      }
    : { ok: false, error: 'ai_bad_output' };
}
