/**
 * Compiles api/analyze.ts the way a non-bundling ESM build would (tsc, no path rewriting)
 * and imports it with Node's ESM loader. Fails if any relative import lacks an extension.
 * Usage: node scripts/check-function-esm.mjs
 */
import { execSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Inside the project so bare imports (zod, @google/genai) resolve from node_modules.
const out = mkdtempSync(join(process.cwd(), '.superpowers', 'fn-'));
try {
  execSync(
    `npx tsc --ignoreConfig api/analyze.ts --outDir "${out}" --rootDir . --module esnext --target es2022 --moduleResolution bundler --skipLibCheck --resolveJsonModule --esModuleInterop`,
    { stdio: 'inherit' },
  );
  writeFileSync(join(out, 'package.json'), '{"type":"module"}');
  execSync(
    `node -e "import('${pathToFileURL(join(out, 'api', 'analyze.js')).href}').then(m=>{if(typeof m.default!=='function')throw new Error('no default export');console.log('function loads OK')})"`,
    {
      stdio: 'inherit',
      cwd: process.cwd(),
    },
  );
} finally {
  rmSync(out, { recursive: true, force: true });
}
