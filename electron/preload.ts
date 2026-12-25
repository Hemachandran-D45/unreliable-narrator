import { contextBridge, ipcRenderer } from 'electron';

const FORWARD_CHANNELS = [
  'narrator:preview',
  'narrator:metrics',
  'narrator:validation',
  'narrator:error',
  'narrator:status',
  'narrator:ended',
  'narrator:capabilities',
] as const;

contextBridge.exposeInMainWorld('narratorSpectra', {
  input: (pixels: Uint8Array, timestamp: number) => ipcRenderer.invoke('narrator:input', pixels, timestamp),
  windows: process.platform === 'win32',
  startSession: (native = false, pulseOnly = false) => ipcRenderer.invoke('narrator:startSession', native, pulseOnly),
  stopSession: () => ipcRenderer.invoke('narrator:stopSession'),
  on: (channel: string, callback: (payload: unknown) => void): (() => void) => {
    if (!(FORWARD_CHANNELS as readonly string[]).includes(channel)) {
      throw new Error(`Unknown narratorSpectra channel: ${channel}`);
    }
    const listener = (_event: unknown, payload: unknown) => callback(payload);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
});
