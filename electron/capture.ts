// Windows desktop capture. One process per consented session.
import 'dotenv/config';
import { SmartSpectraSDK, CameraSelection, MetricType, PixelFormat, ValidationCode } from '@smartspectra/node-sdk';
import { decodeMetrics, Metrics } from '@smartspectra/node-sdk/messages';

const send = (kind: string, data: unknown) => {
  if (process.connected) process.send?.({kind, data});
};
const sdk = new SmartSpectraSDK({
  apiKey: process.env.SMARTSPECTRA_API_KEY!,
  requestedMetrics: process.argv.includes('--pulse-only') ? [MetricType.PULSE_RATE] : [MetricType.PULSE_RATE, MetricType.BREATHING_RATE],
  enableTelemetry: false,
});
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(0), 2500).unref();
  try { await sdk.stopAsync(); } catch {}
  try { await sdk.destroy(); } finally { process.exit(0); }
}
process.once('disconnect', stop);
process.once('message', stop);
let last = 0;
let dim = false;
let validation = '';
sdk.on('validationStatus', (code, _ts, hint) => {
  const name = Object.keys(ValidationCode).find(k => ValidationCode[k as keyof typeof ValidationCode] === code) || String(code);
  if (name === validation) return;
  validation = name;
  send('validation', {code: name, hint: name === 'kChestNotVisible' ? 'Lean back until your face, shoulders and upper chest are in view.' : name === 'kNoFaceFound' && dim ? 'Preview is dim. Check the shutter and light your face from the front.' : hint || name});
});
sdk.on('metrics', bytes => {
  try { send('metrics', Metrics.toObject(decodeMetrics(bytes), { longs: String })); }
  catch { send('error', {message: 'Unable to read SmartSpectra measurements.'}); }
});
sdk.on('error', (code) => send('error', {message: 'Camera SDK error ' + code + '. Check the camera and key.'}));
sdk.on('videoOutput', (bytes, w, h, stride, format) => {
  if (Date.now() - last < 125 || stopping) return;
  last = Date.now();
  const step = format === PixelFormat.kRGBA || format === PixelFormat.kBGRA ? 4 : 3;
  const swap = format === PixelFormat.kBGR || format === PixelFormat.kBGRA;
  const width = Math.min(480, w);
  const height = Math.max(1, Math.round(h * width / w));
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = Math.floor(y * h / height) * stride + Math.floor(x * w / width) * step;
      const j = (width * y + x) * 4;
      pixels[j] = bytes[i + (swap ? 2 : 0)];
      pixels[j+1] = bytes[i+1];
      pixels[j+2] = bytes[i + (swap ? 0 : 2)];
      pixels[j+3] = 255;
    }
  }
  let sum = 0;
  for (let i = 0; i < pixels.length; i += 4) sum += pixels[i] + pixels[i+1] + pixels[i+2];
  const dark = sum / (width * height * 3) < 40;
  if (dark !== dim && validation === 'kNoFaceFound') {
    send('validation', {code:validation, hint: dark
      ? 'Preview is dim. Check the camera shutter and light your face from the front.'
      : 'No face found. Center your face in the preview.'});
  }
  dim = dark;
  send('preview', { pixels, width, height });
});
try {
  const camera = SmartSpectraSDK.availableCameras()[0];
  if (!camera) throw Error('No webcam found');
  sdk.useCamera(CameraSelection.byId(camera.id), {width:1280, height:720, fps:30});
  sdk.start();
} catch {
  send('error', {message: 'Could not start the first SDK webcam. Close other camera apps or select another input.'});
}
