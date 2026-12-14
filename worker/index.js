import { bearer, serveMcp } from './mcp-rpc.js';
import { INSTRUCTIONS, argumentTools } from './argument.js';

async function sameSecret(a, b) {
  const digest = async (value) =>
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  const [left, right] = await Promise.all([digest(a), digest(b)]);
  let differences = 0;
  for (let i = 0; i < left.length; i++) differences |= left[i] ^ right[i];
  return differences === 0;
}

export async function handleMcp(request, env) {
  const token = (env.MCP_TOKEN ?? '').trim();
  if (token && !(await sameSecret(token, bearer(request)))) {
    return new Response('Unauthorized', { status: 401, headers: { 'www-authenticate': 'Bearer' } });
  }
  const tools = argumentTools(new URL(request.url).origin);
  return serveMcp(request, { name: 'why', version: '1.0.0', instructions: INSTRUCTIONS, tools });
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname === '/mcp') return handleMcp(request, env);
    return env.ASSETS.fetch(request);
  }
};
