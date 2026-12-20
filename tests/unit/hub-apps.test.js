import { describe, expect, it, vi } from 'vitest';
import { HUB_APPS, openApp, readEmbed } from '../../src/lib/hub-apps.js';

function memory() {
  const held = new Map();
  return { getItem: (k) => held.get(k) ?? null, setItem: (k, v) => void held.set(k, v), held };
}

describe('the apps around IO', () => {
  it('lists IO and the five apps, plan and write signing in through IO', () => {
    expect(HUB_APPS.map((a) => a.id)).toEqual(['io', 'plan', 'write', 'think', 'why', 'thing', 'books']);
    expect(HUB_APPS.find((a) => a.id === 'write').href).toBe('https://io.stevehoang.com/hub/open/write');
  });

  it('on its own, opens the other app in this tab and stays put for itself', () => {
    const assign = vi.fn();
    openApp('why', 'think', assign);
    openApp('think', 'think', assign);
    openApp('why', 'nope', assign);
    expect(assign).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledWith('https://think.stevehoang.com/');
  });

  it('takes embed from the address once, drops it and needs a frame', () => {
    const store = memory();
    const replace = vi.fn();
    expect(readEmbed('x', { href: 'https://x.test/a?embed=1&b=2#c' }, store, replace, () => false)).toBe(false);
    expect(replace).toHaveBeenCalledWith('/a?b=2#c');
    expect(store.held.get('x.embed')).toBe('1');
    expect(readEmbed('x', { href: 'https://x.test/' }, store, replace, () => true)).toBe(true);
    expect(readEmbed('y', { href: 'https://x.test/' }, store, replace, () => true)).toBe(false);
  });
});
