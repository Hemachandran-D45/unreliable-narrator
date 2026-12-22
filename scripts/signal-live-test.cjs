/* Live SmartSpectra signal test in plain Node (SDK-managed camera, no Chromium).
 *
 * Verifies the whole pipeline this project depends on: API key auth, camera
 * capture, and live pulse/breathing-rate metrics. Run: node scripts/signal-live-test.cjs
 */
require('dotenv/config');
const { SmartSpectraSDK, MetricType, CameraSelection, ValidationCode, SmartSpectraErrorCode, ProcessingStatus } = require('@smartspectra/node-sdk');
const { decodeMetrics } = require('@smartspectra/node-sdk/messages');

const apiKey = process.env.SMARTSPECTRA_API_KEY;
if (!apiKey || apiKey.startsWith('replace-with')) {
  console.error('SMARTSPECTRA_API_KEY missing in .env');
  process.exit(1);
}

const validationNames = Object.fromEntries(Object.entries(ValidationCode).map(([k, v]) => [v, k]));
const errorNames = Object.fromEntries(Object.entries(SmartSpectraErrorCode).map(([k, v]) => [v, k]));
const statusNames = Object.fromEntries(Object.entries(ProcessingStatus).map(([k, v]) => [v, k]));

const DURATION_MS = Number(process.env.TEST_DURATION_MS ?? 120_000);
const startedAt = Date.now();
let lastReport = 0;
let sawPulse = false;
let sawBreathing = false;
let pulseSamples = 0;
let breathingSamples = 0;

const sdk = new SmartSpectraSDK({
  apiKey,
  requestedMetrics: [MetricType.PULSE_RATE, MetricType.BREATHING_RATE],
  enableTelemetry: false,
});

console.log('SDK version:', SmartSpectraSDK.version);
const cameras = SmartSpectraSDK.availableCameras();
console.log('cameras:', JSON.stringify(cameras));

sdk.on('processingStatus', (s) => console.log(`[status] ${statusNames[s] ?? s}`));
sdk.on('error', (code, message, retryable) => console.log(`[error] ${errorNames[code] ?? code}: ${message} (retryable=${retryable})`));
sdk.on('validationStatus', (code, ts, hint) => console.log(`[validation] ${validationNames[code] ?? code}${hint ? ' — ' + hint : ''}`));
sdk.on('metrics', (buf) => {
  let decoded;
  try { decoded = decodeMetrics(buf); } catch (e) { console.log('[metrics] decode failed:', String(e)); return; }
  const pulse = decoded.cardio?.pulseRate?.at(-1);
  const breathing = decoded.breathing?.rate?.at(-1);
  if (pulse && typeof pulse.value === 'number') { pulseSamples++; sawPulse = true; }
  if (breathing && typeof breathing.value === 'number') { breathingSamples++; sawBreathing = true; }
  const now = Date.now();
  if (now - lastReport >= 10_000) {
    lastReport = now;
    const p = pulse && typeof pulse.value === 'number' ? `${pulse.value.toFixed(1)} bpm (stable=${pulse.stable}, conf=${pulse.confidence})` : 'none';
    const b = breathing && typeof breathing.value === 'number' ? `${breathing.value.toFixed(1)} /min (stable=${breathing.stable}, conf=${breathing.confidence})` : 'none';
    console.log(`[metrics @${Math.round((now - startedAt) / 1000)}s] pulse: ${p} | breathing: ${b} | samples: pulse=${pulseSamples} breathing=${breathingSamples}`);
  }
});

if (cameras.length === 0) throw new Error('No camera device was discovered by SmartSpectra.');
sdk.useCamera(CameraSelection.byId(cameras[0].id), { width: 640, height: 480, fps: 30 });
sdk.start();
console.log('session started; observing for', DURATION_MS / 1000, 's — sit still and face the camera');

setTimeout(async () => {
  console.log(`=== SUMMARY: sawPulse=${sawPulse} sawBreathing=${sawBreathing} pulseSamples=${pulseSamples} breathingSamples=${breathingSamples} ===`);
  try { sdk.stop(); await sdk.stopAsync(); } catch (e) { console.log('stop issue:', String(e)); }
  try { await sdk.destroy(); } catch (e) { /* ignore */ }
  process.exit(sawPulse && sawBreathing ? 0 : 2);
}, DURATION_MS);
