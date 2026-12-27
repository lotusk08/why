import { afterEach, describe, expect, it, vi } from 'vitest';
import { saveToIo, today } from '../../src/lib/io.js';

const zone = process.env.TZ;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
});

describe('today', () => {
  it('is the local day, not the UTC one', () => {
    process.env.TZ = 'Asia/Ho_Chi_Minh';
    vi.useFakeTimers({ now: new Date('2026-12-26T20:00:00Z') });
    expect(today()).toBe('2026-12-27');
  });
});

describe('saveToIo', () => {
  it('sends only the newest file when pressed again before saving', () => {
    const sent = [];
    const win = { postMessage: (message) => sent.push(message.text) };
    const target = Object.assign(new EventTarget(), { open: () => win });
    vi.stubGlobal('window', target);
    const ready = () =>
      Object.assign(new Event('message'), {
        origin: 'https://io.stevehoang.com',
        source: win,
        data: { type: 'io-ready' }
      });
    saveToIo('why', { text: 'old' });
    target.dispatchEvent(ready());
    saveToIo('why', { text: 'new' });
    target.dispatchEvent(ready());
    expect(sent).toEqual(['old', 'new']);
  });
});
