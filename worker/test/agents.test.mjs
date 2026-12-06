import assert from 'node:assert/strict';
import { test } from 'node:test';
import { privateKeyToAccount } from 'viem/accounts';
import { makeHandler } from '../src/index.js';
import { audit, checkNameOf, decide, newTokens, readAgent } from '../src/agents.js';

const KEY = '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d'; // public anvil test key
const RECORDS = {
  scout: { description: 'Finds new Hedera tokens.', 'agent-endpoint[mcp]': 'https://x/agents/scout/mcp', status: '', parent: 'neo.vyqno.eth' },
  auditor: { description: 'Audits tokens.', 'agent-endpoint[mcp]': '', status: 'ready', parent: 'neo.vyqno.eth' },
  trader: { description: 'Decides.', 'agent-endpoint[mcp]': '', status: '', parent: 'neo.vyqno.eth' },
};
const read = async (label, key) => RECORDS[label]?.[key] ?? '';
const verdicts = { '0.0.1': 'refuse', '0.0.2': 'caution', '0.0.3': 'no-issuer-controls-found' };
const check = async (token) => ({ token, verdict: verdicts[token] ?? 'caution', reasons: [`reason for ${token}`] });
const mirror = async () => new Response(JSON.stringify({ tokens: [{ token_id: '0.0.3', symbol: 'AAA' }, { token_id: '0.0.2', symbol: 'BBB' }] }));
const env = (extra = {}) => ({ PAY_TO: '0.0.11729841', GATEWAY_KEY: KEY, ...extra });
const handler = (extra) => makeHandler(env(extra), { check, read, fetcher: mirror, facilitator: {} });
const call = (h, path, init = {}) => h(new Request('https://neo.test' + path, init));
const rpc = (h, path, body) => call(h, path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('an agent is what ENS says it is, and a name that is not alive is not an agent', async () => {
  const scout = await readAgent('scout', read);
  assert.equal(scout.name, 'scout.neo.vyqno.eth');
  assert.equal(scout.description, 'Finds new Hedera tokens.');
  assert.equal(scout.status, null);
  assert.equal(await readAgent('ghost', read), undefined);
  assert.equal(await readAgent('scout', async () => ''), undefined);
});

test('the list shows only agents that are alive', async () => {
  const h = makeHandler(env(), { read: async (label, key) => (label === 'trader' ? '' : read(label, key)), check, facilitator: {} });
  const body = await (await call(h, '/agents')).json();
  assert.deepEqual(body.agents.map((a) => a.label), ['scout', 'auditor']);
});

test('scout lists new tokens with the ENS name that answers for each', async () => {
  const tokens = await newTokens(2, { fetcher: mirror });
  assert.deepEqual(tokens[0], { token: '0.0.3', symbol: 'AAA', ens: '0-0-3.check.neo.vyqno.eth' });
  assert.equal(checkNameOf('0.0.42'), '0-0-42.check.neo.vyqno.eth');
  await assert.rejects(newTokens(2, { fetcher: async () => new Response('', { status: 500 }) }), /Mirror node answered 500/);
});

test('auditor signs its verdict and says who signed', async () => {
  const result = await audit('0.0.2', { check, key: KEY });
  assert.equal(result.verdict, 'caution');
  assert.match(result.signature, /^0x[0-9a-f]{130}$/);
  assert.equal(result.signedBy, privateKeyToAccount(KEY).address);
  const unsigned = await audit('0.0.2', { check, key: undefined });
  assert.equal(unsigned.signature, null);
});

test('trader allows only a token with no issuer controls, capped by Guard, and never executes', async () => {
  assert.deepEqual(await decide('0.0.3', { check }), { token: '0.0.3', decision: 'eligible', maxUsd: 2, why: 'No issuer controls found. Position capped by Guard.', executes: false });
  for (const token of ['0.0.1', '0.0.2']) {
    const out = await decide(token, { check });
    assert.equal(out.decision, 'skip');
    assert.equal(out.maxUsd, 0);
    assert.equal(out.executes, false);
  }
});

test('MCP: each agent lists its own tool and runs it', async () => {
  const h = handler();
  const list = await (await rpc(h, '/agents/auditor/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' })).json();
  assert.deepEqual(list.result.tools.map((t) => t.name), ['about', 'audit']);
  const run = await (await rpc(h, '/agents/trader/mcp', { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'decide', arguments: { token: '0.0.3' } } })).json();
  assert.equal(JSON.parse(run.result.content[0].text).decision, 'eligible');
  const wrong = await (await rpc(h, '/agents/trader/mcp', { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'audit', arguments: { token: '0.0.3' } } })).json();
  assert.equal(wrong.error.code, -32602);
  const bad = await (await rpc(h, '/agents/auditor/mcp', { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'audit', arguments: { token: 'x' } } })).json();
  assert.match(bad.error.message, /token must look like/);
});

test('A2A: an agent card per agent, and message/send runs its tool', async () => {
  const h = handler();
  const card = await (await call(h, '/agents/scout/.well-known/agent-card.json')).json();
  assert.equal(card.ens, 'scout.neo.vyqno.eth');
  assert.equal(card.skills[0].id, 'new_tokens');
  const send = (path, text) => rpc(h, path, { jsonrpc: '2.0', id: 1, method: 'message/send', params: { message: { role: 'user', parts: [{ kind: 'text', text }] } } });
  const answered = await (await send('/agents/trader/a2a', 'should I hold 0.0.1?')).json();
  assert.equal(JSON.parse(answered.result.parts[0].text).decision, 'skip');
  assert.equal((await (await send('/agents/auditor/a2a', 'hello')).json()).error.code, -32602);
});

test('an agent that is not alive answers 404, and a GET to a POST route says so', async () => {
  const h = makeHandler(env(), { read: async () => '', check, facilitator: {} });
  assert.equal((await call(h, '/agents/scout/mcp', { method: 'POST', body: '{}' })).status, 404);
  assert.equal((await call(handler(), '/agents/scout/mcp')).status, 405);
  assert.equal((await call(handler(), '/agents/nobody/mcp', { method: 'POST', body: '{}' })).status, 404);
});

test('the pipeline runs scout, auditor and trader and records every hop as agent traffic', async () => {
  const rows = [];
  const db = { prepare() { return { bind(...a) { this.a = a; return this; }, async run() { rows.push({ dir: this.a[1], peer: this.a[2], route: this.a[3] }); } }; } };
  const h = handler({ DB: db });
  const body = await (await rpc(h, '/agents/pipeline', {})).json();
  assert.deepEqual(body.steps.map((s) => [s.token, s.verdict, s.decision]), [['0.0.3', 'no-issuer-controls-found', 'eligible'], ['0.0.2', 'caution', 'skip']]);
  assert.ok(rows.length >= 5 && rows.every((r) => r.dir === 'agent'));
  assert.match(body.note, /Not revenue/);
  const dead = makeHandler(env(), { read: async () => '', check, fetcher: mirror, facilitator: {} });
  assert.equal((await rpc(dead, '/agents/pipeline', {})).status, 502);
});

test('each agent serves an ERC-8004 registration file, with its registrations once known', async () => {
  const registrations = JSON.stringify({ scout: [{ agentId: 9, agentRegistry: 'eip155:11155111:0x8004A818BFB912233c491871b3d84c89A494BD9e' }] });
  const h = handler({ AGENT_REGISTRATIONS: registrations });
  const file = await (await call(h, '/agents/scout/.well-known/agent-registration.json')).json();
  assert.equal(file.name, 'scout.neo.vyqno.eth');
  assert.deepEqual(file.services.map((s) => s.name), ['MCP', 'A2A', 'ENS']);
  assert.equal(file.registrations[0].agentId, 9);
  const bare = await (await call(handler(), '/agents/auditor/.well-known/agent-registration.json')).json();
  assert.deepEqual(bare.registrations, []);
  assert.equal((await call(makeHandler(env(), { read: async () => '', check, facilitator: {} }), '/agents/scout/.well-known/agent-registration.json')).status, 404);
});
