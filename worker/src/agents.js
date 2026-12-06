// The agents Neo created (scout, auditor, trader). Each one is an ENS name on Sepolia; what it is comes from
// the NeoSpawner contract's records for that name, not from this file. This file only says what each does.
import { createPublicClient, http, namehash, parseAbi } from 'viem';
import { sepolia } from 'viem/chains';
import { privateKeyToAccount } from 'viem/accounts';
import { MIRROR, isTokenId } from '../../service/check.mjs';
import { LIMITS } from '../../service/guard.mjs';

export const PARENT = 'neo.vyqno.eth';
export const LABELS = ['scout', 'auditor', 'trader'];
const MCP_VERSION = '2025-06-18';
const MAX_NEW_TOKENS = 5;
const TOKEN_IN_TEXT = /\d{1,10}\.\d{1,10}\.\d{1,18}/;
const SPAWNER_ABI = parseAbi(['function text(bytes32 node, string key) view returns (string)']);
const DEFAULT_RPC = 'https://ethereum-sepolia-rpc.publicnode.com';

export const ensNameOf = (label) => `${label}.${PARENT}`;
export const checkNameOf = (token) => `${token.replaceAll('.', '-')}.check.${PARENT}`;

/** reads one text record of an agent from the NeoSpawner contract */
export function chainReader(env) {
  const client = createPublicClient({ chain: sepolia, transport: http(env.SEPOLIA_RPC ?? DEFAULT_RPC) });
  return (label, key) => client.readContract({
    address: env.SPAWNER_ADDRESS, abi: SPAWNER_ABI, functionName: 'text', args: [namehash(ensNameOf(label)), key],
  });
}

/** the agent as ENS describes it, or undefined if its name is not alive (never created, retired or expired) */
export async function readAgent(label, read) {
  if (!LABELS.includes(label)) return undefined;
  const [description, endpoint, status, parent] = await Promise.all(
    ['description', 'agent-endpoint[mcp]', 'status', 'parent'].map((key) => read(label, key)),
  );
  if (!description) return undefined;
  return { label, name: ensNameOf(label), description, endpoint, status: status || null, parent };
}

const TOOLS = {
  scout: {
    name: 'new_tokens',
    description: 'The newest tokens on Hedera testnet, each with the ENS name that answers a risk check for it.',
    inputSchema: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: MAX_NEW_TOKENS } } },
  },
  auditor: {
    name: 'audit',
    description: 'What the issuer of a Hedera token can do to a holder, signed by the auditor.',
    inputSchema: { type: 'object', properties: { token: { type: 'string' } }, required: ['token'] },
  },
  trader: {
    name: 'decide',
    description: 'Would a small position in this token be allowed under Neo\'s limits? Decides only; never trades.',
    inputSchema: { type: 'object', properties: { token: { type: 'string' } }, required: ['token'] },
  },
};
const ABOUT = { name: 'about', description: 'Who this agent is, from its ENS records.', inputSchema: { type: 'object', properties: {} } };

export async function newTokens(limit, { fetcher = fetch } = {}) {
  const count = Math.min(Math.max(Number(limit) || 3, 1), MAX_NEW_TOKENS);
  const response = await fetcher(`${MIRROR}/api/v1/tokens?order=desc&limit=${count}`, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error('Mirror node answered ' + response.status);
  const { tokens = [] } = await response.json();
  return tokens.map((t) => ({ token: t.token_id, symbol: t.symbol, ens: checkNameOf(t.token_id) }));
}

export async function audit(token, { check, key }) {
  const assessment = await check(token);
  const message = `neo-audit:${token}:${assessment.verdict}:${(assessment.reasons ?? []).join('|')}`;
  const signature = key ? await privateKeyToAccount(key).signMessage({ message }) : null;
  return {
    token, verdict: assessment.verdict, reasons: assessment.reasons ?? [], ens: checkNameOf(token),
    signedBy: key ? privateKeyToAccount(key).address : null, message, signature,
  };
}

export async function decide(token, { check }) {
  const { verdict, reasons = [] } = await check(token);
  const allowed = verdict === 'no-issuer-controls-found';
  return {
    token, decision: allowed ? 'eligible' : 'skip', maxUsd: allowed ? LIMITS.perPaymentUsd : 0,
    why: allowed ? 'No issuer controls found. Position capped by Guard.' : `Verdict is ${verdict}: ${reasons[0] ?? 'issuer keeps control'}`,
    executes: false,
  };
}

/** run one agent's tool. `deps` carries check, key, fetcher so tests can replace them. */
export async function runTool(agent, tool, args, deps) {
  if (tool === 'about') return agent;
  if (TOOLS[agent.label]?.name !== tool) throw new Error(`${agent.name} has no tool ${tool}`);
  if (agent.label === 'scout') return newTokens(args?.limit, deps);
  if (!isTokenId(args?.token)) throw new Error('token must look like 0.0.1234');
  return agent.label === 'auditor' ? audit(args.token, deps) : decide(args.token, deps);
}

export function agentCard(agent, base) {
  const tool = TOOLS[agent.label];
  return {
    protocolVersion: '0.3.0', name: agent.name, description: agent.description,
    url: `${base}/agents/${agent.label}/a2a`, preferredTransport: 'JSONRPC', version: '0.1.0',
    provider: { organization: PARENT, url: 'https://github.com/vyqno/neo' },
    capabilities: { streaming: false, pushNotifications: false },
    defaultInputModes: ['text/plain'], defaultOutputModes: ['application/json'],
    skills: [{ id: tool.name, name: tool.name, description: tool.description, tags: ['hedera', agent.label] }],
    ens: agent.name, parent: agent.parent, status: agent.status,
  };
}

/** one MCP JSON-RPC message for one agent */
export async function mcpFor(agent, message, deps) {
  const { id, method, params } = message ?? {};
  const reply = (result) => ({ status: 200, body: { jsonrpc: '2.0', id, result } });
  const fail = (code, text) => ({ status: 200, body: { jsonrpc: '2.0', id, error: { code, message: text } } });
  if (method === 'initialize') {
    return reply({ protocolVersion: MCP_VERSION, capabilities: { tools: {} }, serverInfo: { name: agent.name, version: '0.1.0' } });
  }
  if (method === 'notifications/initialized') return { status: 202 };
  if (method === 'ping') return reply({});
  if (method === 'tools/list') return reply({ tools: [ABOUT, TOOLS[agent.label]] });
  if (method !== 'tools/call') return fail(-32601, 'Method not found');
  try {
    const result = await runTool(agent, params?.name, params?.arguments, deps);
    return reply({ content: [{ type: 'text', text: JSON.stringify(result) }] });
  } catch (error) {
    return fail(-32602, error.message);
  }
}

/** A2A message/send: a token id in the text goes to the agent's tool */
export async function a2aFor(agent, message, deps) {
  const id = message?.id ?? null;
  const text = (message?.params?.message?.parts ?? []).map((part) => part.text ?? '').join(' ');
  const token = text.match(TOKEN_IN_TEXT)?.[0];
  const tool = TOOLS[agent.label].name;
  if (message?.method !== 'message/send' || (agent.label !== 'scout' && !token)) {
    return { jsonrpc: '2.0', id, error: { code: -32602, message: 'Send message/send with text like "0.0.5"' } };
  }
  try {
    const result = await runTool(agent, tool, { token, limit: 3 }, deps);
    return { jsonrpc: '2.0', id, result: { kind: 'message', role: 'agent', messageId: crypto.randomUUID(), parts: [{ kind: 'text', text: JSON.stringify(result) }] } };
  } catch (error) {
    return { jsonrpc: '2.0', id, error: { code: -32602, message: error.message } };
  }
}

/**
 * The three agents working together: scout finds, auditor checks and signs, trader decides.
 * `note` records each hop in the public feed as agent-to-agent traffic.
 */
export async function pipeline(read, deps, note) {
  const agents = Object.fromEntries(await Promise.all(LABELS.map(async (label) => [label, await readAgent(label, read)])));
  const missing = LABELS.filter((label) => !agents[label]);
  if (missing.length) throw new Error(`Not alive on ENS: ${missing.join(', ')}`);

  const found = await runTool(agents.scout, 'new_tokens', { limit: 3 }, deps);
  await note({ peer: agents.scout.name, route: 'scout -> neo: new_tokens', note: `${found.length} tokens` });
  const out = [];
  for (const { token, ens } of found) {
    const audited = await runTool(agents.auditor, 'audit', { token }, deps);
    await note({ peer: agents.auditor.name, route: 'scout -> auditor: audit', note: `${token} ${audited.verdict}` });
    const decision = await runTool(agents.trader, 'decide', { token }, deps);
    await note({ peer: agents.trader.name, route: 'auditor -> trader: decide', note: `${token} ${decision.decision}` });
    out.push({ token, ens, verdict: audited.verdict, signedBy: audited.signedBy, decision: decision.decision, maxUsd: decision.maxUsd });
  }
  return out;
}

/** ERC-8004 registration file for one agent. `registrations` is filled in after the agent is registered on chain. */
export function agentRegistration(agent, base, registrations = []) {
  return {
    type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1',
    name: agent.name,
    description: agent.description,
    services: [
      { name: 'MCP', endpoint: `${base}/agents/${agent.label}/mcp`, version: MCP_VERSION },
      { name: 'A2A', endpoint: `${base}/agents/${agent.label}/.well-known/agent-card.json`, version: '0.3.0' },
      { name: 'ENS', endpoint: agent.name, version: 'v1' },
    ],
    x402Support: false,
    active: true,
    registrations,
    supportedTrust: ['reputation'],
  };
}
