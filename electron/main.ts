import 'dotenv/config';
import path from 'node:path';
import { app, BrowserWindow, ipcMain } from 'electron';
import {
  SmartSpectraSDK,
  MetricType,
  PixelFormat,
  ValidationCode,
  SmartSpectraErrorCode,
  ProcessingStatus,
} from '@smartspectra/node-sdk';
import { decodeMetrics, Metrics } from '@smartspectra/node-sdk/messages';

const validationNames = Object.fromEntries(Object.entries(ValidationCode).map(([k, v]) => [v, k]));
const errorNames = Object.fromEntries(Object.entries(SmartSpectraErrorCode).map(([k, v]) => [v, k]));

const FULL_METRICS = [MetricType.PULSE_RATE, MetricType.BREATHING_RATE, MetricType.EXPRESSIONS];
const LIGHT_METRICS = [MetricType.PULSE_RATE, MetricType.BREATHING_RATE];

let session: SmartSpectraSDK | null = null;
let sessionWindow: BrowserWindow | null = null;
let generation = 0;
let draining = Promise.resolve();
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

let nativeActive = false;
let closed: (() => void) | undefined;
let lastFrame = 0;
let watchdog: NodeJS.Timeout;
process.on('message', msg => {
  if (!msg || typeof msg !== 'object' || !('kind' in msg)) return;
  if (msg.kind === 'closed') {
    clearInterval(watchdog);
    closed?.();
    closed = undefined;
    if (nativeActive) forward('narrator:error', {message:'Camera process ended.'});
    nativeActive = false;
    return;
  }
  if (!nativeActive || !('data' in msg) || typeof msg.kind !== 'string') return;
  const {kind, data} = msg;
  if (process.argv.includes('--check-game') && kind === 'validation')
    console.log('SDK validation', (data as {code:string}).code);
  if (kind === 'preview') lastFrame = Date.now();
  if (['preview','metrics','validation','error'].includes(kind)) forward('narrator:' + kind, data);
});

function startNative(pulseOnly: boolean) {
  if (!process.send || !process.connected || !process.env.SMARTSPECTRA_API_KEY) throw Error('Use npm start and configure your SmartSpectra key.');
  nativeActive = true;
  lastFrame = Date.now();
  watchdog = setInterval(() => {
    if (Date.now() - lastFrame > 20000)
      forward('narrator:error', {message: 'No camera frames received. Check the shutter or select another input.'});
  }, 1000);
  process.send(pulseOnly ? 'pulse' : 'capture', (error) => {
    if (!error || !nativeActive) return;
    nativeActive = false;
    clearInterval(watchdog);
    forward('narrator:error', {message: 'The camera launcher disconnected. Close the game and reopen it with npm start.'});
  });
  forward('narrator:capabilities', {pulse:true, breathing:!pulseOnly, expressions:false});
  return {ok:true, expressions:false};
}

async function stopSession(): Promise<void> {
  generation++;
  if (nativeActive) {
    nativeActive = false;
    clearInterval(watchdog);
    draining = new Promise<void>(resolve => { closed = resolve; });
    if (process.connected && process.send) {
      process.send('stop', (error) => {
        if (error) { closed?.(); closed = undefined; }
      });
    } else {
      closed?.();
      closed = undefined;
    }
    return draining;
  }
  const current = session;
  session = null;
  if (!current) return draining;
  stoppingSession = true;
  try {
    draining = teardownSdk(current);
    await draining;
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
    if (session !== sdk) return;
    forward('narrator:validation', { code: validationNames[code] ?? code, hint });
  });

  sdk.on('metrics', (buffer) => {
    if (session !== sdk) return;
    try {
      forward('narrator:metrics', Metrics.toObject(decodeMetrics(buffer), { longs: String }));
    } catch (err) {
      forward('narrator:error', {
        message: `Signal payload could not be decoded: ${String(err)}`,
        retryable: false,
      });
    }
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
      const token = generation;
      draining = teardownSdk(sdk);
      void draining.then(async () => {
        if (generation !== token) return;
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
    sdk.useCustomInput();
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
  const token = ++generation;
  await draining;
  if (token !== generation) throw new Error('Start cancelled');

  try {
    const result = await launchSdk(apiKey, true);
    forward('narrator:capabilities', { pulse: true, breathing: true, expressions: result.expressions });
    return result;
  } catch (err) {
    const errorCode = (err as { code?: number } | null)?.code;
    if (token === generation && errorCode === SmartSpectraErrorCode.kMetricNotAuthorized) {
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

  ipcMain.handle('narrator:input', (event, pixels: Uint8Array, timestamp: number) => {
    if (!session || event.sender !== sessionWindow?.webContents ||
        event.senderFrame !== event.sender.mainFrame || !(pixels instanceof Uint8Array) ||
        pixels.length !== 640 * 480 * 4 || !Number.isSafeInteger(timestamp)) return false;
    return session.sendFrame(pixels, 640, 480, 640 * 4, PixelFormat.kRGBA, timestamp);
  });

  ipcMain.handle('narrator:startSession', async (event, native: boolean, pulseOnly: boolean) => {
    if (event.sender !== sessionWindow?.webContents || event.senderFrame !== event.sender.mainFrame)
      return { ok: false, message: 'Unknown camera client' };
    try {
      const before = generation;
      await draining;
      if (generation !== before || nativeActive || session) throw Error('Camera busy or start cancelled.');
      if (native === true && process.platform === 'win32') return startNative(pulseOnly === true);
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

  const contents = sessionWindow.webContents;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', event => event.preventDefault());
  contents.on('render-process-gone', () => void stopSession());
  contents.on('did-start-navigation', (_event, _url, inPlace, main) => {
    if (main && !inPlace) void stopSession();
  });
  contents.session.setPermissionRequestHandler((sender, permission, respond, details) => {
    respond(sender === contents && permission === 'media' && details.isMainFrame && 'mediaTypes' in details &&
      details.mediaTypes?.length === 1 && details.mediaTypes[0] === 'video');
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

if (process.argv.includes('--check-game')) require('../scripts/check-game.cjs');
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
