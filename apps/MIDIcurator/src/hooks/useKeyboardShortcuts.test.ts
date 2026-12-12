// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { deleteAllowedFrom } from './useKeyboardShortcuts';

describe('Delete removes a clip only from where it should', () => {
  it('works from the page itself', () => {
    expect(deleteAllowedFrom(document.body)).toBe(true);
  });

  it('works from the selected clip card, not from another card', () => {
    document.body.innerHTML = `
      <div class="mc-clip-card" role="button" tabindex="0" aria-pressed="true" id="sel"><span id="inner"></span></div>
      <div class="mc-clip-card" role="button" tabindex="0" aria-pressed="false" id="other"></div>`;
    expect(deleteAllowedFrom(document.getElementById('sel'))).toBe(true);
    expect(deleteAllowedFrom(document.getElementById('inner'))).toBe(true);
    expect(deleteAllowedFrom(document.getElementById('other'))).toBe(false);
  });

  it('never fires from a focused button or field', () => {
    const button = document.createElement('button');
    const input = document.createElement('input');
    document.body.replaceChildren(button, input);
    expect(deleteAllowedFrom(button)).toBe(false);
    expect(deleteAllowedFrom(input)).toBe(false);
  });
});
