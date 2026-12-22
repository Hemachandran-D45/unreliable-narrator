# Unreliable Narrator

A tight, signal-responsive noir interrogation built with Electron, React, and the **Presage SmartSpectra SDK** for Round Two of the SmartSpectra SDK Challenge.

You question one suspect (**Mara Voss**) across five evidence topics in a 5-minute scene. Live within-session shifts in your **pulse**, **breathing rate**, and (when authorized for your key) **facial expression classification** can interrupt her dialogue and rewrite clues in your notebook—stamping them **`COMPROMISED`**—before you choose a verdict: **Charge Mara**, **Clear Mara**, or **Confront the Narrator**.

> The narrator is unreliable by design. A signal shift is **not** evidence of fear, bias, deception, intent, or truthfulness. Every accusation and notebook rewrite is local scripted fiction; the game does not know what you feel.

## Run locally

Requirements: Node.js 20+, npm, a webcam, and a SmartSpectra API key.

```sh
npm install
cp .env.example .env
# Set SMARTSPECTRA_API_KEY in .env
npm run dev
```

For a production build and launch:

```sh
npm run build
npm start
```

Run the unit tests and TypeScript checks:

```sh
npm test
npx tsc --noEmit
npm run build:electron
```

### Windows compatibility helpers

- [scripts/patch-esbuild.js](scripts/patch-esbuild.js) (runs on `postinstall`) raises esbuild's transform input-spill threshold so machines whose antivirus holds scan locks on freshly written temp files do not fail `vite build` with `remove <temp>: Access is denied`. It is a no-op elsewhere.
- [scripts/run-electron.mjs](scripts/run-electron.mjs) redirects Windows `TEMP`/`TMP` to a gitignored `.tmp/` directory because Node can write to the system temp folder even when SmartSpectra's native TLS CA writer cannot. It also clears `ELECTRON_RUN_AS_NODE`. Set `UNRELIABLE_STANDARD_ELECTRON=1` to launch Electron without `--in-process-gpu --disable-gpu --no-sandbox`.

## How the signal loop works

1. **Consent gate:** Camera use and the fictional signal mechanic are explained before you check the consent box and open the case.
2. **15-second settling phase:** Establishes a session-only baseline of stable pulse, breathing rate, and (if authorized) expression samples while you read the case briefing. If SmartSpectra needs longer for stable samples, questioning can begin while cues remain in `WAIT` mode.
3. **Live interrogation (5:00):** Five evidence topics (`The Tuesday shift`, `The tide ledger`, `The brass key`, `The dock receipt`, `The 11:40 call`). Each topic reacts once (with an 8-second cooldown) if live deltas cross threshold (`+7 bpm` pulse, `±3.5 /min` breathing, or a confident expression shift from baseline).
4. **The gaslight mechanic:**
   - **Script break:** Topic-specific interruption from Mara tailored to the exact signal that shifted.
   - **Notebook corruption:** The original neutral clue is visibly struck through while the biased rewrite glitches in underneath, stamped **`COMPROMISED`** (or **`DEMO`** when using the scripted preview button).
   - **Escalating tension:** The interrogation room vignette and lamp warmth shift as 0 → 5 clues become compromised.
5. **Verdict & Debrief:** Choose **Charge Mara Voss**, **Clear Mara Voss**, or **Confront the Narrator** to view an epilogue tailored to your choices plus a side-by-side audit of every clean vs. rewritten clue.

## Architecture & SDK integration

- **Electron main process ([electron/main.ts](electron/main.ts)):** Owns the `SmartSpectraSDK` session (`@smartspectra/node-sdk`), selects the first discovered Windows camera by device ID at 640×480 and 30 FPS, requests `[PULSE_RATE, BREATHING_RATE, EXPRESSIONS]` with automatic fallback to `[PULSE_RATE, BREATHING_RATE]` if a key lacks expression authorization, decodes protobuf payloads via `decodeMetrics` from `@smartspectra/node-sdk/messages`, and streams throttled `videoOutput` frames (~15 FPS) over IPC.
- **Preload bridge ([electron/preload.ts](electron/preload.ts)):** Exposes a narrow allow-listed `window.narratorSpectra` API with `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`.
- **Renderer ([src/App.tsx](src/App.tsx), [src/signalTracker.ts](src/signalTracker.ts), [src/story.ts](src/story.ts)):** Renders the pixel-format-aware canvas preview (`kRGB`, `kBGR`, `kRGBA`, `kBGRA`), tracks session-only baselines and cooldowns, and drives local scripted branches.

## Consent, retention, and telemetry

- The camera starts only after explicit consent and clicking **Open the case**.
- No video, biometric readings, or baselines are recorded or persisted. Everything lives in memory and is cleared immediately when you end the case or reach the debrief.
- SDK telemetry is explicitly disabled (`enableTelemetry: false`). SmartSpectra still requires network access to validate your API key and subscription. See the [SmartSpectra telemetry & privacy docs](https://presagetech.com/docs/smartspectra-sdk/telemetry-and-privacy).
- No biometric data is sent to an LLM or any external narrative service.
- Your API key stays in the gitignored `.env` file. Do not commit or distribute builds containing a personal key.

## Live diagnostic script

To verify your API key, camera, and live metrics outside Electron:

```sh
node scripts/signal-live-test.cjs
```

## Submission checklist

- [x] Consent gate, 15s baseline phase, 5-topic noir interrogation, topic-specific script breaks, before/after notebook corruption, verdict & debrief reveal, and session clearing.
- [x] Signal-tracker unit tests (7/7 passing), TypeScript checks, and production build.
- [ ] Run a live webcam session on an unrestricted machine (or with a writable `%TEMP%`) to confirm live pulse/breathing/expression triggers and preview frame orientation.
- [ ] Record a 60–90s demo video showing consent, live signals, a real sensor-triggered rewrite, the debrief reveal, and session clearing.
- [ ] Publish a clean public repository (without `.env`) and submit on DEV with `#presagechallenge` before **December 27, 2026 11:59 PM PT**.
