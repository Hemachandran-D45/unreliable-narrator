export {};

export type NarratorSessionResult =
  | { ok: true; expressions?: boolean }
  | { ok: false; message: string };

export type NarratorCapabilities = {
  pulse: boolean;
  breathing: boolean;
  expressions: boolean;
};

export type NarratorFrame = {
  buffer: Uint8Array;
  width: number;
  height: number;
  stride: number;
  pixelFormat: number;
  timestampUs: number;
};

export type NarratorChannel =
  | 'narrator:metrics'
  | 'narrator:validation'
  | 'narrator:error'
  | 'narrator:status'
  | 'narrator:frame'
  | 'narrator:ended'
  | 'narrator:capabilities';

declare global {
  interface Window {
    narratorSpectra: {
      startSession: () => Promise<NarratorSessionResult>;
      stopSession: () => Promise<{ ok: true }>;
      on: (channel: NarratorChannel, callback: (payload: unknown) => void) => () => void;
    };
  }
}
