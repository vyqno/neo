import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodePaymentRequiredHeader, encodePaymentSignatureHeader } from '@x402/core/http';
import { makeHandler } from '../src/index.js';
import { matches } from '../src/paywall.js';
import { peerOf } from '../src/interactions.js';

const PAY_TO = '0.0.11729841';
const env = (extra = {}) => ({ PAY_TO, PRICE_TINYBARS: '5000000', NETWORK: 'hedera:testnet', ...extra });
const VERDICT = { token: '0.0.5', verdict: 'caution', reasons: ['The issuer can freeze your balance.'] };

function fakeFacilitator({ valid = true, settled = true } = {}) {
  const calls = [];
  return {
    calls,
    getSupported: async () => ({ kinds: [{ scheme: 'exact', network: 'hedera:testnet', extra: { feePayer: '0.0.7162784' } }] }),
    verify: async () => { calls.push('verify'); return valid ? { isValid: true } : { isValid: false, invalidReason: 'bad signature' }; },
    settle: async () => { calls.push('settle'); return settled ? { success: true, transaction: '0.0.1@1.2', network: 'hedera:testnet' } : { success: false, errorReason: 'no funds' }; },
  };
}

function fakeDb() {
  const rows = [];
  return {
    rows,
    prepare() {
      return {
        args: [],
        bind(...args) { this.args = args; return this; },
        async run() { rows.push(Object.fromEntries(['at', 'dir', 'peer', 'route', 'status', 'paid', 'tx', 'note'].map((k, i) => [k, this.args[i]]))); },
        async all() { return { results: [...rows].reverse().slice(0, this.args[0]) }; },
        async first() { return { calls: rows.length, paid: rows.reduce((s, r) => s + r.paid, 0), peers: new Set(rows.map((r) => r.peer)).size }; },
      };
    },
  };
}

const payment = (overrides = {}) => ({
  x402Version: 2,
  accepted: { scheme: 'exact', network: 'hedera:testnet', asset: '0.0.0', payTo: PAY_TO, amount: '5000000', ...overrides },
  payload: { transaction: 'AAAA' },
});
const headerFor = (value) => ({ 'payment-signature': encodePaymentSignatureHeader(value) });
const call = (handler, path, init = {}) => handler(new Request('https://neo.test' + path, init));

test('an unpaid check gets a payment demand and no verdict, and the call is written down', async () => {
  const db = fakeDb();
  const handler = makeHandler(env({ DB: db }), { facilitator: fakeFacilitator(), check: async () => VERDICT });
  const response = await call(handler, '/check?token=0.0.5', { headers: { 'x-agent-ens': 'buyer.example.eth' } });
  assert.equal(response.status, 402);
  const demand = decodePaymentRequiredHeader(response.headers.get('payment-required'));
  assert.equal(demand.accepts[0].payTo, PAY_TO);
  assert.equal(demand.accepts[0].extra.feePayer, '0.0.7162784');
  assert.ok(demand.extensions.bazaar.info.input);
  assert.equal((await response.json()).verdict, undefined);
  assert.deepEqual(db.rows.map((r) => [r.peer, r.route, r.status, r.paid]), [['buyer.example.eth', '/check', 402, 0]]);
});

test('a valid payment gets the verdict, then is settled, then is logged with its transaction', async () => {
  const db = fakeDb();
  const facilitator = fakeFacilitator();
  const handler = makeHandler(env({ DB: db }), { facilitator, check: async () => VERDICT });
  const response = await call(handler, '/check?token=0.0.5', { headers: headerFor(payment()) });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).verdict, 'caution');
  assert.ok(response.headers.get('payment-response'));
  assert.deepEqual(facilitator.calls, ['verify', 'settle']);
  assert.equal(db.rows[0].paid, 1);
  assert.equal(db.rows[0].tx, '0.0.1@1.2');
});

test('nobody is charged when the work fails', async () => {
  const facilitator = fakeFacilitator();
  const handler = makeHandler(env(), { facilitator, check: async () => { throw new Error('mirror down'); } });
  const response = await call(handler, '/check?token=0.0.5', { headers: headerFor(payment()) });
  assert.equal(response.status, 502);
  assert.deepEqual(facilitator.calls, ['verify']);
});

test('a payment of the wrong amount, or to someone else, is turned away without a verdict', async () => {
  const handler = makeHandler(env(), { facilitator: fakeFacilitator(), check: async () => VERDICT });
  for (const wrong of [{ amount: '1' }, { payTo: '0.0.999' }, { network: 'hedera:mainnet' }]) {
    const response = await call(handler, '/check?token=0.0.5', { headers: headerFor(payment(wrong)) });
    assert.equal(response.status, 402);
  }
});

test('an invalid or unsettled payment gets no verdict', async () => {
  for (const options of [{ valid: false }, { settled: false }]) {
    const handler = makeHandler(env(), { facilitator: fakeFacilitator(options), check: async () => VERDICT });
    const response = await call(handler, '/check?token=0.0.5', { headers: headerFor(payment()) });
    assert.equal(response.status, 402);
    assert.equal((await response.json()).verdict, undefined);
  }
});

test('a garbled payment header counts as no payment', async () => {
  const handler = makeHandler(env(), { facilitator: fakeFacilitator(), check: async () => VERDICT });
  const response = await call(handler, '/check?token=0.0.5', { headers: { 'payment-signature': 'not-base64-json' } });
  assert.equal(response.status, 402);
});

test('a bad token id is refused before any payment is asked for', async () => {
  const handler = makeHandler(env(), { facilitator: fakeFacilitator(), check: async () => VERDICT });
  assert.equal((await call(handler, '/check?token=hello')).status, 400);
});

test('the A2A card, the ERC-8004 file and llms.txt say how to find and pay Neo', async () => {
  const registrations = '[{"agentId":7,"agentRegistry":"eip155:11155111:0x8004A818BFB912233c491871b3d84c89A494BD9e"}]';
  const handler = makeHandler(env({ REGISTRATIONS: registrations }), { facilitator: fakeFacilitator() });
  const card = await (await call(handler, '/.well-known/agent-card.json')).json();
  assert.equal(card.ens, 'neo.vyqno.eth');
  assert.equal(card.payment.payTo, PAY_TO);
  assert.equal(card.skills[0].id, 'check_token');
  const registration = await (await call(handler, '/.well-known/agent-registration.json')).json();
  assert.deepEqual(registration.services.map((s) => s.name), ['MCP', 'A2A', 'ENS', 'web']);
  assert.equal(registration.registrations[0].agentId, 7);
  assert.equal(registration.x402Support, true);
  const text = await (await call(handler, '/llms.txt')).text();
  assert.match(text, /x402/);
  assert.match(text, /x-agent-ens/);
});

test('MCP: initialize, list tools, the free tool answers, the paid tool demands payment then answers', async () => {
  const db = fakeDb();
  const handler = makeHandler(env({ DB: db }), { facilitator: fakeFacilitator(), check: async () => VERDICT });
  const rpc = (body, headers = {}) => call(handler, '/mcp', {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
  });

  const init = await (await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })).json();
  assert.equal(init.result.serverInfo.name, 'neo');
  assert.equal((await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
  const list = await (await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).json();
  assert.deepEqual(list.result.tools.map((t) => t.name), ['about', 'check_token']);
  const about = await (await rpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'about', arguments: {} } })).json();
  assert.match(about.result.content[0].text, /neo\.vyqno\.eth/);

  const ask = { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'check_token', arguments: { token: '0.0.5' } } };
  assert.equal((await rpc(ask)).status, 402);
  const done = await rpc(ask, headerFor(payment()));
  assert.equal(done.status, 200);
  assert.match((await done.json()).result.content[0].text, /caution/);
  assert.equal(db.rows.at(-1).paid, 1);
  const bad = await (await rpc({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'check_token', arguments: { token: 'x' } } })).json();
  assert.equal(bad.error.code, -32602);
});

test('A2A: message/send with a token id is a paid call; without one it explains itself', async () => {
  const handler = makeHandler(env(), { facilitator: fakeFacilitator(), check: async () => VERDICT });
  const send = (text, headers = {}) => call(handler, '/a2a', {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ jsonrpc: '2.0', id: 'a', method: 'message/send', params: { message: { role: 'user', parts: [{ kind: 'text', text }] } } }),
  });
  assert.equal((await send('check 0.0.5')).status, 402);
  const paid = await send('check 0.0.5', headerFor(payment()));
  assert.equal(paid.status, 200);
  assert.match((await paid.json()).result.parts[0].text, /caution/);
  assert.equal((await (await send('hello')).json()).error.code, -32602);
});

test('the public feed lists calls and totals', async () => {
  const db = fakeDb();
  const handler = makeHandler(env({ DB: db }), { facilitator: fakeFacilitator(), check: async () => VERDICT });
  await call(handler, '/check?token=0.0.5');
  await call(handler, '/check?token=0.0.5', { headers: headerFor(payment()) });
  const feed = await (await call(handler, '/interactions')).json();
  assert.equal(feed.totals.calls, 2);
  assert.equal(feed.totals.paid, 1);
  assert.equal(feed.recent.length, 2);
});

test('peers are named by what they send, cleaned, and never by address', () => {
  assert.equal(peerOf(new Headers({ 'x-agent-ens': 'Bob<script>.eth' })), 'Bobscript.eth');
  assert.equal(peerOf(new Headers({ 'user-agent': 'curl/8.1' })), 'ua:curl');
  assert.equal(peerOf(new Headers()), 'anonymous');
  assert.equal(peerOf(new Headers({ 'x-agent-name': 'a'.repeat(200) })).length, 80);
});

test('matches() needs every term of the price to be the same', () => {
  const wanted = [{ scheme: 'exact', network: 'n', asset: '0.0.0', payTo: 'x', amount: '5' }];
  assert.ok(matches(wanted, { accepted: { scheme: 'exact', network: 'n', asset: '0.0.0', payTo: 'x', amount: 5 } }));
  assert.equal(matches(wanted, { accepted: { scheme: 'exact', network: 'n', asset: '0.0.0', payTo: 'y', amount: '5' } }), undefined);
  assert.equal(matches(wanted, {}), undefined);
});

test('settings that make no sense stop the Worker from starting', () => {
  assert.throws(() => makeHandler({ PAY_TO: 'not-an-account' }), /PAY_TO/);
  assert.throws(() => makeHandler({ PAY_TO, PRICE_TINYBARS: '-1' }), /PRICE_TINYBARS/);
});

test('CORS preflight is answered so browser agents can call Neo', async () => {
  const handler = makeHandler(env(), { facilitator: fakeFacilitator() });
  const response = await call(handler, '/check', { method: 'OPTIONS' });
  assert.equal(response.status, 204);
  assert.match(response.headers.get('access-control-expose-headers'), /PAYMENT-REQUIRED/);
});

test('the ledger counts only paid inbound calls as income, and says so plainly', async () => {
  const db = fakeDb();
  db.prepare = () => ({
    args: [], bind(...a) { this.args = a; return this; }, async run() {},
    async first() { return { paidIn: 3, paidOut: 0 }; },
  });
  const mirror = async () => Response.json({ transactions: [] });
  const handler = makeHandler(env({ DB: db }), { facilitator: fakeFacilitator(), fetcher: mirror });
  const books = await (await call(handler, '/ledger')).json();
  assert.equal(books.earnedTinybars, 15_000_000);
  assert.equal(books.spentTinybars, 0);
  assert.equal(books.selfFunding, true);
  const empty = makeHandler(env(), { facilitator: fakeFacilitator(), fetcher: mirror });
  assert.equal((await (await call(empty, '/ledger')).json()).selfFunding, false);
});

test('the ledger reads spending from Hedera and ignores network fees', async () => {
  const account = '0.0.1234567';
  const mirror = async () => Response.json({ transactions: [{
    transaction_id: '0.0.1234567-1-1',
    transfers: [{ account, amount: -100_050_000 }, { account: '0.0.7654321', amount: 100_000_000 }, { account: '0.0.3', amount: 30_000 }, { account: '0.0.98', amount: 20_000 }],
  }] });
  const handler = makeHandler(env({ PAY_TO: account }), { facilitator: fakeFacilitator(), fetcher: mirror });
  const books = await (await call(handler, '/ledger')).json();
  assert.equal(books.spentTinybars, 100_000_000);
  assert.equal(books.spentPayments[0].to, '0.0.7654321');
  assert.equal(books.selfFunding, false);
});

test('the price comes from config when no ENS resolver is set', async () => {
  const { readPrice } = await import('../src/price.js');
  assert.deepEqual(await readPrice({ PRICE_TINYBARS: '7000000' }), { tinybars: '7000000', source: 'config' });
});
