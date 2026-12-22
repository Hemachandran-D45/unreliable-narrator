# DEV Submission Draft — Unreliable Narrator

**Status:** ready for final live-camera demo video + public repo URL.
**Deadline:** December 27, 2026 11:59 PM PT (`#presagechallenge`)

**Suggested title:** Unreliable Narrator: A Noir Interrogation That Gaslights You Using Your Own Pulse

## What I Built

**Unreliable Narrator** is a tight, 5-minute noir interrogation game built with Electron, React, and the **Presage SmartSpectra SDK**. You question one prime suspect—**Mara Voss**—across five evidence topics.

Instead of pretending to build a lie detector, this game turns physiological sensing into the *literary twist*: the narrator is **unreliable by design**. When your live pulse, breathing rate, or facial expression shifts away from your session baseline, Mara immediately breaks script on that exact topic and your case notebook visibly glitches—crossing out the neutral clue and rewriting it to lean guilty.

When you call the verdict (**Charge Mara Voss**, **Clear Mara Voss**, or **Confront the Narrator**), the game reveals a side-by-side **Case Debrief** showing every clean vs. corrupted note so you can see exactly how uncertain evidence got warped mid-scene.

## Demo

<!-- Replace with a public 60–90s video URL after recording a real webcam session -->
Demo video: **TODO — record and add public link**

Recommended 75-second demo shot list:
1. **0:00–0:10** Briefing + explicit consent screen (`enableTelemetry: false`, fictional effect disclaimer).
2. **0:10–0:25** 15-second baseline phase with live camera preview and `CAMERA ACTIVE` indicator.
3. **0:25–0:50** Interrogation: question topics, watch live Δ Pulse / Δ Breathing / Expression update, catch a **live signal shift** trigger Mara's topic-specific script break and strike through / rewrite the clue as `COMPROMISED`.
4. **0:50–1:05** Show room tension escalating across multiple clues, then pick **Confront the Narrator** (or Charge Mara) to reveal the side-by-side debrief audit.
5. **1:05–1:15** Show `CAMERA OFF` + memory cleared confirmation.

## Code

<!-- Replace with public standalone GitHub URL -->
Code repository: **TODO — publish repository and add URL**

Run locally: install Node.js 20+ and npm, copy `.env.example` to `.env` with your `SMARTSPECTRA_API_KEY`, run `npm install`, then `npm run dev` (or `npm run build && npm start`).

## How It Responds to Human Signals

- **Baseline (first 15s):** Collects stable, confidence-gated `PULSE_RATE`, `BREATHING_RATE`, and (when authorized for the API key) `EXPRESSIONS` samples via `@smartspectra/node-sdk` in the Electron main process, with automatic fallback to pulse + breathing if expressions are not authorized.
- **Trigger thresholds:** Each topic can be flagged **`COMPROMISED`** once (8-second cooldown) when pulse rises `≥ +7 bpm`, breathing shifts `≥ ±3.5 /min`, or the dominant confident expression changes from baseline.
- **No LLM egress:** All dialogue interruptions and notebook rewrites are local scripted branches.
- **Preview & transparency:** A scripted **Demo cue** button is available to preview the mechanic without a live trigger and is explicitly stamped `DEMO` rather than `COMPROMISED`.

## Prize Categories

- Best Overall Human-Sensing App
- Best Game or Interactive Experience

## Consent and Data Handling

- Camera capture starts only after checking the consent box and clicking **Open the case**.
- No video, biometric readings, or baselines are recorded or persisted. Raw readings, baselines, and frames stay strictly in memory and are cleared immediately when the session ends or reaches the debrief screen.
- SmartSpectra SDK telemetry is explicitly disabled (`enableTelemetry: false`). The SDK still requires network access to validate the API key and subscription.
- All accusations are scripted fiction. Physiological shifts cannot detect emotions, bias, deception, intent, or truthfulness, and SmartSpectra signals are not used for medical diagnosis or treatment.
