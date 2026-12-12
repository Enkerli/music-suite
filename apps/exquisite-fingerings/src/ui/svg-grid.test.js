// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { GridRenderer } from './svg-grid.js';
import { getMidiNote } from '../core/grid.js';

function setup() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  document.body.appendChild(svg);
  const grid = new GridRenderer(svg);
  const clicks = vi.fn();
  grid.setPadClickHandler(clicks);
  grid.render();
  return { svg, grid, clicks };
}

const key = (el, k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));

describe('hex grid keyboard access', () => {
  it('is one tab stop with named pads', () => {
    const { svg } = setup();
    const pads = svg.querySelectorAll('[data-pad]');
    expect(pads).toHaveLength(61);
    expect(svg.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
    const first = svg.querySelector('[data-pad="0,0"]');
    expect(first.getAttribute('role')).toBe('button');
    expect(first.getAttribute('aria-label')).toBe('C3'); // base MIDI 48, C4 = 60
  });

  it('Enter plays the pad and Up moves to the next row', () => {
    const { svg, clicks } = setup();
    const first = svg.querySelector('[data-pad="0,0"]');
    first.focus();
    key(first, 'Enter');
    expect(clicks).toHaveBeenCalledWith(0, 0, 48, 0);
    key(first, 'ArrowUp');
    expect(document.activeElement.dataset.pad).toBe('1,0');
  });

  it('keeps focus on the same pad after a redraw', () => {
    const { svg, grid } = setup();
    const first = svg.querySelector('[data-pad="0,0"]');
    first.focus();
    key(first, 'ArrowRight');
    grid.setHighlightedPCs(new Set([getMidiNote(0, 1, 48) % 12]));
    grid.render();
    expect(document.activeElement.dataset.pad).toBe('0,1');
    expect(document.activeElement.getAttribute('aria-pressed')).toBe('true');
  });
});
