import { describe, expect, it } from 'vitest';
import worker, { PlanMcp } from '../../worker/index.js';
import { buildElements, describeElements, layout } from '../../worker/argument.js';
import { decodeHash } from '../../src/lib/share.js';

const env = { ASSETS: { fetch: () => new Response('app') } };

function rpc(method, params, { id = 1, headers = {}, environment = env } = {}) {
  const request = new Request('https://why.example/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params })
  });
  return worker.fetch(request, environment);
}

async function call(name, args) {
  const response = await rpc('tools/call', { name, arguments: args });
  const body = await response.json();
  return { isError: body.result.isError === true, value: body.result.content[0].text };
}

const argument = {
  claims: [
    { id: 'c', text: 'We should move the launch to May' },
    { id: 'p1', text: 'The payment provider is not ready' },
    { id: 'p2', text: 'Launching without payments loses sign-ups' },
    { id: 'o', text: 'Marketing has already booked April ads', color: 'orange', dashed: true }
  ],
  links: [
    { from: ['p1', 'p2'], to: 'c', label: 'supports' },
    { from: 'o', to: 'c', label: 'objects to' }
  ]
};

describe('mcp endpoint', () => {
  it('answers initialize and lists the tools', async () => {
    const init = await (await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {} })).json();
    expect(init.result.serverInfo.name).toBe('why');
    expect(init.result.protocolVersion).toBe('2025-06-18');
    const list = await (await rpc('tools/list', {})).json();
    expect(list.result.tools.map((tool) => tool.name)).toEqual(['make_argument_map', 'read_argument_map']);
  });

  it('serves the app on every other path', async () => {
    const response = await worker.fetch(new Request('https://why.example/'), env);
    expect(await response.text()).toBe('app');
  });

  it('asks for the token only when one is set', async () => {
    const locked = { ...env, MCP_TOKEN: 'secret' };
    expect((await rpc('tools/list', {}, { environment: locked })).status).toBe(401);
    const open = await rpc('tools/list', {}, { environment: locked, headers: { authorization: 'Bearer secret' } });
    expect(open.status).toBe(200);
  });

  it('makes a link that opens the same map and reads it back', async () => {
    const made = await call('make_argument_map', argument);
    expect(made.isError).toBe(false);
    const { link, claims, arrows } = JSON.parse(made.value);
    expect(link).toMatch(/^https:\/\/why\.example\/#map=[A-Za-z0-9_-]+$/);
    expect([claims, arrows]).toEqual([4, 2]);
    const elements = await decodeHash(link.slice(link.indexOf('#')));
    expect(elements.find((el) => el.id === 'o')).toMatchObject({ color: 'orange', lineType: 'dashed' });
    const read = JSON.parse((await call('read_argument_map', { link })).value);
    expect(read.links).toEqual([
      { from: ['p1', 'p2'], to: 'c', label: 'supports' },
      { from: ['o'], to: 'c', label: 'objects to' }
    ]);
    expect(read.outline[0]).toBe(
      'The payment provider is not ready + Launching without payments loses sign-ups — supports→ We should move the launch to May'
    );
  });

  it('explains mistakes in the input', async () => {
    const missing = await call('make_argument_map', {
      claims: [{ id: 'a', text: 'A' }],
      links: [{ from: 'a', to: 'b' }]
    });
    expect(missing).toEqual({ isError: true, value: 'Arrow 1 points at "b", which is not a claim id.' });
    const twice = await call('make_argument_map', {
      claims: [
        { id: 'a', text: 'A' },
        { id: 'a', text: 'B' }
      ]
    });
    expect(twice.value).toBe('Two claims share the id "a".');
    expect((await call('read_argument_map', { link: 'https://why.example/' })).isError).toBe(true);
    expect((await call('read_argument_map', { link: 'https://why.example/#map=!!' })).isError).toBe(true);
  });
});

describe('layout', () => {
  it('puts reasons above what they support and spreads each row', () => {
    const elements = buildElements(argument);
    const at = Object.fromEntries(elements.filter((el) => 'text' in el).map((el) => [el.id, el]));
    expect(at.p1.y).toBeLessThan(at.c.y);
    expect(at.p1.y).toBe(at.p2.y);
    expect(at.p1.x).not.toBe(at.p2.x);
  });

  it('keeps given positions and survives cycles', () => {
    const placed = layout(
      [{ id: 'a', x: 10, y: 20 }, { id: 'b' }],
      [
        { from: ['a'], to: 'b' },
        { from: ['b'], to: 'a' }
      ]
    );
    expect(placed.get('a')).toEqual({ x: 10, y: 20 });
    expect(Number.isFinite(placed.get('b').y)).toBe(true);
  });

  it('describes a map in plain terms', () => {
    const described = describeElements([
      { id: 'a', text: 'A', x: 0, y: 0, lineType: 'solid' },
      { id: 'b', text: 'B', x: 0, y: 0, lineType: 'solid' },
      { id: 'e', type: '', from: ['a'], to: 'b' }
    ]);
    expect(described.outline).toEqual(['A —→ B']);
  });
});

describe('plan binding', () => {
  it('reaches the tools without a key, even after keys are made', async () => {
    const ask = (body, scope) =>
      PlanMcp.fetch(
        new Request('https://why.stevehoang.com/mcp', {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(scope ? { 'x-plan-scope': scope } : {}) },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, ...body })
        })
      ).then((r) => r.json());
    for (const scope of ['read', 'write', undefined]) {
      const list = await ask({ method: 'tools/list' }, scope);
      expect(list.result.tools.map((t) => t.name)).toEqual(['make_argument_map', 'read_argument_map']);
    }
    const made = await ask(
      { method: 'tools/call', params: { name: 'make_argument_map', arguments: argument } },
      'read'
    );
    expect(made.result.isError).toBeFalsy();
    expect(made.result.content[0].text).toContain('https://why.stevehoang.com/');
  });
});
