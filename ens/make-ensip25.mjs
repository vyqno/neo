// Builds ens/ensip25.json: the ENSIP-25 record that ties neo.vyqno.eth to its ERC-8004 agent id.
// Key: agent-registration[<ERC-7930 address of the registry>][<agentId>], value "1". No keys are used here.
// Usage: node ens/make-ensip25.mjs <agentId>
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const AGENT_ID = process.argv[2];
if (!/^\d+$/.test(AGENT_ID ?? '')) throw new Error('Pass the numeric ERC-8004 agent id');
const OWNER = '0xc4b02aE9603D3d9CD5653760dbdF337F6c552c0A';
const NAME_RESOLVER = '0xE393A00274CD3CE6be6F2D6af69F872D8F990ca3';
const DNS_NAME = '0x036e656f057679716e6f0365746800'; // neo.vyqno.eth
const REGISTRY = '8004A818BFB912233c491871b3d84c89A494BD9e'; // Sepolia IdentityRegistry
const SEPOLIA_CHAIN_ID = 11155111;

// ERC-7930: version 0x0001, chain type 0x0000 (eip155), chain reference (length-prefixed), address (length-prefixed)
const chainRef = SEPOLIA_CHAIN_ID.toString(16).padStart(6, '0');
const registry7930 = `0x00010000${(chainRef.length / 2).toString(16).padStart(2, '0')}${chainRef}14${REGISTRY.toLowerCase()}`;
const key = `agent-registration[${registry7930}][${AGENT_ID}]`;

const data = execFileSync('cast', ['calldata', 'setText(bytes,string,string)', DNS_NAME, key, '1'], { encoding: 'utf8' }).trim();
writeFileSync('ens/ensip25.json', JSON.stringify({ from: OWNER, key, steps: [{ title: `Link neo.vyqno.eth to ERC-8004 agent ${AGENT_ID} (ENSIP-25)`, to: NAME_RESOLVER, data }] }, null, 2) + '\n');
console.log('key:', key);
