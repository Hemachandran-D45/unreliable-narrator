# Unreliable Narrator tracker

## Completed

- [x] Standalone Electron + React + SmartSpectra SDK noir interrogation (`Case File 07-A: Blackwater Pier`).
- [x] Consent gate, `CAMERA ACTIVE`/`CAMERA OFF` indicator, `enableTelemetry: false`, and in-memory-only session clearing.
- [x] Main-process `SmartSpectraSDK` session with narrow sandboxed preload bridge (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`).
- [x] Fixed `ProcessingStatus.kIdle` (`1`) / `kError` (`5`) terminal detection, safe `start()` error rollback, async `stopAsync()` teardown, single IPC registration, and late-IPC race guard.
- [x] Pixel-format-aware preview canvas (`kRGB`, `kBGR`, `kRGBA`, `kBGRA`).
- [x] Automatic `EXPRESSIONS` metric authorization fallback to `[PULSE_RATE, BREATHING_RATE]`.
- [x] On Windows, `scripts/run-electron.mjs` uses the verified project-local `.tmp/` for `TEMP`/`TMP`; Node's write probe passed in `%TEMP%` even though SmartSpectra's native TLS CA bundle write failed there.
- [x] Fixed `SignalTracker` missing-timestamp handling and added expression labels, baseline readouts, and `tellDetail` trigger metadata.
- [x] Upgraded storytelling to match the original pitch:
  - Topic-specific gaslight script breaks for all 5 topics across pulse, breathing, expression, and demo cues.
  - True before/after notebook corruption (original clue struck through, biased rewrite cleanly underneath, stamped `COMPROMISED`).
  - Escalating room tension (`data-corruption` vignette/lamp warmth 0 → 5).
  - Three-choice verdict ending (**Charge Mara Voss**, **Clear Mara Voss**, **Confront the Narrator**) with tailored epilogues.
  - Side-by-side **Case Debrief** reveal (clean vs. compromised clues + memory-cleared confirmation).
- [x] Offline-safe typography fallback stack keeping strict CSP intact.
- [x] Removed scratch probe scripts, `.chrome-profile/`, and stray `SmartSpectra.*.log.*` files; updated `.gitignore`, `README.md`, and `SUBMISSION_DRAFT.md`.
- [x] Unit tests (`7/7` passing in `src/signalTracker.test.ts`).

## Remaining before submission (due Dec 27, 2026 11:59 PM PT)

- [ ] Verify live capture in bright, even light: direct Node capture starts at 640×480 by discovered camera ID but still reports `kNoFaceFound`; the Electron app still reports `kInputUnavailable`. If that persists with a visible face, migrate capture to the renderer SDK `useMediaStream()` path.
- [ ] Record a 60–90s demo video following the shot list in `SUBMISSION_DRAFT.md`.
- [ ] Push to a public GitHub repo (double-check `.env` is ignored), add the repo & video URLs, and publish the DEV post with `#presagechallenge`.
