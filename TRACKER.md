# Unreliable Narrator tracker

## In progress

- [x] Select an isolated standalone repo; PACCA IDP is not a camera-sensing project.
- [x] Follow the SmartSpectra coding-agent skill and use the current Node/Electron renderer API.
- [x] Build the consent gate, one-suspect interrogation, five evidence topics, signal HUD, fictional tell reactions, altered notebook, demo cue, and end/clear flow.
- [x] Disable SDK telemetry and keep biometric/session data in memory only.
- [x] Read SmartSpectra stable/confidence fields and require stable baselines before sensor-triggered dialogue.
- [x] Build and resolve any type or bundler issues.
- [ ] Run with a real webcam and API key; verify signal timing, narrative cue, stop, and clear behavior.
- [ ] Review the UI at demo resolution and capture a screenshot.
- [ ] Create/publish a public GitHub repo, record the demo, and submit the DEV post before 2026-12-27 11:59 PM PT.

## Decisions

- Treat the narrator's accusations and altered clues as fictional effects. The app does not claim that biometrics reveal hidden emotions, bias, or deception.
- The requested 15-second calibration is a minimum settling phase, not a promise that all metrics are ready. Stable breathing and HRV windows need longer; the interrogation can proceed while the sensor cues warm up.
- Use local scripted reactions for reliability and to avoid sending biometric data to an LLM. HRV is supplementary and does not drive story changes.
- No video, measurements, baselines, or clue history are saved. Ending the case stops the SDK/camera and clears in-memory state.
