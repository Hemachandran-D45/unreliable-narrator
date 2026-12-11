import { contextBridge } from 'electron';
import '@smartspectra/node-sdk/preload';

contextBridge.exposeInMainWorld('narratorConfig', {
  apiKey: process.env.SMARTSPECTRA_API_KEY ?? '',
});
