import { contextBridge, ipcRenderer } from 'electron';

const FORWARD_CHANNELS = [
  'narrator:metrics',
  'narrator:validation',
  'narrator:error',
  'narrator:status',
  'narrator:frame',
  'narrator:ended',
  'narrator:capabilities',
] as const;

contextBridge.exposeInMainWorld('narratorSpectra', {
  startSession: () => ipcRenderer.invoke('narrator:startSession'),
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
