# Unreliable Narrator

A short, signal-responsive noir interrogation built with Electron, React, and the Presage SmartSpectra SDK. You question one suspect across five evidence topics. Stable within-session signal changes can alter a line of dialogue and rewrite a fictional notebook clue.

The narrator is unreliable by design. A signal shift is not evidence of fear, bias, deception, intent, or truthfulness. Expressions are SDK classifications, not a dedicated micro-expression or lie-detection signal. The game makes fictional accusations; it does not know what the player feels.

## Run locally

Requirements: Node.js 20+, npm, a webcam, and a SmartSpectra API key provisioned for cardio, breathing, and face metrics.

```sh
npm install
cp .env.example .env
# Set SMARTSPECTRA_API_KEY in .env
npm run dev
```

For a built local run, use `npm run build` followed by `npm start`.

The briefing explains camera use and the fictional signal mechanic before the app offers the camera session. Electron grants video-only media permission to the bundled UI and the exact local dev origin. The UI shows a live camera preview, active camera state, and an end-session control.

## Signal loop

- The first 15 seconds are a settling phase while the player reads the case briefing; the continue button stays disabled until it completes.
- SmartSpectra requires longer windows for stable measurements: breathing may take about 30 seconds and HRV about 60 seconds. After 15 seconds, the game continues while it waits for enough stable samples; signal-based story cues stay inactive until pulse and breathing baselines are ready.
- Stable pulse and breathing deltas and a stable expression-category shift can trigger one fictional reaction per evidence topic, with an eight-second cooldown.
- HRV is shown as a supplementary signal but does not trigger dialogue.
- The demo cue previews the narrative twist and is explicitly marked as scripted, not sensor data.
- The dialogue and notebook reactions are local scripted branches. No biometric data is sent to an LLM or other narrative service.

## Consent, retention, and SDK telemetry

- Camera use and the signal-reactive fictional mechanic are explained before consent. The app does not start the camera until the player checks the consent box and opens the case.
- The game does not record or persist video or biometric readings. Baselines, deltas, and clue changes live in memory and are cleared when the player ends the case.
- SDK telemetry is explicitly disabled with `enableTelemetry: false`. SmartSpectra still requires network access to validate the key and subscription. See the [SDK telemetry and privacy docs](https://presagetech.com/docs/smartspectra-sdk/telemetry-and-privacy).
- The API key remains in the ignored `.env` file. Do not distribute a build containing your personal key.

## SDK integration

The renderer uses `SmartSpectraSDK`, `cardioMetrics`, `breathingMetrics`, and `faceMetrics` from `@smartspectra/node-sdk/renderer`, and decodes payloads through `@smartspectra/node-sdk/messages`. The Electron main process binds the SDK IPC bridge; the SDK manages the camera stream and emits metrics, validation guidance, and errors. See the [official Node.js/Electron guide](https://presagetech.com/docs/smartspectra-sdk/nodejs) and [metrics reference](https://presagetech.com/docs/smartspectra-sdk/nodejs/metrics).

## Submission checklist

- [ ] Verify live readings and story triggers with a personal SmartSpectra key and webcam.
- [ ] Record a short demo showing consent, stable live signals, an altered clue, and session clearing.
- [ ] Create a public standalone repository and add its URL here.
- [ ] Publish the DEV submission post with `#presagechallenge`, documenting consent, retention/deletion, and telemetry.

See [TRACKER.md](TRACKER.md) for remaining work.
