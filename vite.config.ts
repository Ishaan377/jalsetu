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
      server.middlewares.use('/api/news', async (req, res) => {
        const { loadNews } = await server.ssrLoadModule('/src/server/news.ts');
        const region = new URL(req.url ?? '/', 'http://localhost').searchParams.get('region');
        res.setHeader('Content-Type', 'application/json');
        try {
          res.end(JSON.stringify({ news: await loadNews(region) }));
        } catch {
          res.statusCode = 502;
          res.end(JSON.stringify({ error: 'feed_unavailable' }));
        }
      });
      server.middlewares.use('/api/alerts', async (req, res) => {
        const { regionalAlerts } = await server.ssrLoadModule('/src/server/alerts.ts');
        const url = new URL(req.url ?? '/', 'http://localhost');
        res.setHeader('Content-Type', 'application/json');
        try {
          const region = url.searchParams.get('region');
          if (region !== 'patna' && region !== 'udupi' && region !== 'india') {
            throw new Error('region');
          }
          res.end(
            JSON.stringify({
              alerts: await regionalAlerts(region, url.searchParams.get('state')),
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

/** Run after CSS extraction so the manifest excludes temporary, discarded JS chunks. */
function serviceWorker(): Plugin {
  return {
    name: 'jalsetu-sw',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const assets = Object.keys(bundle)
        // Optional WebGL effects fall back to static zones offline.
        .filter(
          (f) => !f.endsWith('.map') && f !== 'index.html' && !f.startsWith('assets/areaEffects-'),
        )
        .map((f) => '/' + f);
      assets.push(
        '/favicon.svg',
        ...['fonts', 'demo'].flatMap((dir) =>
          readdirSync('public/' + dir).map((f) => `/${dir}/${f}`),
        ),
      );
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
  // three.js (map effects) is loaded on demand in its own chunk, so it never blocks first paint.
  build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 600 },
});
