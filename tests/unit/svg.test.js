import { describe, expect, it } from 'vitest';
import { Graph } from '../../src/lib/reasons/graph.js';
import { createSvgContext, escapeXml } from '../../src/lib/reasons/svg.js';
import { mapFonts, pngScale, renderToSvg } from '../../src/lib/reasons/view.js';

function fakeMeasure() {
  return {
    font: '10px sans-serif',
    textBaseline: 'alphabetic',
    measureText(text) {
      return { width: String(text).length * 7, actualBoundingBoxAscent: this.textBaseline === 'middle' ? 4 : 10 };
    }
  };
}

const theme = {
  background: '#ffffff',
  nodeBg: '#ffffff',
  nodeBorder: '#d4d4d4',
  nodeText: '#4f4f4f',
  edge: '#b3b3b3',
  edgeText: '#868686',
  focus: '#0d6efd',
  hover: '#8e8e8e',
  objection: '#da3633',
  placeholder: '#b5b5b5',
  font: '"Inter Display", sans-serif',
  serif: 'Newsreader, serif',
  colors: { teal: { stroke: '#0c8599', fill: '#e2f1f3' } }
};

describe('SVG context', () => {
  it('records transforms, strokes and dashes', () => {
    const ctx = createSvgContext(fakeMeasure());
    ctx.setTransform(2, 0, 0, 2, 10, 20);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(10, 5.555);
    ctx.strokeStyle = 'red';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 5]);
    ctx.stroke();
    expect(String(ctx)).toBe(
      '<g transform="matrix(2 0 0 2 10 20)">' +
        '<path d="M0 0L10 5.56" fill="none" stroke="red" stroke-width="1.5" stroke-linejoin="miter" stroke-linecap="butt" stroke-dasharray="6 5"/>' +
        '</g>'
    );
  });

  it('draws a full circle as two arcs and rounds rectangle corners', () => {
    const ctx = createSvgContext(fakeMeasure());
    ctx.beginPath();
    ctx.arc(5, 5, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(0, 0, 20, 10, 6);
    ctx.fill();
    expect(String(ctx)).toBe(
      '<path d="M8 5A3 3 0 0 1 2 5A3 3 0 0 1 8 5" fill="#000000"/>' +
        '<path d="M5 0H15A5 5 0 0 1 20 5V5A5 5 0 0 1 15 10H5A5 5 0 0 1 0 5V5A5 5 0 0 1 5 0Z" fill="#000000"/>'
    );
  });

  it('draws part of a circle with the right arc flags', () => {
    const ctx = createSvgContext(fakeMeasure());
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 1.5);
    ctx.fill();
    expect(String(ctx)).toBe('<path d="M10 0A10 10 0 1 1 0 -10" fill="#000000"/>');
  });

  it('moves middle-aligned text onto its baseline and escapes it', () => {
    const ctx = createSvgContext(fakeMeasure());
    ctx.font = 'italic 13px Newsreader, "Times New Roman"';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#4f4f4f';
    ctx.fillText('a < b & c', 50, 20, 30);
    expect(String(ctx)).toBe(
      '<text x="50" y="26" text-anchor="middle" fill="#4f4f4f" style="font: italic 13px Newsreader, &quot;Times New Roman&quot;" textLength="30" lengthAdjust="spacingAndGlyphs">a &lt; b &amp; c</text>'
    );
  });

  it('drops characters that XML cannot hold', () => {
    expect(escapeXml('a\u0000b\u0007c\u000bd\te\nf\ud800g\ufffeh😀')).toBe('abcd\te\nfgh😀');
    const ctx = createSvgContext(fakeMeasure());
    ctx.fillText('bell\u0007', 0, 0);
    expect(String(ctx)).toContain('>bell</text>');
  });

  it('paints cleared areas with the background, if there is one', () => {
    const plain = createSvgContext(fakeMeasure());
    plain.clearRect(0, 0, 10, 10);
    expect(String(plain)).toBe('');
    const filled = createSvgContext(fakeMeasure(), { background: '#000' });
    filled.clearRect(1, 2, 3, 4);
    expect(String(filled)).toBe('<rect x="1" y="2" width="3" height="4" fill="#000"/>');
  });
});

describe('renderToSvg', () => {
  it('draws the whole map on a sized, padded page', () => {
    const graph = new Graph([
      { id: 'p', text: 'Rain & wind', x: 0, y: 0 },
      { id: 'o', text: 'Not <today>', x: 300, y: 0, lineType: 'dashed' },
      { id: 'c', text: 'Stay in', x: 0, y: 200 },
      { from: ['p'], to: 'c' },
      { from: ['o'], to: 'p' }
    ]);
    const svg = renderToSvg(graph, theme, { measure: fakeMeasure() });
    expect(svg.width).toBe(300 + 200 + 48 * 2);
    expect(svg.height).toBe(200 + 56 + 48 * 2);
    expect(svg.markup).toMatch(
      new RegExp(
        `^<svg xmlns="http://www.w3.org/2000/svg" width="${svg.width}" height="${svg.height}" viewBox="0 0 ${svg.width} ${svg.height}"`
      )
    );
    expect(svg.markup).toContain('>Rain &amp; wind</text>');
    expect(svg.markup).toContain('>Not &lt;today&gt;</text>');
    expect(svg.markup).toContain('>objection</text>');
    expect(svg.markup).toContain('>therefore</text>');
    expect(svg.markup).toContain('stroke="#da3633"');
    expect(svg.markup.endsWith('</g></svg>')).toBe(true);
  });

  it('tints a coloured idea and outlines it in its colour', () => {
    const svg = renderToSvg(new Graph([{ id: 't', text: 'Teal', x: 0, y: 0, color: 'teal' }]), theme, {
      measure: fakeMeasure()
    });
    expect(svg.markup).toContain('fill="#e2f1f3"');
    expect(svg.markup).toContain('stroke="#0c8599"');
  });

  it('returns nothing for an empty map', () => {
    expect(renderToSvg(new Graph([]), theme, { measure: fakeMeasure() })).toBeNull();
  });

  it('carries embedded font rules in its own style sheet', () => {
    const graph = new Graph([{ id: 'a', text: 'A', x: 0, y: 0 }]);
    const svg = renderToSvg(graph, theme, { measure: fakeMeasure(), style: '@font-face{font-family:"X"}' });
    expect(svg.markup).toContain(
      '<title>Argument map</title><defs><style>@font-face{font-family:&quot;X&quot;}</style></defs>'
    );
    expect(renderToSvg(graph, theme, { measure: fakeMeasure() }).markup).not.toContain('<style>');
  });
});

describe('mapFonts', () => {
  it('lists each font with every character it has to draw', () => {
    const graph = new Graph([
      { id: 'a', text: 'Khách', x: 0, y: 0 },
      { id: 'b', text: 'mua', x: 300, y: 0 },
      { from: ['a'], to: 'b', type: 'dự kiến' }
    ]);
    const [node, label] = mapFonts(graph, theme);
    expect(node.font).toBe('15px "Inter Display", sans-serif');
    expect(label.font).toBe('italic 13px Newsreader, serif');
    expect([...'Khách mua…'].every((char) => char === ' ' || node.text.includes(char))).toBe(true);
    expect([...'dự kiến therefore objection ·'].every((char) => label.text.includes(char))).toBe(true);
    expect(new Set(node.text).size).toBe(node.text.length);
  });
});

describe('pngScale', () => {
  it('keeps twice the size for a map that fits', () => {
    expect(pngScale(1212, 700)).toBe(2);
  });

  it('shrinks a big map to stay inside canvas limits', () => {
    const area = pngScale(6000, 4000);
    expect(6000 * area * 4000 * area).toBeLessThanOrEqual(4096 * 4096 + 1);
    const wide = pngScale(40000, 300);
    expect(40000 * wide).toBeLessThanOrEqual(16384);
  });
});
