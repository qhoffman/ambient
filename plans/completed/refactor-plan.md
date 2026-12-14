# Refactor Plan: Speed & Robustness Overhaul

Decisions (locked in):
- Audio is bundled locally (no Firebase Storage dependency at runtime).
- IndexedDB audio cache is removed; service worker precaching serves audio offline. IndexedDB is kept for presets only.
- Automated tests via @web/test-runner are included.
- Rollup stays at v2 (defer the v2 → v4 upgrade); only lit is upgraded (2 → 3).

## Phase 1 — Dependencies (`package.json`)

- Bump `lit` ^2.0.2 → ^3 (drop-in for this codebase: static properties, `html`/`css` tags, no polyfills needed).
- Add devDeps: `@web/test-runner`, `@open-wc/testing`.
- Add script: `"test": "web-test-runner \"test/**/*.test.js\" --node-resolve"`.
- Keep `idb` (still used for presets); keep rollup 2 toolchain untouched.
- Run `npm install`.

## Phase 2 — Bundle audio locally

- Copy the 4 Opus files from `media/` → `assets/audio/` (WhiteNoise, BrownNoise, PinkNoise, OceanClose — all `*_10s_128kbps_opus.ogg`). The build script already copies `assets/*` → `dist/assets`, so no script change; the dev server serves them from the project root.
- Rewrite `sounds[*].url` in `src/ambient-app.js` (constructor, ~lines 106–131) to local relative paths; Firebase Storage dependency gone.
- Delete dead `opusSupport` property + `setOpusSupport()` (~lines 9, 351).
- One-time cleanup: `indexedDB.deleteDatabase('ambientSounds')` to purge the now-orphaned audio cache from returning users' browsers.

## Phase 3 — Rework `src/ambient-app.js` (the bulk)

- **Storage**: replace `initIDB()` with a single awaited `initStorage()` that opens only `presetDB`; on rejection set `presetDB = null` (no-persistence fallback) instead of crashing. Guard `updatePreset`/`loadPreset` when null.
- **Fetch path**: `getSound()` checks `response.ok` and throws otherwise (no more corrupt data cached); `playSound()` gets `.catch()`/`finally` that resets `fetching[key]`, reverts the play/pause button, and logs — a failed fetch no longer permanently disables a sound.
- **AudioContext**: `resume()` when suspended; `stopSound()` guards missing `source`.
- **Remove the 240-min restart timer** (`setRestart`/`restartSound`, ~lines 215–227) — `loop = true` already loops seamlessly; eliminates the periodic audio gap. (Re-add behind a flag only if a device-specific bug report surfaces.)
- **Presets**: `stopAll(savePreset = true)` so `loadPreset` doesn't overwrite the preset with pre-resume state; save preset on play-success too; `setInputsToMatchPreset` filters keys against `this.sounds` and clamps volume.
- **Wake lock**: extract `updateWakeLock()` with null-checks and caught rejections; re-acquire on `visibilitychange`, release on `pagehide` and `disconnectedCallback`.
- **Reactivity**: make `anyPlaying`, `mostRecentPresetExists`, `showVersion` declared reactive properties; drop manual `this.update()` calls.
- **Render fixes**: play/pause label reads `playingSettings` not `audioContexts` (~line 396 — currently always "Play"); replace non-standard `label` attr + invalid `id="${sound.name} label"` with `aria-label`.
- **Volume polish**: `gainNode.gain.setTargetAtTime()` instead of direct assignment (no zipper noise).

## Phase 4 — Input components

- `src/inputs/play-pause.js`: delete commented-out dead code (~lines 83–86, 94–97); make parent's failure path able to revert it (via fixed `updatePlayPauseButton` with optional chaining).
- `src/inputs/lit-paper-button.js`: truthy checks in `updated()` instead of `!== ''` (props default to `undefined`); `e.key === 'Enter' || e.key === ' '` instead of deprecated `keyCode === 13`; guard `removeElement` when ripple absent.

## Phase 5 — Service worker & build (`rollup.config.js`)

- `globPatterns` → `['**/*.{html,js,css,webmanifest,ogg,svg,png}']` so audio + icons are precached at install (this also supersedes idle-prefetch — no separate prefetch code needed).
- Remove dead `runtimeCaching`/`globIgnores` polyfill config (esbuild emits no polyfills).

## Phase 6 — `index.html`

- Remove `user-scalable=no` (accessibility).

## Phase 7 — Tests (`test/`)

- `test/play-pause.test.js`: renders; click toggles state and fires composed `toggled` event with correct `detail.id`.
- `test/lit-paper-button.test.js`: renders; click creates ripple without throwing; Enter key dispatches click.
- `test/ambient-app.test.js`: renders 4 sound items; play/pause label tracks `playingSettings`; `stopSound` safe with no source; `setInputsToMatchPreset` ignores unknown keys; volume change routes through `setTargetAtTime` (spy).
- Run real browser via web-test-runner (IndexedDB available; keep tests off DB round-trips to avoid flake).

## Phase 8 — Verification

- `npm run lint`, `npm test`, `npm run build` — confirm `dist/assets/audio/*.ogg` exist and `sw.js` precache manifest includes them.
- Manual: `npm start` → play/pause/volume/stop-all/resume-last-played; then `npm run start:build` with devtools offline → reload → sounds still play; verify wake lock survives screen lock/unlock.

## Risks

- lit 3 is safe for this usage pattern.
- Removing the restart timer is the only behavior change that could theoretically regress on a weird device (mitigation: it's one commit to revert).
- Firebase Storage bucket becomes unused but is untouched by the repo.