import { expect, fixture, html } from '@open-wc/testing';
import '../src/ambient-app.js';

describe('ambient-app', () => {
  it('renders four sound items', async () => {
    const el = await fixture(html`<ambient-app></ambient-app>`);
    expect(el.shadowRoot.querySelectorAll('.soundItem')).to.have.lengthOf(4);
    ['white', 'brown', 'pink', 'oceanShoreline'].forEach(key => {
      expect(el.shadowRoot.getElementById(`playPause_${key}`)).to.exist;
      expect(el.shadowRoot.getElementById(`volumeSlider_${key}`)).to.exist;
    });
  });

  it('play/pause label tracks playingSettings', async () => {
    const el = await fixture(html`<ambient-app></ambient-app>`);
    const playPause = el.shadowRoot.getElementById('playPause_white');
    expect(playPause.getAttribute('aria-label')).to.equal('Play White');

    el.state.playingSettings.white = { playing: true, volume: 100 };
    el.requestUpdate();
    await el.updateComplete;
    const label = playPause.getAttribute('aria-label');
    expect(label.startsWith('Pause')).to.be.true;
  });

  it('stopSound is safe with no element', async () => {
    const el = await fixture(html`<ambient-app></ambient-app>`);
    expect(() => el.stopSound('-white')).to.not.throw();
    el.state.audioElements.white = { pause: () => {} };
    expect(() => el.stopSound('white')).to.not.throw();
    expect(el.anyPlaying).to.be.false;
  });

  it('setInputsToMatchPreset ignores unknown keys and clamps volume', async () => {
    const el = await fixture(html`<ambient-app></ambient-app>`);
    const played = [];
    el.playSound = key => {
      played.push(key);
    };
    el.setInputsToMatchPreset({
      notASound: { volume: 42 },
      white: { volume: 250 },
      pink: { volume: -10 },
    });
    expect(played.sort()).to.deep.equal(['pink', 'white']);
    const getSlider = key =>
      el.shadowRoot.getElementById(`volumeSlider_${key}`);
    expect(getSlider('white').value).to.equal('100');
    expect(getSlider('pink').value).to.equal('0');
  });

  it('volume change sets the audio element volume', async () => {
    const el = await fixture(html`<ambient-app></ambient-app>`);
    el.updatePreset = () => {};
    el.state.playingSettings.white = { playing: true, volume: 100 };
    el.state.audioElements.white = { volume: 1 };
    const ev = { target: { id: 'volumeSlider_white', value: '40' } };
    el.volumeChanged(ev);
    expect(el.state.audioElements.white.volume).to.equal(0.4);
    expect(el.state.playingSettings.white.volume).to.equal('40');
  });

  it('scheduleLoopSources queues sources ahead of the audio clock', async () => {
    const el = await fixture(html`<ambient-app></ambient-app>`);
    const starts = [];
    el.audioContext = {
      currentTime: 5,
      createBufferSource: () => ({
        buffer: null,
        connect: () => {},
        start: t => starts.push(t),
        stop: () => {},
        onended: null,
      }),
    };
    el.loopLookaheadSeconds = 12;
    el.state.audioContexts.white = {
      isPlaying: true,
      buffer: { duration: 10 },
      duration: 10,
      gain: { connect: () => {} },
      nextStart: 5.1,
      scheduledSources: [],
    };
    el.scheduleLoopSources('white');
    // Horizon is 5 + 12 = 17, so sources at 5.1 and 15.1 are queued; 25.1 is not.
    expect(starts).to.deep.equal([5.1, 15.1]);
    expect(el.state.audioContexts.white.nextStart).to.equal(25.1);
    expect(el.state.audioContexts.white.scheduledSources).to.have.lengthOf(2);
  });

  it('scheduleLoopSources does nothing when the loop is not playing', async () => {
    const el = await fixture(html`<ambient-app></ambient-app>`);
    el.audioContext = {
      currentTime: 0,
      createBufferSource: () => {
        throw new Error('should not create sources');
      },
    };
    el.state.audioContexts.white = {
      isPlaying: false,
      buffer: { duration: 10 },
      duration: 10,
      gain: { connect: () => {} },
      nextStart: 0,
      scheduledSources: [],
    };
    expect(() => el.scheduleLoopSources('white')).to.not.throw();
  });

  it('startLoop starts a lookahead interval and schedules immediately', async () => {
    const el = await fixture(html`<ambient-app></ambient-app>`);
    const intervals = [];
    const realSetInterval = window.setInterval;
    const realClearInterval = window.clearInterval;
    window.setInterval = (fn, ms) => {
      intervals.push({ fn, ms });
      return intervals.length;
    };
    window.clearInterval = () => {};
    const starts = [];
    el.audioContext = {
      currentTime: 0,
      createBufferSource: () => ({
        buffer: null,
        connect: () => {},
        start: t => starts.push(t),
        stop: () => {},
        onended: null,
      }),
    };
    try {
      el.state.audioContexts.white = {
        buffer: { duration: 10 },
        duration: 10,
        gain: { connect: () => {} },
        scheduledSources: [],
      };
      el.startLoop('white');
      expect(intervals).to.have.lengthOf(1);
      expect(intervals[0].ms).to.equal(500);
      expect(el.state.audioContexts.white.isPlaying).to.be.true;
      // scheduleLoopSources ran synchronously and advanced nextStart past the
      // first source (0.1 + 10s duration).
      expect(el.state.audioContexts.white.nextStart).to.equal(10.1);
      expect(starts).to.deep.equal([0.1]);
      // Restarting tears the previous timer down first and reschedules.
      el.startLoop('white');
      expect(intervals).to.have.lengthOf(2);
      expect(starts).to.deep.equal([0.1, 0.1]);
    } finally {
      window.setInterval = realSetInterval;
      window.clearInterval = realClearInterval;
    }
  });

  it('stopSound tears down the loop timer and stops scheduled sources', async () => {
    const el = await fixture(html`<ambient-app></ambient-app>`);
    let cleared = 0;
    const stopped = [];
    const realClearInterval = window.clearInterval;
    window.clearInterval = () => {
      cleared += 1;
    };
    try {
      el.state.audioContexts.white = {
        duration: 10,
        loopTimer: 42,
        isPlaying: true,
        scheduledSources: [
          { stop: () => stopped.push('a') },
          { stop: () => stopped.push('b') },
        ],
      };
      el.state.audioElements.white = { pause: () => {} };
      el.stopSound('white');
      expect(cleared).to.equal(1);
      expect(stopped).to.deep.equal(['a', 'b']);
      expect(el.state.audioContexts.white.loopTimer).to.be.null;
      expect(el.state.audioContexts.white.scheduledSources).to.deep.equal([]);
      expect(el.state.audioContexts.white.isPlaying).to.be.false;
    } finally {
      window.clearInterval = realClearInterval;
    }
  });

  it('media session reflects playing state', async () => {
    const el = await fixture(html`<ambient-app></ambient-app>`);
    if (!('mediaSession' in navigator)) return;
    el.anyPlaying = true;
    el.updateMediaSession();
    expect(navigator.mediaSession.playbackState).to.equal('playing');
    expect(navigator.mediaSession.metadata).to.exist;
    expect(navigator.mediaSession.metadata.title).to.equal('Ambient');

    el.anyPlaying = false;
    el.updateMediaSession();
    expect(navigator.mediaSession.playbackState).to.equal('none');
    expect(navigator.mediaSession.metadata).to.be.null;
  });
});
