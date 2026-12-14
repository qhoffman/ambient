# Plan: Keep Audio Playing When the Phone Is Locked (Android)

## Problem

On Android, when the phone is locked and the screen is off, playback eventually
stops. The app plays sound via the Web Audio API (`AudioContext` + looping
`BufferSource` in `src/ambient-app.js`). Chrome doesn't treat a Web-Audio-only
tab as a media player, so when the screen locks the tab goes hidden and
Chrome/OEM battery management freezes it or suspends the `AudioContext`.

The existing screen wake lock (`updateWakeLock`) can't fix this: wake locks are
auto-released when the user turns the screen off, and they never governed
background audio anyway.

## Solution

Become a real media player: play through native HTML `<audio>` elements and
register with the **Media Session API**. Chrome then shows a media notification,
holds audio focus, and the tab is exempt from background-tab freezing. Lock-screen
play/pause controls come for free.

## Changes

### 1. `src/ambient-app.js` — migrate playback to `HTMLAudioElement`

- Replace `state.audioContexts` / `AudioContext` with a lazy
  `this.audioElements = {}` map of `HTMLAudioElement`s created on demand:
  `loop = true`, `src` = the existing precached `.ogg` URLs (offline support is
  unchanged — workbox precaches them via `globPatterns` in `rollup.config.js`).
- `playSound(key)`: get/create the element, set `el.volume = value / 100`,
  call `el.play()` with a `.catch()` that reverts `playingSettings` on failure.
  Remove the fetch + `decodeAudioData` path and the `fetching` guard.
- `stopSound` / `stopAll`: call `el.pause()`; keep the `updateStopButton()` flow.
- `volumeChanged`: set `el.volume = value / 100` directly (replaces
  `gainNode.gain.setTargetAtTime`).
- Per-sound mixing is handled natively by the OS (multiple simultaneous
  elements are mixed automatically).

### 2. `src/ambient-app.js` — Media Session API integration

- Feature-detect: `if ('mediaSession' in navigator)`.
- When any sound starts playing:
  - `navigator.mediaSession.metadata = new MediaMetadata({ title: 'Ambient', artwork: [app icons] })`
  - `navigator.mediaSession.playbackState = 'playing'`
- When all sounds stop: `playbackState = 'none'` and clear metadata.
- Optional action handlers: `play` / `pause` / `stop` wired to existing methods.

### 3. Untouched

- Wake-lock code (`updateWakeLock` / `releaseWakeLock` / visibility handlers) —
  orthogonal and harmless; only prevents auto-sleep while the app is in the
  foreground.
- Preset logic (`loadPreset`, `setInputsToMatchPreset`, `updatePreset`).
- `play-pause` and `lit-paper-button` components.

### 4. `test/ambient-app.test.js`

- Rework the "volume change routes through setTargetAtTime" test to assert
  `el.volume` is set instead.
- Adapt the `stopSound` safety test to the new `audioElements` map.
- Add a media-session playbackState test guarded by feature detection.

### 5. Version bump

- `this.version` in `src/ambient-app.js` → `2.2.0`.

## Verification

- `npm run lint`
- `npm test`
- Manual check on an Android phone:
  1. Install/open the PWA, start a sound.
  2. Lock the screen and wait several minutes.
  3. Confirm audio continues playing.
  4. Confirm a media notification appears and lock-screen play/pause controls work.

## Tradeoff Note

Native `<audio>` looping is handled by the platform; there is a small risk of a
minuscule loop seam on the 10s files, which is rarely audible for noise content.
This is the standard, reliable approach across Android OEMs.