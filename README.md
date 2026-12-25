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

## Play a case

Choose **Rehearse the case** for a scripted walkthrough without a camera or key. Only rehearsal exposes the Demo cue. For live play, check consent, select a camera if available and open the case. Allow camera access and keep your face evenly lit.

The 15-second timer is a minimum. SmartSpectra needs at least two stable samples per requested vital. On Windows you can select pulse only before opening the case. Keep your face and shoulders in view even in this mode. Multiple-face detection ends capture and requires fresh consent. You can question Mara while waiting. LIVE requires a baseline and recent readings. The HUD smooths up to six numeric samples. A rewrite needs two qualifying samples within five seconds, on the same topic, with pulse up at least 7 bpm, breathing changing at least 3.5/min in the same direction, or the same changed expression class. An eight-second cooldown follows a cue. Expression cues require an expression baseline and key access.

When Mara interrupts, challenge one invented claim per case. A successful objection restores the original and removes that edit from the verdict count. The debrief retains both versions for comparison.

Seal one original clue before the verdict. Its follow-up appears in the debrief alongside the edits. Try the key and the receipt on different runs.

## Capture and launch

On Windows the first choice uses the first SDK webcam through a dedicated Node process. It requests pulse and breathing by default. The pulse-only option requests just pulse. The launcher sends a small in-memory preview and measurements to the game. Ending a session closes the worker, with a forced shutdown after 3.5 seconds if the native SDK stalls. If the preview is dark, check the shutter and front lighting. If SmartSpectra reports no face, center yourself in the frame.

The Electron option uses the selected browser camera and sends frames through the preload bridge to SmartSpectra custom input. This option also requests expressions, with a retry without expressions on metric authorization failure. It can be unavailable if the OS denies Electron camera access. The game never switches cameras automatically after a denial.

Windows uses a writable project-local .tmp folder. The standard launcher keeps sandboxing enabled. On the development Windows machine, the normal launch exited early. After building, `npm run start:compat` runs the local production files with GPU acceleration and Chromium sandboxing disabled. Only use this fallback with trusted local code.

After building, run `node scripts/run-electron.mjs --check-game` to exercise rehearsal through restart. On the development Windows host, use `npm run start:compat -- --check-game` for rehearsal. Adding `--live` explicitly authorizes the automated camera check, including the consent click. It requires a person in frame and a real threshold crossing. It exits after the check or timeout.

## Consent, retention, and telemetry

- The camera starts only after explicit consent and clicking **Open the case**.
- No video, biometric readings, or baselines are recorded or persisted. Cleanup drops references to frames, readings and baselines. The debrief retains story edits, cue types and the sealed clue until restart.
- SDK telemetry is explicitly disabled (`enableTelemetry: false`). SmartSpectra still requires network access to validate your API key and subscription. See the [SmartSpectra telemetry & privacy docs](https://presagetech.com/docs/smartspectra-sdk/telemetry-and-privacy).
- No biometric data is sent to an LLM or any external narrative service.
- Your API key stays in the gitignored `.env` file. Do not commit or distribute builds containing a personal key.

## Submission checklist

- [ ] Verify a real camera-triggered rewrite and camera release on the demo machine.
- [ ] Record a 60–90s demo video showing consent, live signals, a real sensor-triggered rewrite, the debrief reveal, and session clearing.
- [ ] Submit on DEV with `#presagechallenge` before **December 27, 2026 11:59 PM PT**.
