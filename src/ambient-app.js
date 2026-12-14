import { LitElement, html, css } from 'lit';
import './inputs/play-pause.js';
import './inputs/lit-paper-button.js';
import { openDB } from 'idb';

class AmbientApp extends LitElement {
  static properties = {
    sounds: { type: Array },
    anyPlaying: { type: Boolean },
    mostRecentPresetExists: { type: Boolean },
    showVersion: { type: Boolean },
  };

  static styles = css`
    :host {
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: flex-start;
      font-size: calc(10px + 2vmin);
      color: #1a2b42;
      max-width: 960px;
      margin: 0 auto;
      text-align: center;
      // background-color: var(--ambient-app-background-color);
      --header-height: 64px;
    }

    main {
      flex-grow: 1;
    }

    h2 {
      font-weight: lighter;
      margin: 2px;
      font-size: 1.1em;
      color: light-dark(#757575, #eee);
    }
    #header {
      position: fixed;
      top: 0px;
      left: 0px;
      right: 0px;
      height: var(--header-height);
      padding: 5px;
      box-sizing: border-box;
      background: light-dark(#f8f8f8, #000);
      color: light-dark(#000, #eee);
      z-index: 1000;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
    }
    #headerLogo {
      height: calc(var(--header-height) - 10px);
      color: light-dark(#666666, #dddddd);
    }
    #headerText {
      padding-left: 10px;
    }
    .headerSpacer {
      height: var(--header-height);
    }
    #stopFooter {
      height: var(--header-height);
      position: fixed;
      display: flex;
      align-items: center;
      justify-content: center;
      bottom: 0px;
      left: 0px;
      right: 0px;
      z-index: 1000;
    }
    .soundItem {
      display: flex;
      max-width: 600px;
      width: 90vw;
      margin: 24px;
      background: light-dark(#fff, #111);
      border-radius: 5px;
      box-sizing: border-box;
      padding: 10px 15px 10px 5px;
      align-items: center;
      box-shadow: 0 2px 2px 0 rgba(0, 0, 0, 0.14),
        0 1px 5px 0 rgba(0, 0, 0, 0.12), 0 3px 1px -2px rgba(0, 0, 0, 0.2);
    }
    .rightSideGroup {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      flex-grow: 1;
      text-align: left;
      gap: 10px;
      margin-left: min(5vw, 20px);
    }
    .bottomButton {
      --paper-button-default-color: light-dark(#000, #ccc);
      --paper-button-default-text-color: light-dark(#fff, #222);
    }
  `;

  constructor() {
    super();
    this.version = '2.2.0';
    this.sounds = {
      white: {
        name: 'White',
        key: 'white',
        color: 'light-dark(#000, #FFF)',
        url: 'assets/audio/WhiteNoise_001_10s_128kbps_opus.ogg',
      },
      brown: {
        name: 'Brown',
        key: 'brown',
        color: '#926239',
        url: 'assets/audio/BrownNoise_001_10s_128kbps_opus.ogg',
      },
      pink: {
        name: 'Pink',
        key: 'pink',
        color: '#FFA7B6',
        url: 'assets/audio/PinkNoise_001_10s_128kbps_opus.ogg',
      },
      oceanShoreline: {
        name: 'Ocean Shoreline',
        key: 'oceanShoreline',
        color: '#4988B3',
        url: 'assets/audio/OceanClose_001_128kbps_opus.ogg',
      },
    };
    this.initStorage();
    this.state = {
      audioElements: {},
      playingSettings: {},
    };
    this.wakeLock = null;
  }

  async initStorage() {
    // One-time cleanup: purge the orphaned audio cache written by older versions.
    // Resolves on any outcome so a delete blocked by another tab can't wedge init.
    await new Promise(resolve => {
      try {
        const request = indexedDB.deleteDatabase('ambientSounds');
        const done = () => resolve();
        request.onsuccess = done;
        request.onerror = done;
        request.onblocked = done;
      } catch (err) {
        resolve();
      }
    });
    try {
      this.presetDB = await openDB('presetDB', 1, {
        upgrade(db) {
          db.createObjectStore('presets');
        },
      });
      const presetData = await this.presetDB.get('presets', 'lastPlayed');
      if (presetData != null && Object.keys(presetData).length > 0) {
        this.mostRecentPresetExists = true;
      }
    } catch (err) {
      // No-persistence fallback: the app works, just doesn't remember presets.
      console.warn(
        'Preset storage unavailable; running without persistence.',
        err
      );
      this.presetDB = null;
    }
  }

  updatePreset(presetKey = 'lastPlayed') {
    if (!this.presetDB) return;
    const presetOptions = {};
    Object.keys(this.state.playingSettings).forEach(soundKey => {
      if (this.state.playingSettings[soundKey].playing === true) {
        presetOptions[soundKey] = {
          volume: this.state.playingSettings[soundKey].volume,
        };
      }
    });
    this.presetDB.put('presets', presetOptions, presetKey).then(() => {
      this.mostRecentPresetExists = true;
    });
  }

  resumeLastPlayed() {
    this.loadPreset();
  }

  loadPreset(presetKey = 'lastPlayed') {
    if (!this.presetDB) return;
    this.presetDB.get('presets', presetKey).then(presetData => {
      this.stopAll(false);
      this.setInputsToMatchPreset(presetData);
    });
  }

  setInputsToMatchPreset(presetData) {
    if (!presetData || typeof presetData !== 'object') return;
    Object.keys(presetData).forEach(soundKey => {
      // Ignore keys that don't match a known sound (e.g. stale preset data).
      if (!this.sounds[soundKey]) return;
      const rawVolume = Number(presetData[soundKey]?.volume);
      const volume = Number.isFinite(rawVolume)
        ? Math.min(100, Math.max(0, rawVolume))
        : 100;
      const slider = this.shadowRoot.getElementById(`volumeSlider_${soundKey}`);
      if (slider) {
        slider.value = volume;
      }
      this.playSound(soundKey);
    });
  }

  soundToggled(e) {
    const id = e.detail.id.split('_')[1];
    if (this.state.playingSettings?.[id]?.playing) {
      this.stopSound(id);
    } else {
      this.playSound(id);
    }
  }

  stopSound(key) {
    const el = this.state.audioElements[key];
    if (el) {
      el.pause();
    }
    if (this.state.playingSettings[key]) {
      this.state.playingSettings[key].playing = false;
    }
    this.updateStopButton();
  }

  updatePlayPauseButton(key) {
    if (this.state.playingSettings?.[key]?.playing === true) {
      this.shadowRoot.getElementById(`playPause_${key}`)?.play();
    } else {
      this.shadowRoot.getElementById(`playPause_${key}`)?.pause();
    }
  }

  playSound(key) {
    let el = this.state.audioElements[key];
    if (!el) {
      el = new Audio();
      el.loop = true;
      el.src = this.sounds[key].url;
      this.state.audioElements[key] = el;
    }
    const slider = this.shadowRoot.getElementById(`volumeSlider_${key}`);
    const volume = slider ? slider.value : 100;
    el.volume = volume / 100;
    this.state.playingSettings[key] = { playing: true, volume };
    this.updatePlayPauseButton(key);
    this.updateStopButton();
    el.play()
      .then(() => this.updatePreset())
      .catch(err => {
        console.error(`Failed to play sound "${key}":`, err);
        if (this.state.playingSettings[key]) {
          this.state.playingSettings[key].playing = false;
        }
        this.updatePlayPauseButton(key);
        this.updateStopButton();
      });
  }

  stopAll(savePreset = true) {
    if (savePreset) {
      this.updatePreset();
    }
    Object.keys(this.state.playingSettings).forEach(x => {
      if (this.state.playingSettings[x]?.playing) {
        this.stopSound(x);
      }
    });
    this.updateStopButton();
  }

  updateStopButton() {
    this.anyPlaying = this.checkIfAnyPlaying();
    this.updateWakeLock();
    this.updateMediaSession();
  }

  checkIfAnyPlaying() {
    return Object.keys(this.state.playingSettings).some(
      x => this.state.playingSettings[x]?.playing
    );
  }

  async updateWakeLock() {
    if (!this.anyPlaying) {
      this.releaseWakeLock();
      return;
    }
    if (this.wakeLock || !('wakeLock' in navigator)) {
      return;
    }
    try {
      const lock = await navigator.wakeLock.request('screen');
      // Only adopt the lock if nothing newer replaced it while we were awaiting.
      if (!this.anyPlaying) {
        lock.release().catch(() => {});
        return;
      }
      this.wakeLock = lock;
      lock.addEventListener?.('release', () => {
        if (this.wakeLock === lock) {
          this.wakeLock = null;
        }
      });
    } catch (err) {
      // Wake lock is best-effort (e.g. denied in battery-saver mode).
      console.warn('Wake lock request failed:', err);
    }
  }

  releaseWakeLock() {
    if (!this.wakeLock) return;
    const lock = this.wakeLock;
    this.wakeLock = null;
    lock.release().catch(() => {});
  }

  handleVisibilityChange = () => {
    // Re-acquire the wake lock after the screen unlocks / tab becomes visible.
    if (document.visibilityState === 'visible') {
      this.updateWakeLock();
    }
  };

  handlePageHide = () => {
    this.releaseWakeLock();
  };

  connectedCallback() {
    super.connectedCallback();
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('pagehide', this.handlePageHide);
    this.setupMediaSessionActions();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    document.removeEventListener(
      'visibilitychange',
      this.handleVisibilityChange
    );
    window.removeEventListener('pagehide', this.handlePageHide);
    this.releaseWakeLock();
    if ('mediaSession' in navigator) {
      navigator.mediaSession.setActionHandler('play', null);
      navigator.mediaSession.setActionHandler('pause', null);
      navigator.mediaSession.setActionHandler('stop', null);
    }
  }

  setupMediaSessionActions() {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.setActionHandler('play', () =>
      this.resumeLastPlayed()
    );
    navigator.mediaSession.setActionHandler('pause', () => this.stopAll(false));
    navigator.mediaSession.setActionHandler('stop', () => this.stopAll());
  }

  updateMediaSession() {
    if (!('mediaSession' in navigator)) return;
    try {
      if (this.anyPlaying) {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: 'Ambient',
          artist: 'Ambient',
          artwork: [
            {
              src: 'assets/icon-192x192.png',
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: 'assets/icon-512x512.png',
              sizes: '512x512',
              type: 'image/png',
            },
          ],
        });
        navigator.mediaSession.playbackState = 'playing';
      } else {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.playbackState = 'none';
      }
    } catch (err) {
      // Media session is best-effort (e.g. unsupported MediaMetadata).
      console.warn('Media session update failed:', err);
    }
  }

  volumeChanged(e) {
    const key = e.target.id.split('_')[1];
    const volume = e.target.value;
    if (this.state.playingSettings[key]?.playing === true) {
      const el = this.state.audioElements[key];
      if (el) {
        el.volume = volume / 100;
      }
      this.state.playingSettings[key].volume = volume;
      this.updatePreset();
    }
  }

  renderFooter() {
    if (this.anyPlaying === true) {
      return html`<div class="headerSpacer"></div>
        <div id="stopFooter">
          <div style="width:auto;max-width:600px;">
            <lit-paper-button
              class="bottomButton"
              @click="${() => this.stopAll()}"
              >STOP ALL</lit-paper-button
            >
          </div>
        </div>`;
    }
    if (this.mostRecentPresetExists) {
      return html`<div class="headerSpacer"></div>
        <div id="stopFooter">
          <div style="width:auto;max-width:600px;">
            <lit-paper-button
              class="bottomButton"
              id="resumeLastPlayedButton"
              @click="${() => this.resumeLastPlayed()}"
              >RESUME LAST PLAYED</lit-paper-button
            >
          </div>
        </div>`;
    }
    return '';
  }

  render() {
    return html`
      <main>
        <div id="header">
          <img
            id="headerLogo"
            alt="Logo"
            src="../assets/AmbientLogo.svg"
            @click="${() => {
              this.showVersion = !this.showVersion;
            }}"
            @keyup="${e => {
              if (e.key === 'Enter' || e.key === ' ') {
                this.showVersion = !this.showVersion;
              }
            }}"
          />
          <div id="headerText">
            Ambient${this.showVersion ? ` (${this.version})` : ``}
          </div>
        </div>
        <div class="headerSpacer"></div>
        ${Object.keys(this.sounds).map(x => {
          const sound = this.sounds[x];
          return html`
            <div class="soundItem">
              <play-pause
                id="playPause_${x}"
                @toggled="${e => {
                  this.soundToggled(e);
                }}"
                style="--color:${sound.color}"
                aria-label="${this.state.playingSettings?.[x]?.playing
                  ? 'Pause'
                  : 'Play'} ${sound.name}"
              ></play-pause>
              <div class="rightSideGroup">
                <div>
                  <label for="volumeSlider_${x}"><h2>${sound.name}</h2> </label>
                </div>
                <input
                  id="volumeSlider_${x}"
                  type="range"
                  style="accent-color:${this.sounds[x].color}"
                  min="0"
                  max="100"
                  value="100"
                  aria-label="${this.sounds[x].name} volume"
                  @input="${e => {
                    this.volumeChanged(e);
                  }}"
                />
              </div>
            </div>
          `;
        })}
        ${this.renderFooter()}
      </main>
    `;
  }
}

customElements.define('ambient-app', AmbientApp);
