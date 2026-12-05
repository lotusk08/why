import { NODE_COLORS, NODE_MIN_HEIGHT, NODE_WIDTH, placeNode } from './element.js';
import { arrowHead, boundaryPoint, bounds, routeEdge, wrapText } from './layout.js';
import { createSvgContext, escapeXml } from './svg.js';

const FONT_SIZE = 15;
const LINE_HEIGHT = 1.35;
const PADDING = 12;
const RADIUS = 6;
const LABEL_SIZE = 13;
const PNG_SCALE = 2;
const MAX_CANVAS_SIDE = 16384;
const MAX_CANVAS_AREA = 4096 * 4096;

const VARIABLES = {
  background: '--main-bg',
  nodeBg: '--canvas-node-bg',
  nodeBorder: '--canvas-node-border',
  nodeText: '--canvas-node-text',
  edge: '--canvas-edge',
  edgeText: '--canvas-edge-text',
  focus: '--canvas-focus',
  hover: '--canvas-hover',
  objection: '--canvas-objection',
  placeholder: '--canvas-placeholder',
  font: '--font-sans',
  serif: '--font-serif'
};

const FALLBACK = {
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
  font: 'sans-serif',
  serif: 'serif'
};

const FONT_KEYS = new Set(['font', 'serif']);
const TINT = 0.14;

function channels(color) {
  return (String(color).match(/[\d.]+/g) || []).slice(0, 3).map(Number);
}

function mix(color, base, amount) {
  const top = channels(color);
  const bottom = channels(base);
  if (top.length < 3 || bottom.length < 3) return base;
  return `rgb(${bottom.map((value, i) => Math.round(value + (top[i] - value) * amount)).join(', ')})`;
}

export function readTheme(element) {
  const probe = document.createElement('span');
  probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;width:0;height:0;overflow:hidden';
  element.appendChild(probe);
  const theme = {};
  for (const [key, name] of Object.entries(VARIABLES)) {
    if (FONT_KEYS.has(key)) {
      probe.style.fontFamily = `var(${name})`;
      theme[key] = getComputedStyle(probe).fontFamily || FALLBACK[key];
    } else {
      probe.style.color = `var(${name})`;
      theme[key] = getComputedStyle(probe).color || FALLBACK[key];
    }
  }
  theme.colors = {};
  for (const name of NODE_COLORS) {
    probe.style.color = `var(--node-${name})`;
    const stroke = getComputedStyle(probe).color;
    theme.colors[name] = { stroke, fill: mix(stroke, theme.nodeBg, TINT) };
  }
  probe.remove();
  return theme;
}

export function nodeFont(theme) {
  return `${FONT_SIZE}px ${theme.font}`;
}

export function labelFont(theme) {
  return `italic ${LABEL_SIZE}px ${theme.serif}`;
}

function measureNode(ctx, node, theme) {
  const font = nodeFont(theme);
  ctx.font = font;
  const key = `${font}\n${node.text}`;
  if (node.measured !== key) {
    node.lines = node.text ? wrapText(ctx, node.text, NODE_WIDTH - PADDING * 2) : [];
    node.measured = key;
  }
  const textHeight = Math.max(1, node.lines.length) * FONT_SIZE * LINE_HEIGHT;
  node.height = Math.max(NODE_MIN_HEIGHT, Math.round(textHeight + PADDING * 2));
  placeNode(node, node);
}

export function measureAll(ctx, graph, theme) {
  graph.nodes.forEach((node) => measureNode(ctx, node, theme));
}

function uniqueChars(texts) {
  return [...new Set(texts.join(''))].join('');
}

export function mapFonts(graph, theme) {
  return [
    { font: nodeFont(theme), text: uniqueChars([...graph.nodes.map((node) => node.text), '…']) },
    { font: labelFont(theme), text: uniqueChars([...graph.edges.map((edge) => edge.type), 'therefore objection · ']) }
  ];
}

function edgeLabel(edge, graph) {
  return edge.type || (graph.isObjection(edge) ? 'objection' : 'therefore');
}

function arrowBase(head) {
  return { x: (head[1].x + head[2].x) / 2, y: (head[1].y + head[2].y) / 2 };
}

function fillHead(ctx, head) {
  ctx.beginPath();
  ctx.moveTo(head[0].x, head[0].y);
  ctx.lineTo(head[1].x, head[1].y);
  ctx.lineTo(head[2].x, head[2].y);
  ctx.closePath();
  ctx.fill();
}

function drawEdge(ctx, edge, graph, theme, scale) {
  if (edge.mirror) return;
  routeEdge(edge, graph);
  if (!edge.paths.length) return;
  const reverse = edge.twoWay ? graph.reverseOf(edge) : null;
  const objection = graph.isObjection(edge) || (reverse ? graph.isObjection(reverse) : false);
  const active = edge.focused || edge.hovering;
  const color = edge.focused ? theme.focus : edge.hovering ? theme.hover : objection ? theme.objection : theme.edge;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = active ? 2 : 1.5;
  ctx.setLineDash(objection ? [6, 5] : []);
  const last = edge.paths.length - 1;
  const first = edge.paths[0];
  const head = arrowHead(edge.paths[last]);
  const base = arrowBase(head);
  const tail = reverse ? arrowHead({ x1: first.x2, y1: first.y2, x2: first.x1, y2: first.y1 }) : null;
  const tailBase = tail ? arrowBase(tail) : null;
  ctx.beginPath();
  edge.paths.forEach((s, i) => {
    const from = i === 0 && tailBase ? tailBase : { x: s.x1, y: s.y1 };
    const to = i === last ? base : { x: s.x2, y: s.y2 };
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
  });
  ctx.stroke();
  ctx.setLineDash([]);

  fillHead(ctx, head);
  if (tail) fillHead(ctx, tail);

  if (edge.from.length > 1) {
    ctx.beginPath();
    ctx.arc(edge.center.x, edge.center.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  const label = edgeLabel(edge, graph);
  const other = reverse ? edgeLabel(reverse, graph) : label;
  const text = other === label ? label : `${label} · ${other}`;
  ctx.font = labelFont(theme);
  const width = ctx.measureText(text).width;
  edge.label = { text, width };
  const pad = 6 / Math.max(scale, 0.5);
  if (edge.labelSide) {
    const side = edge.labelSide;
    const reach = Math.abs(side.x) * (width / 2 + 10) + Math.abs(side.y) * (LABEL_SIZE / 2 + 8);
    edge.labelAt = { x: edge.labelAt.x + side.x * reach, y: edge.labelAt.y + side.y * reach };
  }
  const at = edge.labelAt;
  ctx.clearRect(at.x - width / 2 - pad, at.y - LABEL_SIZE * 0.7, width + pad * 2, LABEL_SIZE * 1.4);
  ctx.fillStyle = active ? color : theme.edgeText;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, at.x, at.y);
}

function drawPreview(ctx, { from, to }, theme) {
  const start = boundaryPoint(to, from, 0);
  const end = boundaryPoint(from, to, 1);
  const head = arrowHead({ x1: start.x, y1: start.y, x2: end.x, y2: end.y });
  const base = arrowBase(head);
  ctx.strokeStyle = theme.focus;
  ctx.fillStyle = theme.focus;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.lineTo(base.x, base.y);
  ctx.stroke();
  ctx.setLineDash([]);
  fillHead(ctx, head);
}

function outlineSource(ctx, node, theme) {
  ctx.beginPath();
  ctx.roundRect(node.x1 - 4, node.y1 - 4, node.width + 8, node.height + 8, RADIUS + 3);
  ctx.strokeStyle = theme.focus;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 3]);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawNode(ctx, node, theme) {
  const objection = node.lineType === 'dashed';
  const tint = node.color ? theme.colors?.[node.color] : null;
  ctx.beginPath();
  ctx.roundRect(node.x1, node.y1, node.width, node.height, RADIUS);
  ctx.fillStyle = tint?.fill ?? theme.nodeBg;
  ctx.fill();
  ctx.lineWidth = node.focused ? 2 : 1;
  ctx.strokeStyle = node.focused
    ? theme.focus
    : node.hovering
      ? theme.hover
      : objection
        ? theme.objection
        : (tint?.stroke ?? theme.nodeBorder);
  ctx.setLineDash(objection ? [5, 4] : []);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.font = nodeFont(theme);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lineHeight = FONT_SIZE * LINE_HEIGHT;
  if (!node.lines.length) {
    ctx.fillStyle = theme.placeholder;
    ctx.fillText('…', node.x, node.y);
    return;
  }
  ctx.fillStyle = theme.nodeText;
  const top = node.y - (node.lines.length * lineHeight) / 2;
  node.lines.forEach((line, i) => ctx.fillText(line, node.x, top + (i + 0.5) * lineHeight, node.width - PADDING));
}

function paint(ctx, graph, camera, theme, dpr = 1, preview = null) {
  const k = camera.scale * dpr;
  ctx.setTransform(k, 0, 0, k, camera.offset.x * k, camera.offset.y * k);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  measureAll(ctx, graph, theme);
  graph.markPairs().forEach((edge) => drawEdge(ctx, edge, graph, theme, camera.scale));
  if (preview) drawPreview(ctx, preview, theme);
  const nodes = graph.nodes;
  nodes.filter((node) => !node.focused).forEach((node) => drawNode(ctx, node, theme));
  nodes.filter((node) => node.focused).forEach((node) => drawNode(ctx, node, theme));
  if (preview) outlineSource(ctx, preview.from, theme);
}

export function createView(container) {
  const canvas = document.createElement('canvas');
  canvas.className = 'reasons-canvas';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Argument map');
  canvas.tabIndex = -1;
  container.appendChild(canvas);
  const ctx = canvas.getContext('2d', { alpha: true });
  const size = { width: 0, height: 0, dpr: 1 };

  function resize() {
    const rect = container.getBoundingClientRect();
    size.width = Math.max(1, Math.round(rect.width));
    size.height = Math.max(1, Math.round(rect.height));
    size.dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(size.width * size.dpr);
    canvas.height = Math.round(size.height * size.dpr);
    canvas.style.width = `${size.width}px`;
    canvas.style.height = `${size.height}px`;
  }

  function render(graph, camera, theme, preview) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    paint(ctx, graph, camera, theme, size.dpr, preview);
  }

  function destroy() {
    canvas.remove();
  }

  resize();
  return { canvas, ctx, size, resize, render, destroy };
}

function framed(ctx, graph, theme, padding) {
  measureAll(ctx, graph, theme);
  const box = bounds(graph.nodes);
  if (!box) return null;
  return {
    width: Math.ceil(box.x2 - box.x1 + padding * 2),
    height: Math.ceil(box.y2 - box.y1 + padding * 2),
    camera: { scale: 1, offset: { x: padding - box.x1, y: padding - box.y1 } }
  };
}

export function pngScale(width, height, preferred = PNG_SCALE) {
  return Math.min(
    preferred,
    MAX_CANVAS_SIDE / width,
    MAX_CANVAS_SIDE / height,
    Math.sqrt(MAX_CANVAS_AREA / (width * height))
  );
}

export function renderToBlob(graph, theme, { padding = 48, scale = PNG_SCALE } = {}) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const frame = framed(ctx, graph, theme, padding);
  if (!frame) return Promise.resolve(null);
  const k = pngScale(frame.width, frame.height, scale);
  canvas.width = Math.max(1, Math.floor(frame.width * k));
  canvas.height = Math.max(1, Math.floor(frame.height * k));
  paint(ctx, graph, frame.camera, theme, k);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = theme.background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

export function renderToSvg(graph, theme, { padding = 48, measure = null, style = '' } = {}) {
  const ctx = createSvgContext(measure ?? document.createElement('canvas').getContext('2d'), {
    background: theme.background
  });
  const frame = framed(ctx, graph, theme, padding);
  if (!frame) return null;
  const { width, height } = frame;
  ctx.fillStyle = theme.background;
  ctx.fillRect(0, 0, width, height);
  paint(ctx, graph, frame.camera, theme);
  return {
    width,
    height,
    markup: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xml:space="preserve"><title>Argument map</title>${style ? `<defs><style>${escapeXml(style)}</style></defs>` : ''}${ctx}</svg>`
  };
}
