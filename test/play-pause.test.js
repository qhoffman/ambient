import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import '../src/inputs/play-pause.js';

describe('play-pause', () => {
  it('renders', async () => {
    const el = await fixture(html`<play-pause id="pp1"></play-pause>`);
    expect(el.shadowRoot.getElementById('playPause')).to.exist;
    expect(el.shadowRoot.getElementById('pt1')).to.exist;
    expect(el.shadowRoot.getElementById('pt2')).to.exist;
  });

  it('click toggles playing state', async () => {
    const el = await fixture(html`<play-pause id="pp1"></play-pause>`);
    const button = el.shadowRoot.getElementById('playPause');
    expect(el.playing).to.be.false;

    const first = oneEvent(el, 'toggled');
    button.click();
    await first;
    expect(el.playing).to.be.true;

    const second = oneEvent(el, 'toggled').then(ev => {
      expect(el.playing).to.be.false;
      return ev;
    });
    button.click();
    await second;
  });

  it('fires a composed toggled event with the correct detail.id', async () => {
    const el = await fixture(
      html`<play-pause id="playPause_white"></play-pause>`
    );
    const listener = oneEvent(el, 'toggled');
    el.shadowRoot.getElementById('playPause').click();
    const ev = await listener;
    expect(ev).to.be.instanceOf(CustomEvent);
    expect(ev.composed).to.be.true;
    expect(ev.bubbles).to.be.true;
    expect(ev.detail.id).to.equal('playPause_white');
  });

  it('applies its aria-label to the inner button', async () => {
    const el = await fixture(
      html`<play-pause id="pp1" aria-label="Play White"></play-pause>`
    );
    await el.updateComplete;
    expect(el.ariaLabel).to.equal('Play White');
    expect(
      el.shadowRoot.getElementById('playPause').getAttribute('aria-label')
    ).to.equal('Play White');
  });
});
