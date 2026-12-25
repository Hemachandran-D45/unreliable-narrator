export {};

export type NarratorSessionResult =
  | { ok: true; expressions?: boolean }
  | { ok: false; message: string };

export type NarratorCapabilities = {
  pulse: boolean;
  breathing: boolean;
  expressions: boolean;
};

export type NarratorChannel =
  | 'narrator:preview'
  | 'narrator:metrics'
  | 'narrator:validation'
  | 'narrator:error'
  | 'narrator:status'
  | 'narrator:ended'
  | 'narrator:capabilities';

declare global {
  interface Window {
    narratorSpectra: {
      input: (pixels: Uint8Array, timestamp: number) => Promise<boolean>;
      windows: boolean;
      startSession: (native?: boolean, pulseOnly?: boolean) => Promise<NarratorSessionResult>;
      stopSession: () => Promise<{ ok: true }>;
      on: (channel: NarratorChannel, callback: (payload: unknown) => void) => () => void;
    };
  }
}
