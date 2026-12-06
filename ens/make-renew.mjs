// Builds ens/renew.json: retire and respawn scout, auditor and trader for another day (the spawner caps a life at 1 day).
// It reads each agent's current job, endpoint and agent address from chain, so nothing is typed in by hand.
// Usage: node ens/make-renew.mjs && node ens/neo-send.mjs ens/renew.json
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const RPC = process.env.SEPOLIA_RPC ?? 'https://ethereum-sepolia-rpc.publicnode.com';
const SPAWNER = '0xc12E696BbAC9a5FC659797F3E305227C9832d87a';
const NEO = '0x8D9ae4AB06bF776d359C348AD7a6d6c7C8e01fec';
const LABELS = ['scout', 'auditor', 'trader'];
const LIFETIME = 86400;

const cast = (...args) => execFileSync('cast', args, { encoding: 'utf8' }).trim();
const unquote = (s) => JSON.parse(s);

const steps = LABELS.flatMap((label) => {
  const node = cast('namehash', `${label}.neo.vyqno.eth`);
  const text = (key) => unquote(cast('call', SPAWNER, 'text(bytes32,string)(string)', node, key, '--rpc-url', RPC));
  const job = text('description');
  const endpoint = text('agent-endpoint[mcp]');
  const agent = cast('call', SPAWNER, 'addr(bytes32)(address)', node, '--rpc-url', RPC);
  if (!job || /^0x0+$/.test(agent)) throw new Error(`${label} is not alive on the spawner; nothing to renew`);
  const data = (sig, ...args) => cast('calldata', sig, ...args);
  return [
    { title: `Retire ${label}.neo.vyqno.eth`, to: SPAWNER, data: data('retire(string)', label) },
    { title: `Respawn ${label}.neo.vyqno.eth for 1 day`, to: SPAWNER, data: data('spawn(string,string,string,address,uint64)', label, job, endpoint, agent, String(LIFETIME)) },
  ];
});
writeFileSync('ens/renew.json', JSON.stringify({ from: NEO, steps }, null, 2) + '\n');
console.log(`${steps.length} steps written to ens/renew.json`);
