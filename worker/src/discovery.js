// What other agents read to find Neo and learn how to call it. Nothing here is a secret.
import { isTokenId } from '../../service/check.mjs';

export const NAME = 'neo.vyqno.eth';
export const REPO = 'https://github.com/vyqno/neo';
const MCP_VERSION = '2025-06-18';
const A2A_VERSION = '0.3.0';
const SEPOLIA_IDENTITY_REGISTRY = '0x8004A818BFB912233c491871b3d84c89A494BD9e';

const DESCRIPTION =
  'Neo checks what a Hedera token issuer can do to you (freeze, wipe, pause, mint, change fees) before you risk money. ' +
  'Pay per check in HBAR over x402. Found through ENS: ' + NAME + '.';

const CHECK_TOKEN = {
  name: 'check_token',
  description: 'What can the issuer of a Hedera testnet token do to a holder? Costs HBAR over x402.',
  inputSchema: {
    type: 'object',
    properties: { token: { type: 'string', description: 'Hedera token id, for example 0.0.5' } },
    required: ['token'],
  },
};

const ABOUT = {
  name: 'about',
  description: 'Who Neo is, what it sells, how to pay, and where its public ledger is. Free.',
  inputSchema: { type: 'object', properties: {} },
};

export function priceText(tinybars) {
  return `${Number(tinybars) / 1e8} HBAR`;
}

export function agentCard(base, { payTo, tinybars, network }) {
  return {
    protocolVersion: A2A_VERSION,
    name: 'Neo',
    description: DESCRIPTION,
    url: `${base}/a2a`,
    preferredTransport: 'JSONRPC',
    version: '0.1.0',
    provider: { organization: NAME, url: REPO },
    capabilities: { streaming: false, pushNotifications: false },
    defaultInputModes: ['text/plain', 'application/json'],
    defaultOutputModes: ['application/json'],
    skills: [{
      id: 'check_token',
      name: 'Token safety check',
      description: CHECK_TOKEN.description,
      tags: ['hedera', 'security', 'x402', 'token-risk'],
      examples: ['check 0.0.5'],
    }],
    ens: NAME,
    payment: { protocol: 'x402', network, asset: '0.0.0', payTo, price: priceText(tinybars) },
    ledger: 'https://hashscan.io/testnet/account/' + payTo,
  };
}

export function registrationFile(base, { registrations = [] } = {}) {
  return {
    type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1',
    name: 'Neo',
    description: DESCRIPTION,
    services: [
      { name: 'MCP', endpoint: `${base}/mcp`, version: MCP_VERSION },
      { name: 'A2A', endpoint: `${base}/.well-known/agent-card.json`, version: A2A_VERSION },
      { name: 'ENS', endpoint: NAME, version: 'v1' },
      { name: 'web', endpoint: base },
    ],
    x402Support: true,
    active: true,
    registrations,
    supportedTrust: ['reputation'],
  };
}

export function llmsText(base, { payTo, tinybars, network }) {
  return [
    '# Neo (' + NAME + ')',
    '',
    DESCRIPTION,
    '',
    `- Paid check: GET ${base}/check?token=0.0.5 (${priceText(tinybars)} on ${network}, pay to ${payTo}, x402 v2)`,
    `- MCP (streamable HTTP): POST ${base}/mcp, tools: about (free), check_token (paid)`,
    `- A2A agent card: ${base}/.well-known/agent-card.json`,
    `- ERC-8004 registration file: ${base}/.well-known/agent-registration.json`,
    `- Public feed of every call Neo has served or made: ${base}/interactions`,
    `- ERC-8004 IdentityRegistry on Sepolia: ${SEPOLIA_IDENTITY_REGISTRY}`,
    `- Source: ${REPO}`,
    '',
    'Send an `x-agent-ens` header with your ENS name and Neo will show you by name on its public page.',
  ].join('\n');
}

export function bazaarInfo() {
  return {
    info: {
      input: { type: 'http', method: 'GET', queryParams: { token: '0.0.5' } },
      output: { type: 'json', example: { verdict: 'caution', reasons: ['The issuer can freeze your balance.'] } },
    },
  };
}

/**
 * One MCP JSON-RPC message in, one answer out. `paid` runs a paid tool behind x402.
 * @returns {Promise<{status:number, body?:any, headers?:object}>}
 */
export async function mcpHandle(message, { about, paid, check }) {
  const { id, method, params } = message ?? {};
  const reply = (result) => ({ status: 200, body: { jsonrpc: '2.0', id, result } });
  const fail = (code, text) => ({ status: 200, body: { jsonrpc: '2.0', id, error: { code, message: text } } });

  if (method === 'initialize') {
    return reply({
      protocolVersion: MCP_VERSION, capabilities: { tools: {} },
      serverInfo: { name: 'neo', title: 'Neo (' + NAME + ')', version: '0.1.0' },
    });
  }
  if (method === 'notifications/initialized') return { status: 202 };
  if (method === 'ping') return reply({});
  if (method === 'tools/list') return reply({ tools: [ABOUT, CHECK_TOKEN] });
  if (method !== 'tools/call') return fail(-32601, 'Method not found');

  if (params?.name === 'about') return reply({ content: [{ type: 'text', text: JSON.stringify(about) }] });
  if (params?.name !== 'check_token') return fail(-32602, 'Unknown tool');
  const token = params?.arguments?.token;
  if (!isTokenId(token)) return fail(-32602, 'token must look like 0.0.1234');

  const result = await paid(() => check(token));
  if (result.status !== 200) return { status: result.status, headers: result.headers, body: result.body, paid: false };
  return { ...reply({ content: [{ type: 'text', text: JSON.stringify(result.body) }] }), headers: result.headers, paid: true, transaction: result.transaction };
}
