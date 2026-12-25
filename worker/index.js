import { hubKeys, mcpCaller } from './mcp-keys.js';
import { serveMcp } from './mcp-rpc.js';
import { INSTRUCTIONS, argumentTools } from './argument.js';

export { McpKeys } from './mcp-keys.js';

// Plan's MCP reaches these tools over a service binding to this entrypoint, which
// nothing outside the account can call; x-plan-scope says whether plan's caller may change things.
export const PlanMcp = {
  fetch(request) {
    const write = request.headers.get('x-plan-scope') === 'write';
    const tools = argumentTools(new URL(request.url).origin).filter((tool) => write || tool.annotations?.readOnlyHint);
    return serveMcp(request, { name: 'why', version: '1.0.0', instructions: INSTRUCTIONS, tools });
  }
};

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
