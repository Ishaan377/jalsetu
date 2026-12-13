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
          },
        );
        res.statusCode = result.status;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(result.body));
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
