import { expect, fixture, html } from '@open-wc/testing';
import '../src/inputs/lit-paper-button.js';

describe('lit-paper-button', () => {
  it('renders', async () => {
    const el = await fixture(
      html`<lit-paper-button>STOP ALL</lit-paper-button>`
    );
    expect(el.shadowRoot.getElementById('button')).to.exist;
    expect(el.textContent.trim()).to.equal('STOP ALL');
  });

  it('click creates a ripple without throwing', async () => {
    const el = await fixture(html`<lit-paper-button>GO</lit-paper-button>`);
    const button = el.shadowRoot.getElementById('button');

    expect(() => button.click()).to.not.throw();
    expect(el.shadowRoot.getElementById('ripple')).to.exist;

    // A second click exercises the removeElement path; still no throw.
    expect(() => button.click()).not.to.throw();
    expect(el.shadowRoot.querySelectorAll('#ripple')).to.have.lengthOf(1);
  });

  it('Enter key dispatches click', async () => {
    const el = await fixture(html`<lit-paper-button>GO</lit-paper-button>`);
    let clicks = 0;
    el.addEventListener('click', () => {
      clicks += 1;
    });
    el.shadowRoot
      .getElementById('button')
      .dispatchEvent(
        new KeyboardEvent('keyup', { key: 'Enter', bubbles: true })
      );
    expect(clicks).to.equal(1);
  });

  it('Space key dispatches click', async () => {
    const el = await fixture(html`<lit-paper-button>GO</lit-paper-button>`);
    let clicks = 0;
    el.addEventListener('click', () => {
      clicks += 1;
    });
    el.shadowRoot
      .getElementById('button')
      .dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true }));
    expect(clicks).to.equal(1);
  });
});
