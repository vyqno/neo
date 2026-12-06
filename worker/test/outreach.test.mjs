import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickTargets, probe, runOutreach } from '../src/outreach.js';

const item = (resource, description = '', network = 'eip155:8453') => ({ resource, description, accepts: [{ network, amount: '20000', asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' }] });

test('targets: https only, relevant only, Hedera first, no repeats, capped', () => {
  const items = [
    item('http://plain.example/x', 'token verdict'),
    item('https://weather.example/w', 'weather forecast'),
    item('https://base.example/verdict', 'Token Verdict for any Base token'),
    item('https://hedera.example/pay', 'anything', 'hedera:testnet'),
    item('https://seen.example/s', 'token scan'),
  ];
  const picked = pickTargets(items, new Set(['https://seen.example/s']), 5).map((i) => i.resource);
  assert.deepEqual(picked, ['https://hedera.example/pay', 'https://base.example/verdict']);
  assert.equal(pickTargets(items, new Set(), 1).length, 1);
});

test('probe reads a price from a 402, and never throws', async () => {
  const asks = async () => new Response(JSON.stringify({ accepts: [{ amount: '5', asset: '0.0.0', network: 'hedera:testnet' }] }), { status: 402 });
  assert.match((await probe('https://a.example', { fetcher: asks })).note, /asks 5 of 0\.0\.0 on hedera:testnet/);
  const free = async () => new Response('hi', { status: 200 });
  assert.equal((await probe('https://a.example', { fetcher: free })).status, 200);
  const down = async () => { throw new Error('boom'); };
  assert.equal((await probe('https://a.example', { fetcher: down })).status, 0);
});

test('probe introduces Neo by ENS name and never follows redirects', async () => {
  let seen;
  await probe('https://a.example', { fetcher: async (_url, init) => { seen = init; return new Response('', { status: 302 }); } });
  assert.equal(seen.headers['x-agent-ens'], 'neo.vyqno.eth');
  assert.equal(seen.redirect, 'manual');
  assert.equal(seen.method, 'GET');
});

test('a round probes new targets, writes them as outgoing calls, and skips them next time', async () => {
  const rows = [];
  const db = { prepare(sql) { return { bind(...a) { this.a = a; return this; },
    async run() { rows.push({ dir: this.a[1], peer: this.a[2], status: this.a[4], note: this.a[7] }); },
    async all() { return { results: rows.filter((r) => r.dir === 'out').map((r) => ({ note: r.note })) }; } }; } };
  const fetcher = async (url) => url.includes('discovery')
    ? new Response(JSON.stringify({ items: [item('https://base.example/verdict', 'Token Verdict')] }))
    : new Response('{}', { status: 402 });
  const first = await runOutreach({ DB: db }, { fetcher });
  assert.equal(first.length, 1);
  assert.equal(rows[0].dir, 'out');
  assert.equal(rows[0].peer, 'base.example');
  assert.equal((await runOutreach({ DB: db }, { fetcher })).length, 0);
});

test('a failing directory is reported, not hidden', async () => {
  await assert.rejects(runOutreach({}, { fetcher: async () => new Response('', { status: 500 }) }), /Bazaar answered 500/);
});

test('probe also reads a price that is only in the PAYMENT-REQUIRED header', async () => {
  const { encodePaymentRequiredHeader } = await import('@x402/core/http');
  const header = encodePaymentRequiredHeader({ x402Version: 2, error: 'x', resource: { url: 'u' }, accepts: [{ scheme: 'exact', network: 'hedera:testnet', amount: '7', asset: '0.0.0', payTo: '0.0.1', maxTimeoutSeconds: 1, extra: {} }] });
  const fetcher = async () => new Response('', { status: 402, headers: { 'payment-required': header } });
  assert.match((await probe('https://a.example', { fetcher })).note, /asks 7 of 0\.0\.0 on hedera:testnet/);
});
