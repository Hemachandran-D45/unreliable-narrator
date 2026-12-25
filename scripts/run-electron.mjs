import { spawn, fork } from 'node:child_process';
import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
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

const appArgs = process.argv.slice(2);
const child = spawn(electronPath, ['.', ...appArgs], {
  stdio: ['inherit','inherit','inherit','ipc'],
  serialization: 'advanced',
  env,
  windowsHide: false,
});

// The standalone Node host owns native capture on Windows.
let camera;
let stopping = false;
function stopCamera() {
  if (!camera || stopping) return;
  stopping = true;
  const current = camera;
  const timer = setTimeout(() => current.kill(), 3500);
  current.once('close', () => clearTimeout(timer));
  if (current.connected) current.send('stop', err => { if (err) current.kill(); });
  else current.kill();
}
function relay(message) {
  if (child.connected) child.send(message, err => { if (err) stopCamera(); });
}
child.on('disconnect', stopCamera);
child.on('message', command => {
  if (command === 'stop') {
    if (camera) stopCamera();
    else relay({kind:'closed'});
    return;
  }
  if ((command !== 'capture' && command !== 'pulse') || camera || process.platform !== 'win32') return;
  camera = fork(path.resolve('dist-electron/capture.js'), command === 'pulse' ? ['--pulse-only'] : [], {
    env, serialization:'advanced', stdio:['ignore','ignore','ignore','ipc']
  });
  camera.on('message', message => { if (!stopping) relay(message); });
  camera.on('error', stopCamera);
  camera.once('close', () => {
    if (appArgs.includes('--check-game')) console.log('Native camera process closed');
    camera = undefined;
    stopping = false;
    relay({kind:'closed'});
  });
});

child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exitCode = code ?? 0;
});
