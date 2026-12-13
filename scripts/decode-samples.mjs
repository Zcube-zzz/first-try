// Sample resume PDFs are stored as base64 text in samples-src/ because the
// GitHub snapshot push route only carries UTF-8 files. Decode them into
// public/samples/ before building so the one-click sample buttons work.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'samples');
mkdirSync(outDir, { recursive: true });

for (const name of ['sample-resume-text.pdf', 'sample-resume-scanned.pdf']) {
  const b64 = readFileSync(join(root, 'samples-src', `${name}.b64`), 'utf8');
  writeFileSync(join(outDir, name), Buffer.from(b64, 'base64'));
  console.log(`decoded public/samples/${name}`);
}
