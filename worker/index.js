import { hubKeys, mcpCaller } from './mcp-keys.js';
import { serveMcp } from './mcp-rpc.js';
import { INSTRUCTIONS, argumentTools } from './argument.js';

export { McpKeys } from './mcp-keys.js';

export async function handleMcp(request, env) {
  if (!(await mcpCaller(request, env))) {
    return new Response('Unauthorized', { status: 401, headers: { 'www-authenticate': 'Bearer' } });
  }
  const tools = argumentTools(new URL(request.url).origin);
  return serveMcp(request, { name: 'why', version: '1.0.0', instructions: INSTRUCTIONS, tools });
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname === '/mcp') return handleMcp(request, env);
    const keys = await hubKeys(request, env, 'why', ['write']);
    if (keys) return keys;
    return env.ASSETS.fetch(request);
  }
};
