// Neo's Hedera testnet commands. Run with: node --env-file=.env cli.mjs <command>
//   whoami                       Neo's account and balance
//   topic                        create the public log (once)
//   pay <0.0.x> <hbar> [--without-pulse]
//   publish                      write the ledger and new public-feed calls to the HCS log
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import {
  AccountId, Client, Hbar, PrivateKey,
  TopicCreateTransaction, TopicMessageSubmitTransaction, TransferTransaction,
} from '@hiero-ledger/sdk';
import { MIRROR, isTokenId as isEntityId } from './check.mjs';
import { payWithGuard, spentTodayUsd } from './pay.mjs';

const STATE = new URL('./state.json', import.meta.url);
const LOG = new URL('./spend-log.jsonl', import.meta.url);

async function mirror(path) {
  const response = await fetch(`${MIRROR}/api/v1/${path}`, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Mirror node answered ${response.status} for ${path}`);
  return response.json();
}

async function readOr(url, fallback, parse) {
  try {
    return parse(await readFile(url, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

async function connect() {
  if (!process.env.NEO_PRIVATE_KEY) throw new Error('NEO_PRIVATE_KEY is missing. Use --env-file=.env');
  const key = PrivateKey.fromStringECDSA(process.env.NEO_PRIVATE_KEY);
  const account = await mirror(`accounts/0x${key.publicKey.toEvmAddress()}`);
  const id = account.account;
  const client = Client.forTestnet().setOperator(AccountId.fromString(id), key);
  return { id, key, client, hbar: account.balance.balance / 1e8 };
}

async function createTopic({ key, client }, state) {
  if (state.topic) return console.log(`Log already exists: ${state.topic}`);
  const response = await new TopicCreateTransaction()
    .setTopicMemo('neo.vyqno.eth ledger')
    .setSubmitKey(key.publicKey) // only Neo can write to it
    .execute(client);
  const topic = (await response.getReceipt(client)).topicId.toString();
  await writeFile(STATE, JSON.stringify({ ...state, topic }, null, 2));
  console.log(`Public log: https://hashscan.io/testnet/topic/${topic}`);
}

function recorder(client, topic) {
  return async (entry) => {
    await appendFile(LOG, `${JSON.stringify(entry)}\n`);
    const response = await new TopicMessageSubmitTransaction()
      .setTopicId(topic)
      .setMessage(JSON.stringify(entry))
      .execute(client);
    await response.getReceipt(client);
  };
}

async function pay(neo, state, [payee, amount, ...flags]) {
  if (!isEntityId(payee)) throw new Error('Payee must look like 0.0.1234');
  if (!state.topic) throw new Error('Create the public log first: cli.mjs topic');
  const now = Math.floor(Date.now() / 1000);
  const rate = (await mirror('network/exchangerate')).current_rate;
  const entries = await readOr(LOG, [], (text) => text.trim().split('\n').filter(Boolean).map(JSON.parse));
  // The pulse is not deployed yet. Without the flag, Guard refuses because there is none.
  const pulseOff = flags.includes('--without-pulse');
  if (pulseOff) console.warn('WARNING: pulse not enforced for this payment.');

  const transfer = async (to, hbar) => {
    const response = await new TransferTransaction()
      .addHbarTransfer(neo.id, new Hbar(-hbar))
      .addHbarTransfer(to, new Hbar(hbar))
      .execute(neo.client);
    await response.getReceipt(neo.client);
    return response.transactionId.toString();
  };
  const result = await payWithGuard({ payee, hbar: Number(amount) }, {
    now, transfer,
    usdPerHbar: rate.cent_equivalent / rate.hbar_equivalent / 100,
    spentTodayUsd: spentTodayUsd(entries, now),
    allowedPayees: (process.env.NEO_ALLOWED_PAYEES ?? '').split(',').filter(Boolean),
    pulseExpiresAt: pulseOff ? now + 60 : 0,
    // The public record says whether the pulse rule applied to this payment.
    record: (entry) => recorder(neo.client, state.topic)({ ...entry, pulseEnforced: !pulseOff }),
  });
  console.log(result);
}

const API = process.env.NEO_API ?? 'https://neo.vyqno.xyz';
const MAX_EVENTS_PER_RUN = 25;

/** the Worker's public feed and books, written to HCS so HashScan shows the same thing the page does */
async function publish({ client }, state) {
  if (!state.topic) throw new Error('Create the public log first: cli.mjs topic');
  const get = async (path) => (await fetch(`${API}${path}`, { signal: AbortSignal.timeout(20_000) })).json();
  const [books, feed] = await Promise.all([get('/ledger'), get('/interactions?limit=200')]);
  const since = state.publishedThrough ?? '';
  const fresh = feed.recent.filter((r) => r.dir !== 'agent' && r.at > since).reverse().slice(0, MAX_EVENTS_PER_RUN);
  const record = recorder(client, state.topic);
  await record({
    time: new Date().toISOString(), kind: 'ledger', earnedTinybars: books.earnedTinybars,
    spentTinybars: books.spentTinybars, paidCallsIn: books.paidCallsIn, selfFunding: books.selfFunding,
  });
  for (const r of fresh) {
    await record({ time: r.at, kind: 'call', dir: r.dir, peer: r.peer, route: r.route, status: r.status, paid: r.paid, tx: r.tx ?? null });
  }
  const through = fresh.length ? fresh[fresh.length - 1].at : since;
  await writeFile(STATE, JSON.stringify({ ...state, publishedThrough: through }, null, 2));
  console.log(`Published 1 ledger line and ${fresh.length} calls to ${state.topic}`);
}

async function main([command, ...args]) {
  if (!['whoami', 'topic', 'pay', 'publish'].includes(command)) throw new Error('Use: whoami | topic | pay <id> <hbar> | publish');
  const neo = await connect();
  const state = await readOr(STATE, {}, JSON.parse);
  try {
    if (command === 'whoami') console.log(`${neo.id}  ${neo.hbar} HBAR  log: ${state.topic ?? 'none'}`);
    if (command === 'topic') await createTopic(neo, state);
    if (command === 'pay') await pay(neo, state, args);
    if (command === 'publish') await publish(neo, state);
  } finally {
    neo.client.close();
  }
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
