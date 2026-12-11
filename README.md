# Breathbloom

Breathbloom is a solo hackathon project for the Presage SmartSpectra SDK challenge. It turns live breathing signals into a calm, responsive garden. It is a general wellness experience, not a medical product.

## Run locally

Requirements: Node.js 20+, npm, a webcam, and a SmartSpectra API key with breathing metrics enabled.

```sh
npm install
cp .env.example .env
# Put your key in .env as SMARTSPECTRA_API_KEY
npm run dev
```

The app asks for consent before offering the session button. The camera is requested only when you choose **Begin session**. Electron grants video-only permission to the bundled app or its exact local development origin; audio and remote pages are denied. The system camera permission must also be granted.

## Privacy and consent

- The app explains camera use before the user can begin and has an always-visible active-session indicator and an end button.
- SmartSpectra receives camera frames for local measurement; Breathbloom does not record or transmit video.
- Live readings are held in component memory only. Ending a session stops the SDK and camera tracks, then clears the readings from the screen. No history is saved.
- `enableTelemetry: false` is set explicitly for the SDK.
- SmartSpectra needs network access to validate the API key/subscription. See the [SDK telemetry and privacy documentation](https://presagetech.com/docs/smartspectra-sdk/telemetry-and-privacy) for provider-side behavior.
- The API key stays in `.env`, which is ignored by Git. The Electron preload exposes it to the bundled renderer at runtime; do not distribute a build with your personal key.

## SmartSpectra integration

The app uses `@smartspectra/node-sdk/renderer`, requests only `breathingMetrics`, displays SDK validation guidance, and stops/destroys the SDK when a session ends or the window closes. The integration follows the [official Node.js/Electron guide](https://presagetech.com/docs/smartspectra-sdk/nodejs).

## Demo and submission checklist

- [ ] Run with a real camera and capture the live breathing signal reacting in the garden.
- [ ] Record a short demo video with consent, the camera indicator, live signal, and end-session data clearing.
- [ ] Create a public standalone repository and add its URL here.
- [ ] Publish a DEV post with `#presagechallenge`, the official template, and the consent, retention/deletion, and SDK telemetry notes above.

## Project tracker

See [TRACKER.md](TRACKER.md) for remaining work.
