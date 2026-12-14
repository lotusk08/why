import { ToolError } from './mcp-rpc.js';
import { decodeHash, encodeMap, validateMap } from '../src/lib/share.js';
import { NODE_COLORS } from '../src/lib/reasons/element.js';

const MAX_CLAIMS = 300;
const MAX_LINKS = 600;
const MAX_TEXT = 4000;
const ROW_GAP = 170;
const COLUMN_GAP = 260;

export const INSTRUCTIONS = [
  'Think Why? maps an argument as claims on a canvas joined by arrows.',
  'An arrow runs from the claims that give a reason to the claim they bear on.',
  'Several claims in one arrow mean they only work together; separate arrows mean independent reasons.',
  'Label an arrow with a short verb phrase such as "supports", "because", "objects to" or "rebuts".',
  'Maps are kept in the browser, so this server cannot see saved maps.',
  'make_argument_map returns a link that opens the map in the app; read_argument_map reads a link someone shared.'
].join(' ');

function claimId(value, index) {
  if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 64);
  return `c${index + 1}`;
}

function readClaims(list) {
  if (!Array.isArray(list) || list.length === 0) throw new ToolError('Give at least one claim.');
  if (list.length > MAX_CLAIMS) throw new ToolError(`A map holds at most ${MAX_CLAIMS} claims.`);
  const seen = new Set();
  return list.map((item, index) => {
    const claim = typeof item === 'string' ? { text: item } : item;
    if (!claim || typeof claim.text !== 'string' || !claim.text.trim()) {
      throw new ToolError(`Claim ${index + 1} needs text.`);
    }
    const id = claimId(claim.id, index);
    if (seen.has(id)) throw new ToolError(`Two claims share the id "${id}".`);
    seen.add(id);
    if (claim.color && !NODE_COLORS.includes(claim.color)) {
      throw new ToolError(`Colour "${claim.color}" is not one of ${NODE_COLORS.join(', ')}.`);
    }
    return {
      id,
      text: claim.text.trim().slice(0, MAX_TEXT),
      color: claim.color || undefined,
      dashed: claim.dashed === true,
      x: Number.isFinite(claim.x) ? claim.x : undefined,
      y: Number.isFinite(claim.y) ? claim.y : undefined
    };
  });
}

function readLinks(list, ids) {
  if (list === undefined) return [];
  if (!Array.isArray(list)) throw new ToolError('links must be a list.');
  if (list.length > MAX_LINKS) throw new ToolError(`A map holds at most ${MAX_LINKS} arrows.`);
  return list.map((item, index) => {
    const from = [item?.from].flat().filter((id) => typeof id === 'string');
    if (from.length === 0 || typeof item?.to !== 'string') {
      throw new ToolError(`Arrow ${index + 1} needs "from" and "to" claim ids.`);
    }
    for (const id of [...from, item.to]) {
      if (!ids.has(id)) throw new ToolError(`Arrow ${index + 1} points at "${id}", which is not a claim id.`);
    }
    if (from.includes(item.to)) throw new ToolError(`Arrow ${index + 1} points a claim at itself.`);
    return {
      id: `l${index + 1}`,
      type: typeof item.label === 'string' ? item.label.trim().slice(0, MAX_TEXT) : '',
      from: [...new Set(from)],
      to: item.to
    };
  });
}

function ranks(claims, links) {
  const below = new Map(claims.map((claim) => [claim.id, []]));
  for (const link of links) for (const id of link.from) below.get(id).push(link.to);
  const rank = new Map();
  const visiting = new Set();
  const depth = (id) => {
    if (rank.has(id)) return rank.get(id);
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const value = below.get(id).reduce((most, next) => Math.max(most, depth(next) + 1), 0);
    visiting.delete(id);
    rank.set(id, value);
    return value;
  };
  claims.forEach((claim) => depth(claim.id));
  return rank;
}

export function layout(claims, links) {
  const rank = ranks(claims, links);
  const top = Math.max(...rank.values());
  const rows = new Map();
  for (const claim of claims) {
    const row = top - rank.get(claim.id);
    rows.set(row, [...(rows.get(row) ?? []), claim]);
  }
  const placed = new Map();
  for (const [row, members] of rows) {
    members.forEach((claim, index) => {
      placed.set(claim.id, {
        x: claim.x ?? (index - (members.length - 1) / 2) * COLUMN_GAP,
        y: claim.y ?? (row - top / 2) * ROW_GAP
      });
    });
  }
  return placed;
}

export function buildElements(input) {
  const claims = readClaims(input.claims);
  const links = readLinks(input.links, new Set(claims.map((claim) => claim.id)));
  const placed = layout(claims, links);
  const nodes = claims.map((claim) => ({
    id: claim.id,
    text: claim.text,
    ...placed.get(claim.id),
    lineType: claim.dashed ? 'dashed' : 'solid',
    ...(claim.color && { color: claim.color })
  }));
  return validateMap([...nodes, ...links]);
}

export function describeElements(elements) {
  const claims = elements.filter((el) => typeof el.text === 'string');
  const links = elements.filter((el) => typeof el.text !== 'string');
  const name = new Map(claims.map((claim) => [claim.id, claim.text]));
  const outline = links.map((link) => {
    const from = link.from.map((id) => name.get(id) ?? id).join(' + ');
    return `${from} —${link.type ? ` ${link.type}` : ''}→ ${name.get(link.to) ?? link.to}`;
  });
  return {
    claims: claims.map((claim) => ({
      id: claim.id,
      text: claim.text,
      ...(claim.color && { color: claim.color }),
      ...(claim.lineType === 'dashed' && { dashed: true })
    })),
    links: links.map((link) => ({ from: link.from, to: link.to, ...(link.type && { label: link.type }) })),
    outline
  };
}

function hashOf(link) {
  const text = String(link ?? '').trim();
  const at = text.indexOf('#');
  if (at === -1) throw new ToolError('That link has no map in it: Think Why? links carry the map after "#".');
  return text.slice(at);
}

export function argumentTools(origin) {
  return [
    {
      name: 'make_argument_map',
      title: 'Make an argument map',
      description: [
        'Lay out an argument as claims and arrows and return a link that opens it in Think Why?.',
        'Each arrow goes from the claim or claims that give a reason to the claim they bear on.',
        'Put claims that only work together in one arrow; give independent reasons their own arrows.',
        'Claims are placed in rows from reasons at the top to the conclusion at the bottom unless x and y are given.',
        'Show the user the link; the map opens in their browser and they can edit and save it there.'
      ].join(' '),
      inputSchema: {
        type: 'object',
        properties: {
          claims: {
            type: 'array',
            description: 'The claims on the map.',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string', description: 'Short id that arrows refer to, such as "c1".' },
                text: { type: 'string', description: 'The claim, in a sentence.' },
                color: { type: 'string', enum: NODE_COLORS, description: 'Optional colour.' },
                dashed: { type: 'boolean', description: 'Dashed outline, for an assumption or a doubtful claim.' },
                x: { type: 'number', description: 'Optional position; 0,0 is the centre.' },
                y: { type: 'number', description: 'Optional position; y grows downward.' }
              },
              required: ['id', 'text']
            }
          },
          links: {
            type: 'array',
            description: 'The arrows between claims.',
            items: {
              type: 'object',
              properties: {
                from: {
                  oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
                  description: 'Claim id, or several ids that only work together.'
                },
                to: { type: 'string', description: 'Claim id the reason bears on.' },
                label: { type: 'string', description: 'Short label such as "supports" or "objects to".' }
              },
              required: ['from', 'to']
            }
          }
        },
        required: ['claims']
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
      async run(args) {
        const elements = buildElements(args);
        const link = `${origin}/#${await encodeMap(elements)}`;
        return { link, claims: args.claims.length, arrows: elements.length - args.claims.length };
      }
    },
    {
      name: 'read_argument_map',
      title: 'Read an argument map link',
      description: 'Read a Think Why? share link and return its claims, arrows and a plain outline of the argument.',
      inputSchema: {
        type: 'object',
        properties: { link: { type: 'string', description: 'A Think Why? link, with the map after "#".' } },
        required: ['link']
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
      async run(args) {
        const elements = await decodeHash(hashOf(args.link));
        if (!elements) throw new ToolError('That link does not hold a map Think Why? can read.');
        return describeElements(elements);
      }
    }
  ];
}
