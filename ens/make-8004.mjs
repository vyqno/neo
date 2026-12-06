// Builds ens/erc8004.json: registers Neo and its three agents in the official ERC-8004 IdentityRegistry on Sepolia.
// Each agent's registration file is served by the Worker. No keys are used here.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const OWNER = '0xc4b02aE9603D3d9CD5653760dbdF337F6c552c0A';
const IDENTITY_REGISTRY = '0x8004A818BFB912233c491871b3d84c89A494BD9e'; // Sepolia, github.com/erc-8004/erc-8004-contracts
const BASE = 'https://neo-agent.vyqno-xyz.workers.dev';

const AGENTS = [
  { title: 'Neo (neo.vyqno.eth)', uri: `${BASE}/.well-known/agent-registration.json` },
  ...['scout', 'auditor', 'trader'].map((label) => ({
    title: `${label}.neo.vyqno.eth`, uri: `${BASE}/agents/${label}/.well-known/agent-registration.json`,
  })),
];

const steps = AGENTS.map(({ title, uri }, index) => ({
  title: `${index + 1}. Register ${title} as an ERC-8004 agent`,
  to: IDENTITY_REGISTRY,
  data: execFileSync('cast', ['calldata', 'register(string)', uri], { encoding: 'utf8' }).trim(),
}));

writeFileSync('ens/erc8004.json', JSON.stringify({ from: OWNER, steps }, null, 2) + '\n');
console.log(`wrote ens/erc8004.json with ${steps.length} registrations`);
