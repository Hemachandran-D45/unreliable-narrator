# DEV Submission Draft — Unreliable Narrator

**Status:** draft only. Do not publish until the public repository URL and a real live-camera demo video are ready, and the SDK behavior has been verified with the submitter's own key and camera.

**Suggested title:** Unreliable Narrator: A Noir Interrogation That Rewrites Its Clues

## What I Built

Unreliable Narrator is a short, one-suspect noir interrogation built with Electron, React, and the Presage SmartSpectra SDK. Across five evidence topics, stable changes in live camera-derived signals can interrupt Mara Voss's dialogue and rewrite a clue in the player's notebook.

The narrator is meant to be unreliable. The game cannot know what a player feels, thinks, or whether they are truthful. Signal-triggered accusations are scripted fiction, not an assessment.

## Demo

<!-- Replace with a public demo video URL after recording a real camera session. Show consent, the active-camera indicator, stable signal data, a sensor-triggered fictional reaction, the rewritten clue, and ending the session. -->

Demo video: **TODO — record and add public link**

## Code

<!-- Replace with the standalone public repository URL after publishing it. -->

Code repository: **TODO — publish repository and add URL**

To run locally, install Node.js 20+ and npm, set `SMARTSPECTRA_API_KEY` in `.env`, run `npm install`, then `npm run dev`. See the repository README for details.

## How It Responds to Human Signals

SmartSpectra streams pulse, breathing rate, HRV, and facial-expression classifications into a local signal tracker. The first 15 seconds are a settling period; story cues wait for enough stable, confident pulse and breathing samples. A within-session signal change can trigger one scripted line and rewrite the current fictional clue. HRV is displayed as supplementary context and does not trigger dialogue. The app does not use an LLM and does not send biometrics to a narrative service.

## Prize Categories

Best Game or Interactive Experience.

## Consent and Data Handling

Camera use and the signal-responsive fictional mechanic are explained before the player opts in. The camera starts only after consent and the player opens the case. The app processes the live stream through SmartSpectra and does not record or save video. Signals, baselines, and clue changes are held in memory only and cleared when the player ends the case. SmartSpectra SDK telemetry is explicitly disabled with `enableTelemetry: false`. The SDK still needs network access to validate the API key and subscription. No readings are sent to an LLM or other story service.

The dialogue may make fictional accusations, but the app does not claim to detect emotions, bias, deception, intent, or truthfulness. SmartSpectra signals are used for general informational interaction, not medical diagnosis or treatment.

## Agent Session (optional)

<!-- Add the Codex chat link only if the submission form requests it and the submitter chooses to share it. -->
