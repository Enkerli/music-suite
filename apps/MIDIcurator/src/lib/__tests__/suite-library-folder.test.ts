// @vitest-environment jsdom
import { describe, it, expect, beforeAll } from 'vitest';
import { canOpenFolder } from '../suite-library';

describe('canOpenFolder', () => {
  const as = (s: string) => Object.defineProperty(window.navigator, 'userAgent', { value: s, configurable: true });
  beforeAll(() => {
    // Browsers have webkitdirectory on inputs; jsdom doesn't.
    if (!('webkitdirectory' in HTMLInputElement.prototype)) Object.defineProperty(HTMLInputElement.prototype, 'webkitdirectory', { value: false, writable: true });
  });

  it('is true in a desktop browser, Chromium included', () => {
    as('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36');
    expect(canOpenFolder()).toBe(true);
    as('Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0');
    expect(canOpenFolder()).toBe(true);
  });

  it('is false on an iPad or a phone, which can\'t pick a folder', () => {
    as('Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1');
    expect(canOpenFolder()).toBe(false);
    as('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148');
    expect(canOpenFolder()).toBe(false);
  });
});
