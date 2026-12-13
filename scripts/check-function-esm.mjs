/**
 * Compiles api/analyze.ts the way a non-bundling ESM build would (tsc, no path rewriting)
 * and imports it with Node's ESM loader. Fails if any relative import lacks an extension.
 * Usage: node scripts/check-function-esm.mjs
 */
import { execSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Inside node_modules so bare imports (zod, @google/genai) resolve; exists locally and in CI.
const cache = join(process.cwd(), 'node_modules', '.cache');
mkdirSync(cache, { recursive: true });
const out = mkdtempSync(join(cache, 'jalsetu-fn-'));
try {
  execSync(
    `npx tsc --ignoreConfig api/analyze.ts api/reports.ts api/alerts.ts api/news.ts --outDir "${out}" --rootDir . --module esnext --target es2022 --moduleResolution bundler --skipLibCheck --resolveJsonModule --esModuleInterop`,
    { stdio: 'inherit' },
  );
  writeFileSync(join(out, 'package.json'), '{"type":"module"}');
  for (const fn of ['analyze', 'reports', 'alerts', 'news']) {
    execSync(
      `node -e "import('${pathToFileURL(join(out, 'api', fn + '.js')).href}').then(m=>{if(typeof m.default!=='function')throw new Error('no default export');console.log('${fn} function loads OK')})"`,
      { stdio: 'inherit', cwd: process.cwd() },
    );
  }
} finally {
  rmSync(out, { recursive: true, force: true });
}
