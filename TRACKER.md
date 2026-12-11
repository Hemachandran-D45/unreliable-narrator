# Breathbloom tracker

## In progress

- [x] Select an isolated repo: PACCA IDP is not a fit because it is a document-processing app without camera sensing.
- [x] Scaffold a standalone Electron/React app and wire SmartSpectra's renderer SDK.
- [x] Add explicit consent, active camera state, stop control, in-memory-only readings, and telemetry opt-out.
- [x] Restrict Electron permission to video-only requests from the bundled app or exact local dev origin.
- [x] Install dependencies and confirm the current SDK API types compile.
- [x] Production build succeeds with the Electron main/preload and renderer SDK integration.
- [ ] Run with a real camera and API key; verify metric updates and clean stop (requires a personal key in `.env`).
- [ ] Improve responsive/accessibility behavior and capture a review screenshot.
- [ ] Create/publish a dedicated public GitHub repository (human account action).
- [ ] Record demo and publish DEV submission before 2026-12-27 11:59 PM PT.

## Decisions

- Build in this isolated folder so the challenge project can become its own public repo without mixing with the PACCA application's unrelated code or uncommitted work.
- Use breathing only. Avoid diagnosis, treatment, targets, or claims about health outcomes.
- Keep camera frames and readings out of persistent storage; disable SDK telemetry in the app.
