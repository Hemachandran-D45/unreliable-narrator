import 'dotenv/config';
import path from 'node:path';
import { app, BrowserWindow, ipcMain } from 'electron';
import {
  SmartSpectraSDK,
  MetricType,
  CameraSelection,
  ValidationCode,
  SmartSpectraErrorCode,
  ProcessingStatus,
} from '@smartspectra/node-sdk';
import { decodeMetrics } from '@smartspectra/node-sdk/messages';

const validationNames = Object.fromEntries(Object.entries(ValidationCode).map(([k, v]) => [v, k]));
const errorNames = Object.fromEntries(Object.entries(SmartSpectraErrorCode).map(([k, v]) => [v, k]));

const FULL_METRICS = [MetricType.PULSE_RATE, MetricType.BREATHING_RATE, MetricType.EXPRESSIONS];
const LIGHT_METRICS = [MetricType.PULSE_RATE, MetricType.BREATHING_RATE];

let session: SmartSpectraSDK | null = null;
let sessionWindow: BrowserWindow | null = null;
let lastFrameSentAt = 0;
let stoppingSession = false;
let ipcRegistered = false;
let expressionsFallbackUsed = false;

function forward(channel: string, payload: unknown) {
  try {
    if (sessionWindow && !sessionWindow.isDestroyed()) {
      sessionWindow.webContents.send(channel, payload);
    }
  } catch {
    // Window may be closing mid-session.
  }
}

async function teardownSdk(sdk: SmartSpectraSDK): Promise<void> {
  try {
    await sdk.stopAsync();
  } catch {
    // Native pipeline may already be idle/errored; destroy still runs below.
  }
  try {
    await sdk.destroy();
  } catch {
    // Idempotent best-effort teardown.
  }
}

async function stopSession(): Promise<void> {
  const current = session;
  session = null;
  if (!current) return;
  stoppingSession = true;
  try {
    await teardownSdk(current);
  } finally {
    stoppingSession = false;
  }
}

async function launchSdk(apiKey: string, includeExpressions: boolean): Promise<{ ok: true; expressions: boolean }> {
  const requestedMetrics = includeExpressions ? FULL_METRICS : LIGHT_METRICS;
  const sdk = new SmartSpectraSDK({
    apiKey,
    requestedMetrics,
    enableTelemetry: false,
  });

  let sawActiveStatus = false;

  sdk.on('processingStatus', (status) => {
    forward('narrator:status', { status });
    if (status === ProcessingStatus.kStarting || status === ProcessingStatus.kRunning) {
      sawActiveStatus = true;
      return;
    }
    const isTerminal = (status === ProcessingStatus.kIdle && sawActiveStatus) || status === ProcessingStatus.kError;
    if (isTerminal && !stoppingSession && session === sdk) {
      session = null;
      void sdk.destroy().catch(() => { /* best effort */ });
      forward('narrator:ended', { status });
    }
  });

  sdk.on('validationStatus', (code, _timestampUs, hint) => {
    forward('narrator:validation', { code: validationNames[code] ?? code, hint });
  });

  sdk.on('metrics', (buffer) => {
    if (session !== sdk) return;
    try {
      forward('narrator:metrics', decodeMetrics(buffer));
    } catch (err) {
      forward('narrator:error', {
        message: `Signal payload could not be decoded: ${String(err)}`,
        retryable: false,
      });
    }
  });

  sdk.on('videoOutput', (buf, width, height, stride, pixelFormat, timestampUs) => {
    if (session !== sdk) return;
    // Throttle to ~10 FPS and 2x-downsample large RGB/BGR frames for smooth IPC
    // since the on-device preview panel is compact (~320px wide).
    const now = Date.now();
    if (now - lastFrameSentAt < 100) return;
    lastFrameSentAt = now;

    if ((pixelFormat === 0 || pixelFormat === 1) && width >= 960 && height >= 540) {
      const outW = Math.floor(width / 2);
      const outH = Math.floor(height / 2);
      const outStride = outW * 3;
      const outBuf = new Uint8Array(outH * outStride);
      for (let y = 0; y < outH; y++) {
        const srcRow = (y * 2) * stride;
        const dstRow = y * outStride;
        for (let x = 0; x < outW; x++) {
          const srcIdx = srcRow + (x * 2) * 3;
          const dstIdx = dstRow + x * 3;
          outBuf[dstIdx] = buf[srcIdx];
          outBuf[dstIdx + 1] = buf[srcIdx + 1];
          outBuf[dstIdx + 2] = buf[srcIdx + 2];
        }
      }
      forward('narrator:frame', {
        buffer: outBuf,
        width: outW,
        height: outH,
        stride: outStride,
        pixelFormat,
        timestampUs,
      });
      return;
    }

    forward('narrator:frame', {
      buffer: new Uint8Array(buf),
      width,
      height,
      stride,
      pixelFormat,
      timestampUs,
    });
  });

  sdk.on('error', (code, message, retryable) => {
    if (session !== sdk) return;
    if (
      includeExpressions
      && !expressionsFallbackUsed
      && code === SmartSpectraErrorCode.kMetricNotAuthorized
    ) {
      expressionsFallbackUsed = true;
      session = null;
      void teardownSdk(sdk).then(async () => {
        try {
          const fallback = await launchSdk(apiKey, false);
          forward('narrator:capabilities', {
            pulse: true,
            breathing: true,
            expressions: fallback.expressions,
          });
          forward('narrator:validation', {
            code: 'EXPRESSIONS_FALLBACK',
            hint: 'Expressions are not authorized for this key; continuing with pulse and breathing.',
          });
        } catch (err) {
          forward('narrator:error', {
            message: err instanceof Error ? err.message : String(err),
            retryable: true,
          });
        }
      });
      return;
    }
    forward('narrator:error', { code: errorNames[code] ?? code, message, retryable });
  });

  try {
    const cameras = SmartSpectraSDK.availableCameras();
    if (cameras.length === 0) throw new Error('No camera device was discovered by SmartSpectra.');
    sdk.useCamera(CameraSelection.byId(cameras[0].id), { width: 640, height: 480, fps: 30 });
    sdk.start();
    // Only commit the active session reference after start() succeeds so a
    // synchronous failure never leaves the app stuck in "already running".
    session = sdk;
  } catch (err) {
    await teardownSdk(sdk);
    throw err;
  }

  return { ok: true, expressions: includeExpressions };
}

async function beginSession(): Promise<{ ok: true; expressions: boolean }> {
  const apiKey = process.env.SMARTSPECTRA_API_KEY;
  if (!apiKey || apiKey.startsWith('replace-with')) {
    throw new Error('SMARTSPECTRA_API_KEY is not set. Add your key to the ignored .env file.');
  }
  if (session) {
    throw new Error('A signal session is already running.');
  }

  expressionsFallbackUsed = false;
  lastFrameSentAt = 0;

  try {
    const result = await launchSdk(apiKey, true);
    forward('narrator:capabilities', { pulse: true, breathing: true, expressions: result.expressions });
    return result;
  } catch (err) {
    const errorCode = (err as { code?: number } | null)?.code;
    if (errorCode === SmartSpectraErrorCode.kMetricNotAuthorized) {
      expressionsFallbackUsed = true;
      const fallback = await launchSdk(apiKey, false);
      forward('narrator:capabilities', { pulse: true, breathing: true, expressions: false });
      return fallback;
    }
    throw err;
  }
}

function registerIpcHandlers() {
  if (ipcRegistered) return;
  ipcRegistered = true;

  ipcMain.handle('narrator:startSession', async () => {
    try {
      return await beginSession();
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('narrator:stopSession', async () => {
    await stopSession();
    return { ok: true };
  });
}

function createWindow() {
  registerIpcHandlers();

  sessionWindow = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 980,
    minHeight: 720,
    backgroundColor: '#111316',
    title: 'Unreliable Narrator — Case 07-A',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (process.argv.includes('--dev')) {
    void sessionWindow.loadURL('http://127.0.0.1:5173');
  } else {
    void sessionWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  sessionWindow.on('closed', () => {
    sessionWindow = null;
    void stopSession();
  });
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
app.on('before-quit', () => {
  void stopSession();
});
