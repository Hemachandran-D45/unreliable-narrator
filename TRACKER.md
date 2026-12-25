# Unreliable Narrator tracker

## Implemented

- Electron camera selection and local preview, SmartSpectra custom input, sandboxed launcher and camera release on cancellation.
- Two-sample confirmation with direction checks, cooldown, and topic resets.
- Separate scripted rehearsal, five sealed evidence leads and three verdicts.

- Windows launcher now owns a separate SmartSpectra process. Real preview frames reached the game on the development laptop. SmartSpectra reported kNoFaceFound on two runs. The second preview measured dim. Both UI camera-off and native worker closure were confirmed on timeout.

## Remaining

- [ ] Confirm live camera delivery, stable readings, a genuine rewrite and release on the demo machine. The former native camera route reported input unavailable. Electron getUserMedia returned system permission denied on the Windows test host despite desktop camera access set to Allow. Rehearsal passed with compatibility flags.
- [ ] Record a 60–90s demo video following the shot list in `SUBMISSION_DRAFT.md`.
- [ ] Add the video URL and publish the DEV post with `#presagechallenge`.

- Added a pulse-only profile, timestamp normalization before IPC, multiple-face shutdown, larger calibration preview and one objection per case. The lit webcam run did not establish a stable baseline. Live proof remains open.

- Camera desk redesign: large right or centered preview, optional alignment guide, 320 x 240 native preview, and field notes beside the questioning controls.

- The 720p Windows capture and aspect-correct camera guide reached a stable live pulse baseline. SmartSpectra reported multiple faces before the Tuesday shift could rewrite, triggering automatic shutdown.
