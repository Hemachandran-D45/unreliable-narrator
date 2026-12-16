# Unreliable Narrator tracker

## In progress

- [x] Select an isolated standalone repo; PACCA IDP is not a camera-sensing project.
- [x] Follow the SmartSpectra coding-agent skill and use the current Node/Electron renderer API.
- [x] Build the consent gate, one-suspect interrogation, five evidence topics, signal HUD, fictional tell reactions, altered notebook, demo cue, and end/clear flow.
- [x] Disable SDK telemetry and keep biometric/session data in memory only.
- [x] Read SmartSpectra stable/confidence fields and require stable baselines before sensor-triggered dialogue.
- [x] Build and resolve any type or bundler issues.
- [x] Add signal-tracker checks for calibration, confidence gating, cooldown, and HRV behavior.
- [x] Prepare the DEV submission template draft and demo shot list.
- [x] Fix the built-app launch path and successfully launch the Electron window after installing its desktop runtime.
- [x] Fix the sandboxed SmartSpectra preload resolution; preserve context isolation and keep renderer Node integration disabled.
- [x] Start a real webcam session with the API key; confirm the SDK reaches capture, then record the `SUSTAINED_LOW_FRAME_RATE` failure at reported 30 FPS / 640×480.
- [x] Reduce capture resolution and requested metrics, add local camera FPS/resolution diagnostics, and pass the production build plus all four signal-tracker tests.
- [ ] Verify live signal readings, narrative cue, stop, and clear behavior after the SDK frame-rate issue is resolved; the reduced-metric retry was interrupted before its result could be checked.
- [ ] Review the UI at demo resolution and capture a screenshot; the current desktop automation exposed the Electron window chrome but not its page accessibility tree.
- [ ] Create/publish a public GitHub repo, record the demo, and publish the DEV post before 2026-12-27 11:59 PM PST.

## Decisions

- Treat the narrator's accusations and altered clues as fictional effects. The app does not claim that biometrics reveal hidden emotions, bias, or deception.
- The requested 15-second calibration is a minimum settling phase, not a promise that all metrics are ready. Stable breathing and HRV windows need longer; the interrogation can proceed while the sensor cues warm up.
- Use local scripted reactions for reliability and to avoid sending biometric data to an LLM. HRV is supplementary and does not drive story changes.
- No video, measurements, baselines, or clue history are saved. Ending the case stops the SDK/camera and clears in-memory state.
- RepoSwarm is an architecture-discovery tool that expects Docker-backed services; Paperclip is a separate agent-orchestration app. Neither CLI/app nor Docker is installed here. Parallel SDK, contest, and code audits used the available Codex agent collaboration tools.
