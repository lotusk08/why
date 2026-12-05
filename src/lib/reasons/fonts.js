const WEIGHTS = { normal: 400, bold: 700 };
const FONT_TYPES = {
  woff2: 'font/woff2',
  woff: 'font/woff',
  ttf: 'font/ttf',
  truetype: 'font/ttf',
  otf: 'font/otf',
  opentype: 'font/otf'
};
const LOAD_TIMEOUT = 3000;

function unquote(name) {
  return String(name)
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2');
}

function weightOf(value) {
  return Number(WEIGHTS[value] ?? value);
}

function styleOf(value) {
  return value === 'italic' || value?.startsWith?.('oblique') ? 'italic' : 'normal';
}

export function parseFont(font) {
  const match = /^(.*?)(\d+(?:\.\d+)?)px(?:\/\S+)?\s+(.+)$/.exec(String(font).trim());
  if (!match) return null;
  const words = match[1].split(/\s+/).filter(Boolean);
  return {
    style: words.some((word) => styleOf(word) === 'italic') ? 'italic' : 'normal',
    weight: words.map(weightOf).find((weight) => weight >= 1 && weight <= 1000) ?? 400,
    families: match[3].split(',').map((name) => unquote(name).toLowerCase())
  };
}

export function parseUnicodeRange(value) {
  const ranges = [...String(value ?? '').matchAll(/U\+([0-9a-f?]+)(?:-([0-9a-f]+))?/gi)].map(([, start, end]) =>
    end
      ? [parseInt(start, 16), parseInt(end, 16)]
      : [parseInt(start.replace(/\?/g, '0'), 16), parseInt(start.replace(/\?/g, 'f'), 16)]
  );
  return ranges.length ? ranges : [[0, 0x10ffff]];
}

export function covers(ranges, text) {
  for (const char of String(text)) {
    const code = char.codePointAt(0);
    if (ranges.some(([start, end]) => code >= start && code <= end)) return true;
  }
  return false;
}

function weightMatches(range, weight) {
  const [low, high = low] = String(range || 'normal')
    .trim()
    .split(/\s+/)
    .map(weightOf);
  return weight >= low && weight <= high;
}

export function matchFaces(faces, requests) {
  const wanted = requests
    .map((request) => ({ ...parseFont(request.font), text: request.text }))
    .filter((w) => w.families);
  return faces.filter((face) =>
    wanted.some(
      (want) =>
        want.families.includes(face.family.toLowerCase()) &&
        want.style === styleOf(face.style || 'normal') &&
        weightMatches(face.weight, want.weight) &&
        covers(parseUnicodeRange(face.unicodeRange), want.text)
    )
  );
}

function collectFaces(rules, base, faces) {
  for (const rule of rules) {
    if (rule instanceof CSSFontFaceRule) {
      const src = /url\((['"]?)(.+?)\1\)(?:\s*format\((['"]?)(.+?)\3\))?/.exec(rule.style.getPropertyValue('src'));
      if (!src) continue;
      faces.push({
        family: unquote(rule.style.getPropertyValue('font-family')),
        style: rule.style.getPropertyValue('font-style') || 'normal',
        weight: rule.style.getPropertyValue('font-weight') || 'normal',
        unicodeRange: rule.style.getPropertyValue('unicode-range'),
        url: new URL(src[2], base).href,
        format: src[4] ?? ''
      });
    } else if (rule.cssRules) {
      collectFaces(rule.cssRules, base, faces);
    }
  }
  return faces;
}

export function documentFaces(doc = document) {
  const faces = [];
  for (const sheet of doc.styleSheets) {
    try {
      collectFaces(sheet.cssRules, sheet.href ?? doc.baseURI, faces);
    } catch {
      continue;
    }
  }
  return faces;
}

function timeout(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function loadFonts(requests) {
  if (!globalThis.document?.fonts?.load) return Promise.resolve();
  const loads = requests.map(({ font, text }) => document.fonts.load(font, text || ' ').catch(() => []));
  return Promise.race([Promise.all(loads), timeout(LOAD_TIMEOUT)]).then(() => undefined);
}

function base64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

async function dataUrl(url, format) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  const extension = /\.(\w+)(?:[?#].*)?$/.exec(new URL(url).pathname)?.[1]?.toLowerCase();
  const type = FONT_TYPES[format] ?? FONT_TYPES[extension] ?? 'font/woff2';
  return `data:${type};base64,${base64(await response.arrayBuffer())}`;
}

function faceRule(face, data) {
  const parts = [
    `font-family:"${face.family.replace(/"/g, '')}"`,
    `font-style:${face.style}`,
    `font-weight:${face.weight}`,
    `src:url(${data})${face.format ? ` format("${face.format}")` : ''}`
  ];
  if (face.unicodeRange) parts.push(`unicode-range:${face.unicodeRange}`);
  return `@font-face{${parts.join(';')}}`;
}

export async function embedFonts(requests, faces = documentFaces()) {
  const rules = await Promise.all(
    matchFaces(faces, requests).map((face) =>
      dataUrl(face.url, face.format).then(
        (data) => faceRule(face, data),
        () => ''
      )
    )
  );
  return rules.join('');
}
