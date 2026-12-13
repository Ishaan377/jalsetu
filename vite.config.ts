import { readFileSync, readdirSync } from 'node:fs';
import { defineConfig, loadEnv } from 'vite';
import type { Plugin } from 'vite';

/** Dev only: serve /api/analyze from the same handler Vercel runs, using .env.local. */
function localApi(): Plugin {
  return {
    name: 'jalsetu-local-api',
    apply: 'serve',
    configureServer(server) {
      const env = loadEnv('development', process.cwd(), '');
      server.middlewares.use('/api/analyze', async (req, res) => {
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        const raw = Buffer.concat(chunks).toString('utf8');
        const { handleAnalyze } = await server.ssrLoadModule('/src/server/handler.ts');
        const { geminiExtract } = await server.ssrLoadModule('/src/server/gemini.ts');
        const { createRateLimiter } = await server.ssrLoadModule('/src/server/rateLimit.ts');
        let body: unknown;
        try {
          body = JSON.parse(raw);
        } catch {
          body = raw;
        }
        const tok = await server.ssrLoadModule('/src/server/mapToken.ts');
        const result = await handleAnalyze(
          {
            method: req.method ?? 'GET',
            ip: 'local',
            size: raw.length,
            origin: req.headers.origin,
            host: req.headers.host,
            body,
          },
          {
            extract: (r: unknown) =>
              geminiExtract(r, {
                apiKey: env.GEMINI_API_KEY ?? '',
                model: env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
                fallbackModel: env.GEMINI_FALLBACK_MODEL,
              }),
            limiter: createRateLimiter(100, 60_000),
            signTitle: (t: { en: string; hi: string }) => tok.signTitle(tok.titleSecret(env), t),
          },
        );
        res.statusCode = result.status;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(result.body));
      });
      // Live map: an in-memory report store, and the official alert feed when it is reachable.
      let store: unknown = null;
      server.middlewares.use('/api/reports', async (req, res) => {
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        const raw = Buffer.concat(chunks).toString('utf8');
        const mod = await server.ssrLoadModule('/src/server/reports.ts');
        const { createRateLimiter } = await server.ssrLoadModule('/src/server/rateLimit.ts');
        store ??= mod.storeFromEnv(env) ?? mod.memoryStore();
        let body: unknown;
        try {
          body = raw ? JSON.parse(raw) : null;
        } catch {
          body = raw;
        }
        const url = new URL(req.url ?? '/', 'http://localhost');
        const tok = await server.ssrLoadModule('/src/server/mapToken.ts');
        const result = await mod.handleReports(
          {
            method: req.method ?? 'GET',
            ip: 'local',
            query: Object.fromEntries(url.searchParams),
            body,
            origin: req.headers.origin,
            host: req.headers.host,
          },
          {
            store,
            limiter: createRateLimiter(1000, 60_000),
            checkTitle: (t: { en: string; hi: string }, token: string) =>
              tok.verifyTitle(tok.titleSecret(env), t, token),
          },
        );
        res.statusCode = result.status;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(result.body));
      });
      server.middlewares.use('/api/alerts', async (req, res) => {
        const { forRegion, loadAlerts } = await server.ssrLoadModule('/src/server/alerts.ts');
        const url = new URL(req.url ?? '/', 'http://localhost');
        res.setHeader('Content-Type', 'application/json');
        try {
          const region = url.searchParams.get('region');
          if (region !== 'patna' && region !== 'udupi') throw new Error('region');
          res.end(
            JSON.stringify({
              alerts: forRegion(await loadAlerts(), region),
              source: 'NDMA SACHET',
              fetchedAt: Date.now(),
            }),
          );
        } catch {
          res.statusCode = 502;
          res.end(JSON.stringify({ error: 'feed_unavailable' }));
        }
      });
    },
  };
}

/** Build only: emit /sw.js precaching the app shell, data and assets (Leaflet stays online-only). */
function serviceWorker(): Plugin {
  return {
    name: 'jalsetu-sw',
    apply: 'build',
    generateBundle(_options, bundle) {
      const assets = Object.keys(bundle)
        .filter((f) => !f.endsWith('.map') && !/leaflet/i.test(f) && f !== 'index.html')
        .map((f) => '/' + f);
      assets.push('/favicon.svg', ...readdirSync('public/fonts').map((f) => `/fonts/${f}`));
      const version = Date.now().toString(36);
      const source = readFileSync('src/sw-template.js', 'utf8')
        .replace('__ASSETS__', JSON.stringify(assets))
        .replace('__VERSION__', version);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  plugins: [localApi(), serviceWorker()],
  build: { target: 'es2022', sourcemap: false },
});
