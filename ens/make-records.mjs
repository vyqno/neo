// Builds ens/records.json: one multicall that sets Neo's agent records on neo.vyqno.eth. No keys are used here.
// Keys follow ENSIP-26 (agent-context, agent-endpoint[...]); the neo.* keys are Neo's own, not a standard.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const OWNER = '0xc4b02aE9603D3d9CD5653760dbdF337F6c552c0A';
const NAME_RESOLVER = '0xE393A00274CD3CE6be6F2D6af69F872D8F990ca3'; // resolver of neo.vyqno.eth
const DNS_NAME = '0x036e656f057679716e6f0365746800'; // 3neo5vyqno3eth0
const BASE = 'https://neo-agent.vyqno-xyz.workers.dev';
const SPAWNER = process.argv[2];
if (!/^0x[0-9a-fA-F]{40}$/.test(SPAWNER ?? '')) throw new Error('Pass the NeoSpawner address as the first argument');

const RECORDS = {
  description: 'Neo: an agent that checks Hedera token risk, answers through ENS, and creates ENS-named agents.',
  'agent-context':
    'Neo (neo.vyqno.eth). Sells Hedera token-issuer risk checks over x402 (0.05 HBAR on hedera:testnet). '
    + 'Free headline for any token at <0-0-id>.check.neo.vyqno.eth. Creates agents under neo.vyqno.eth. '
    + 'Every call it serves or makes is public at the feed link.',
  url: BASE,
  'agent-endpoint[mcp]': `${BASE}/mcp`,
  'agent-endpoint[a2a]': `${BASE}/.well-known/agent-card.json`,
  'neo.check': '0-0-<token number>.check.neo.vyqno.eth',
  'neo.feed': `${BASE}/interactions`,
  'neo.ledger': `${BASE}/ledger`,
  'neo.spawner': SPAWNER,
  'neo.x402': 'hedera:testnet payTo 0.0.11729841 amount 5000000 tinybars asset 0.0.0',
};

const cast = (...args) => execFileSync('cast', args, { encoding: 'utf8' }).trim();
const calls = Object.entries(RECORDS).map(([key, value]) => cast('calldata', 'setText(bytes,string,string)', DNS_NAME, key, value));
const data = cast('calldata', 'multicall(bytes[])', `[${calls.join(',')}]`);

const steps = [{ title: `1. Set ${calls.length} agent records on neo.vyqno.eth`, to: NAME_RESOLVER, data }];
writeFileSync('ens/records.json', JSON.stringify({ from: OWNER, steps, records: RECORDS }, null, 2) + '\n');
console.log(`wrote ens/records.json: ${calls.length} records in one transaction`);
