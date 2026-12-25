# DEV Submission Draft — Unreliable Narrator

**Status** Draft pending live proof and video.
**Deadline:** December 27, 2026 11:59 PM PT (`#presagechallenge`)

**Suggested title:** Unreliable Narrator: A Noir Interrogation That Gaslights You Using Your Own Pulse

## What I Built

**Unreliable Narrator** is a tight, 5-minute noir interrogation game built with Electron, React, and the **Presage SmartSpectra SDK**. You question one prime suspect—**Mara Voss**—across five evidence topics.

Instead of pretending to build a lie detector, this game turns physiological sensing into the *literary twist*: the narrator is **unreliable by design**. Two qualifying readings can interrupt Mara and rewrite the active clue. You get one objection. Identify the invented claim and the original goes back into evidence. Pick a documented fact and the accusation stands. You can also seal one original to unlock a follow-up lead. Which piece of evidence would you trust a second time?

When you call the verdict (**Charge Mara Voss**, **Clear Mara Voss**, or **Confront the Narrator**), the game reveals a side-by-side **Case Debrief** showing every clean vs. corrupted note so you can see exactly how uncertain evidence got warped mid-scene.

## Demo

<!-- Replace with a public 60–90s video URL after recording a real webcam session -->
Demo video: **TODO — record and add public link**

Open with ten continuous seconds of live play. Show a measured change, Mara interrupting and the same clue being crossed out. Then show consent, camera setup, baseline, sealing one original, the verdict and camera shutdown.

## Code

Code repository [Unreliable Narrator](https://github.com/Hemachandran-D45/unreliable-narrator)

Run locally: install Node.js 20+ and npm, copy `.env.example` to `.env` with your `SMARTSPECTRA_API_KEY`, run `npm install`, then `npm run dev` (or `npm run build && npm start`).

## How It Responds to Human Signals

- **Baseline (at least 15s)** Collects stable, confidence-gated `PULSE_RATE`, `BREATHING_RATE`, and (when authorized for the API key) `EXPRESSIONS` samples via `@smartspectra/node-sdk` (Windows native capture supports pulse alone or pulse and breathing, Electron camera mode also requests expressions), with automatic fallback to pulse + breathing if expressions are not authorized.
- **Trigger thresholds:** Each topic can be flagged **`COMPROMISED`** once (8-second cooldown) when pulse rises `≥ +7 bpm`, breathing shifts `≥ ±3.5 /min`, or the dominant confident expression changes from baseline.
- **No LLM egress:** All dialogue interruptions and notebook rewrites are local scripted branches.
- **Preview & transparency:** Only camera-free rehearsal offers a **Demo cue** to preview the mechanic without a live trigger and is explicitly stamped `DEMO` rather than `COMPROMISED`.

## Prize Categories

- Best Overall Human-Sensing App
- Best Game or Interactive Experience

## Consent and Data Handling

- Camera capture starts only after checking the consent box and clicking **Open the case**.
- No video, biometric readings, or baselines are recorded or persisted. Raw readings, baselines, and frames stay strictly in memory and are discarded on session cleanup. The debrief keeps the fictional edits and their cue types until restart.
- SmartSpectra SDK telemetry is explicitly disabled (`enableTelemetry: false`). The SDK still requires network access to validate the API key and subscription.
- All accusations are scripted fiction. Physiological shifts cannot detect emotions, bias, deception, intent, or truthfulness, and SmartSpectra signals are not used for medical diagnosis or treatment.
