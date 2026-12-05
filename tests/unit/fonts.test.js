import { afterEach, describe, expect, it, vi } from 'vitest';
import { covers, embedFonts, matchFaces, parseFont, parseUnicodeRange } from '../../src/lib/reasons/fonts.js';

const LATIN = 'U+0-FF, U+131, U+152-153, U+2000-206F';
const VIETNAMESE = 'U+102-103, U+110-111, U+1A0-1A1, U+1AF-1B0, U+300-301, U+1EA0-1EF9';

function face(family, style, weight, subset) {
  return {
    family,
    style,
    weight,
    unicodeRange: subset === 'latin' ? LATIN : VIETNAMESE,
    url: `https://example.test/fonts/${family.replace(/\s/g, '-')}-${subset}-${weight}-${style}.woff2`,
    format: 'woff2'
  };
}

const FACES = [
  face('Inter Display', 'normal', '400', 'latin'),
  face('Inter Display', 'normal', '600', 'latin'),
  face('Inter Display', 'normal', '400', 'vietnamese'),
  face('Inter Display', 'normal', '600', 'vietnamese'),
  face('Newsreader', 'italic', '400', 'latin'),
  face('Newsreader', 'italic', '400', 'vietnamese')
];

const NODE_FONT = '15px -apple-system, BlinkMacSystemFont, "Inter Display", sans-serif';
const LABEL_FONT = 'italic 13px Newsreader, serif';

describe('parseFont', () => {
  it('reads style, weight and families from a canvas font', () => {
    expect(parseFont(NODE_FONT)).toEqual({
      style: 'normal',
      weight: 400,
      families: ['-apple-system', 'blinkmacsystemfont', 'inter display', 'sans-serif']
    });
    expect(parseFont(LABEL_FONT)).toEqual({ style: 'italic', weight: 400, families: ['newsreader', 'serif'] });
    expect(parseFont("italic bold 12px/1.5 'Some Font'")).toEqual({
      style: 'italic',
      weight: 700,
      families: ['some font']
    });
    expect(parseFont('600 9.5px Inter')).toMatchObject({ weight: 600, families: ['inter'] });
    expect(parseFont('not a font')).toBeNull();
  });
});

describe('unicode ranges', () => {
  it('parses single code points, spans and wildcards', () => {
    expect(parseUnicodeRange('U+0-FF, U+131, U+4??')).toEqual([
      [0, 0xff],
      [0x131, 0x131],
      [0x400, 0x4ff]
    ]);
    expect(parseUnicodeRange('')).toEqual([[0, 0x10ffff]]);
  });

  it('tells whether any character of a text falls in a range', () => {
    const latin = parseUnicodeRange(LATIN);
    const vietnamese = parseUnicodeRange(VIETNAMESE);
    expect(covers(latin, 'Plain idea')).toBe(true);
    expect(covers(vietnamese, 'Plain idea')).toBe(false);
    expect(covers(vietnamese, 'nhận')).toBe(true);
    expect(covers(vietnamese, 'Đà')).toBe(true);
  });
});

describe('matchFaces', () => {
  it('keeps only the faces a map draws with', () => {
    const faces = matchFaces(FACES, [
      { font: NODE_FONT, text: 'Plain idea…' },
      { font: LABEL_FONT, text: 'therefore' }
    ]);
    expect(faces).toEqual([FACES[0], FACES[4]]);
  });

  it('adds a subset when the text needs it', () => {
    const faces = matchFaces(FACES, [
      { font: NODE_FONT, text: 'Khách mua chọn vé' },
      { font: LABEL_FONT, text: 'dự kiến' }
    ]);
    expect(faces).toEqual([FACES[0], FACES[2], FACES[4], FACES[5]]);
  });

  it('matches a variable weight range', () => {
    const variable = { ...FACES[0], weight: '100 900' };
    expect(matchFaces([variable], [{ font: NODE_FONT, text: 'a' }])).toEqual([variable]);
  });
});

describe('embedFonts', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('inlines the fonts a map needs as data URLs', async () => {
    const fetch = vi.fn(async () => new Response(new Uint8Array([1, 2, 3, 250])));
    vi.stubGlobal('fetch', fetch);
    const css = await embedFonts([{ font: LABEL_FONT, text: 'therefore' }], FACES);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(FACES[4].url);
    expect(css).toBe(
      '@font-face{font-family:"Newsreader";font-style:italic;font-weight:400;' +
        `src:url(data:font/woff2;base64,AQID+g==) format("woff2");unicode-range:${LATIN}}`
    );
  });

  it('skips a font it cannot fetch rather than failing the export', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => (url.includes('vietnamese') ? new Response('', { status: 404 }) : new Response('x')))
    );
    const css = await embedFonts([{ font: NODE_FONT, text: 'nhận' }], FACES);
    expect(css.match(/@font-face/g)).toHaveLength(1);
    expect(css).toContain(`unicode-range:${LATIN}`);
  });

  it('returns nothing when no face matches', async () => {
    vi.stubGlobal('fetch', vi.fn());
    expect(await embedFonts([{ font: '15px Unknown', text: 'a' }], FACES)).toBe('');
    expect(fetch).not.toHaveBeenCalled();
  });
});
