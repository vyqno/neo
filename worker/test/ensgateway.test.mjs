import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  decodeAbiParameters, encodeAbiParameters, encodeFunctionData, parseAbi, recoverAddress, stringToBytes, toHex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { answerFor, gateway, labelsOf, signedHash, tokenOfName } from '../src/ensgateway.js';
import { makeHandler } from '../src/index.js';

const KEY = '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d'; // public anvil test key, no funds
const SIGNER = privateKeyToAccount(KEY).address;
const RESOLVER = '0x5FbDB2315678afecb367f032d93F642f64180aa3';
const BASE = 'https://neo.test';
const RESOLVE = parseAbi(['function resolve(bytes name, bytes data) view returns (bytes)']);
const TEXT = parseAbi(['function text(bytes32 node, string key) view returns (string)']);

const dns = (name) => {
  const bytes = [];
  for (const label of name.split('.')) { bytes.push(label.length, ...stringToBytes(label)); }
  bytes.push(0);
  return toHex(new Uint8Array(bytes));
};
const ask = (name, key = 'description') => encodeFunctionData({
  abi: RESOLVE, functionName: 'resolve',
  args: [dns(name), encodeFunctionData({ abi: TEXT, functionName: 'text', args: [`0x${'11'.repeat(32)}`, key] })],
});
const check = async (token) => ({ token, verdict: 'caution', reasons: ['The issuer can freeze your balance.'] });
const options = { resolver: RESOLVER, key: KEY, check, base: BASE, now: () => 1_800_000_000_000 };

test('names: the token comes from the first label, only under check.neo.vyqno.eth', () => {
  assert.equal(tokenOfName(labelsOf(dns('0-0-5.check.neo.vyqno.eth'))), '0.0.5');
  assert.equal(tokenOfName(labelsOf(dns('0-0-5.CHECK.neo.vyqno.eth'))), '0.0.5');
  for (const bad of ['0-0-5.neo.vyqno.eth', '0-0-5.check.neo.vyqno.com', 'x.check.neo.vyqno.eth', '0-0.check.neo.vyqno.eth', 'a.0-0-5.check.neo.vyqno.eth', 'check.neo.vyqno.eth']) {
    assert.equal(tokenOfName(labelsOf(dns(bad))), undefined, bad);
  }
  assert.equal(labelsOf('0x05616263'), undefined); // truncated name
});

test('a text question gets the free headline and the paid link', () => {
  const inner = encodeFunctionData({ abi: TEXT, functionName: 'text', args: [`0x${'00'.repeat(32)}`, 'url'] });
  const [value] = decodeAbiParameters([{ type: 'string' }], answerFor(inner, '0.0.5', { verdict: 'refuse', reasons: [] }, BASE));
  assert.equal(value, 'https://neo.test/check?token=0.0.5');
  const head = encodeFunctionData({ abi: TEXT, functionName: 'text', args: [`0x${'00'.repeat(32)}`, 'description'] });
  const [line] = decodeAbiParameters([{ type: 'string' }], answerFor(head, '0.0.5', { verdict: 'refuse', reasons: [] }, BASE));
  assert.match(line, /DO NOT HOLD/);
  const unknown = encodeFunctionData({ abi: TEXT, functionName: 'text', args: [`0x${'00'.repeat(32)}`, 'nothing'] });
  assert.equal(decodeAbiParameters([{ type: 'string' }], answerFor(unknown, '0.0.5', { verdict: 'caution' }, BASE))[0], '');
});

test('the gateway signs exactly what the resolver contract will rebuild and check', async () => {
  const data = ask('0-0-5.check.neo.vyqno.eth');
  const { status, body } = await gateway({ sender: RESOLVER, data }, options);
  assert.equal(status, 200);
  const [result, expires, signature] = decodeAbiParameters([{ type: 'bytes' }, { type: 'uint64' }, { type: 'bytes' }], body.data);
  assert.equal(expires, 1_800_000_300n);
  assert.match(decodeAbiParameters([{ type: 'string' }], result)[0], /CAUTION/);
  const hash = signedHash(RESOLVER, expires, data, result);
  assert.equal(await recoverAddress({ hash, signature }), SIGNER);
  assert.notEqual(await recoverAddress({ hash: signedHash(RESOLVER, expires, data, '0x00'), signature }), SIGNER);
});

test('the gateway refuses other resolvers, other names, junk and a missing key', async () => {
  const data = ask('0-0-5.check.neo.vyqno.eth');
  assert.equal((await gateway({ sender: '0x0000000000000000000000000000000000000001', data }, options)).status, 400);
  assert.equal((await gateway({ sender: RESOLVER, data: '0x1234' }, options)).status, 400);
  assert.equal((await gateway({ sender: RESOLVER, data: 'nothex' }, options)).status, 400);
  assert.equal((await gateway({ sender: RESOLVER, data: ask('vitalik.eth') }, options)).status, 404);
  assert.equal((await gateway({ sender: RESOLVER, data }, { ...options, key: undefined })).status, 503);
  assert.equal((await gateway({ sender: 'nope', data }, options)).status, 400);
});

test('the Worker serves the gateway at /ens/{sender}/{data}.json and logs the call', async () => {
  const rows = [];
  const db = { prepare() { return { bind(...a) { this.a = a; return this; }, async run() { rows.push({ route: this.a[3], status: this.a[4] }); } }; } };
  const handler = makeHandler({ PAY_TO: '0.0.11729841', RESOLVER_ADDRESS: RESOLVER, GATEWAY_KEY: KEY, DB: db }, { check, facilitator: {} });
  const response = await handler(new Request(`${BASE}/ens/${RESOLVER}/${ask('0-0-5.check.neo.vyqno.eth')}.json`));
  assert.equal(response.status, 200);
  assert.ok((await response.json()).data.startsWith('0x'));
  assert.deepEqual(rows, [{ route: '/ens', status: 200 }]);
});
