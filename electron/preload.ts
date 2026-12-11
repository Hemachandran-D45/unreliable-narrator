import { contextBridge } from 'electron';
import '@smartspectra/node-sdk/preload';

contextBridge.exposeInMainWorld('breathbloomConfig', {
  apiKey: process.env.SMARTSPECTRA_API_KEY ?? '',
});
