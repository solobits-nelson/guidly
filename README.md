# Guidly MVP Chrome Extension

Guidly is a Chrome extension MVP for recording user flows on web pages.
It captures interaction steps (clicks and inputs), takes screenshots for each step, and exports everything as a single ZIP for downstream documentation or analysis.

## What this project is about

- Record browser-based user journeys from a lightweight popup UI.
- Capture structured step data (timestamp, URL, page title, action, selector, element metadata).
- Attach one screenshot per step.
- Preserve privacy by excluding sensitive input events and blurring sensitive fields during capture.

## What is done so far

### MVP implementation status

- ✅ Manifest V3 extension scaffolded with Vite + TypeScript.
- ✅ Popup controls implemented (`Start`, `Stop`, `Export`) with live status and step count.
- ✅ Background service worker implemented for session lifecycle and message routing.
- ✅ Content script implemented for click/input recording with input debouncing.
- ✅ Step + screenshot persistence implemented (Chrome storage + IndexedDB).
- ✅ ZIP export implemented (`recording.json` + `screenshots/*.png`).
- ✅ Sensitive data safeguards implemented:
  - Skip recording `input[type='email']` and `input[type='password']` events.
  - Blur email/password fields during screenshot capture.
- ✅ Build setup and documentation completed.
- ⏳ Launch/run verification pending user confirmation.

### Current architecture

- `src/popup/`: Popup UI and user controls.
- `src/background/`: Service worker for orchestration, persistence, and export.
- `src/content/`: In-page interaction listeners and field masking.
- `src/shared/`: Shared TypeScript message and data types.

## Build & load

1. Install dependencies:
   npm install
2. Build the extension:
   npm run build
3. Load in Chrome:
   - Open `chrome://extensions`
   - Enable **Developer mode**
   - Click **Load unpacked** and select the `dist` folder

## Export format

- `recording.json`: Session metadata and ordered recorded steps.
- `screenshots/*.png`: Step screenshots referenced by `screenshotFilename`.
