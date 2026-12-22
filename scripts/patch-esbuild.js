/*
 * Postinstall patch: raise esbuild's transform input-spill threshold.
 *
 * Why: on this machine, real-time antivirus keeps a scan handle open on
 * freshly written temp files. When a transform input is larger than 1 MB,
 * esbuild spills it to a temp file and the Go service deletes the file right
 * after reading it; that delete loses the race with the AV scan and fails
 * with "remove <temp>: Access is denied", killing `vite build`. Sending the
 * input in-packet avoids the temp file entirely. The output-spill path is
 * unaffected (its JS-side unlink errors are swallowed).
 *
 * This patch is a no-op on machines without this AV interference. It is
 * idempotent and safe to run repeatedly. Remove it if a future esbuild
 * release changes the bundled main.js layout or fixes the underlying issue.
 */
import fs from 'node:fs';
import path from 'node:path';

const targets = [
  'node_modules/esbuild/lib/main.js',
  'node_modules/vite/node_modules/esbuild/lib/main.js',
];

const MARKER = 'input.length > 1024 * 1024 * 512';
const pattern = /input\.length\s*>\s*1024\s*\*\s*1024(?!\s*\*)/;

let patched = 0;
for (const target of targets) {
  const file = path.resolve(target);
  if (!fs.existsSync(file)) continue;
  const source = fs.readFileSync(file, 'utf8');
  if (source.includes(MARKER)) {
    console.log(`esbuild patch: already applied to ${target}`);
    patched += 1;
    continue;
  }
  if (!pattern.test(source)) {
    console.warn(`esbuild patch: pattern not found in ${target}; skipping (upstream layout changed?)`);
    continue;
  }
  fs.writeFileSync(file, source.replace(pattern, MARKER));
  console.log(`esbuild patch: raised input-spill threshold in ${target}`);
  patched += 1;
}

if (patched === 0) {
  console.warn('esbuild patch: no esbuild copies found; nothing patched.');
}
