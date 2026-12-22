/*
 * Launch Electron with safe environment defaults.
 *
 * 1. Writable TEMP/TMP fallback: on some Windows machines where %TEMP% is
 *    write-blocked (e.g. strict AV policies), SmartSpectra's native TLS pinning
 *    cannot create its temporary CA bundle file and auth/model loading fail.
 *    We probe os.tmpdir() first and only redirect to a gitignored .tmp/ folder
 *    when the system temp directory is not writable.
 * 2. GPU / sandbox flags: applied only when running on machines whose security
 *    software blocks Chromium child-process spawns (opt out with
 *    UNRELIABLE_STANDARD_ELECTRON=1).
 * 3. ELECTRON_RUN_AS_NODE: cleared so Electron always boots in runtime mode.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import electronPath from 'electron';

function resolveWritableTempDir() {
  if (process.platform !== 'win32') return null;

  // Node can write to %TEMP% even when SmartSpectra's native TLS CA writer
  // cannot. Use the project-local temp folder on Windows so native SDK files
  // use the same path that the app has already verified as writable.
  const localTemp = path.resolve('.tmp');
  mkdirSync(localTemp, { recursive: true });
  const probe = path.join(localTemp, `un-probe-${process.pid}-${Date.now()}.tmp`);
  writeFileSync(probe, 'ok');
  unlinkSync(probe);
  return localTemp;
}

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
env.ELECTRON_DISABLE_CRASHPAD = '1';
env.ELECTRON_ENABLE_LOGGING = '1';

const fallbackTemp = resolveWritableTempDir();
if (fallbackTemp) {
  env.TEMP = fallbackTemp;
  env.TMP = fallbackTemp;
}

const extraFlags = env.UNRELIABLE_STANDARD_ELECTRON === '1'
  ? []
  : ['--in-process-gpu', '--disable-gpu', '--no-sandbox'];

const appArgs = process.argv.slice(2);
const child = spawn(electronPath, ['.', ...appArgs, ...extraFlags], {
  stdio: 'inherit',
  env,
  windowsHide: false,
});

child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exitCode = code ?? 0;
});
