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

  it('stopSound is safe with no source', async () => {
    const el = await fixture(html`<ambient-app></ambient-app>`);
    expect(() => el.stopSound('white')).to.not.throw();
    el.state.audioContexts.white = {};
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

  it('volume change routes through setTargetAtTime', async () => {
    const el = await fixture(html`<ambient-app></ambient-app>`);
    el.updatePreset = () => {};
    const calls = [];
    const gain = { setTargetAtTime: (...a) => calls.push(a) };
    el.state.playingSettings.white = { playing: true, volume: 100 };
    el.state.audioContexts.white = { gainNode: { gain } };
    el.audioContext = { currentTime: 1.5 };
    const ev = { target: { id: 'volumeSlider_white', value: '40' } };
    el.volumeChanged(ev);
    expect(calls).to.have.lengthOf(1);
    expect(calls[0][0]).to.equal(0.4);
    expect(calls[0][1]).to.equal(1.5);
    expect(el.state.playingSettings.white.volume).to.equal('40');
  });
});
