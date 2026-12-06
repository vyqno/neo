// Builds ens/resolver.json: the two transactions that make <token>.check.neo.vyqno.eth resolve to a verdict.
// Usage: node ens/make-resolver.mjs <gateway signer address>. No keys are used here.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const SIGNER = process.argv[2];
if (!/^0x[0-9a-fA-F]{40}$/.test(SIGNER ?? '')) throw new Error('Pass the gateway signer address as the first argument');

const OWNER = '0xc4b02aE9603D3d9CD5653760dbdF337F6c552c0A';
const REGISTRY = '0xAf6e4c526e8eDB8Aa522548D9c7b69EDBb187e8A';
const GATEWAY_URL = 'https://neo-agent.vyqno-xyz.workers.dev/ens/{sender}/{data}.json';
const ONE_YEAR_SECONDS = 365 * 24 * 3600;
const NO_ROLES = '0';
const ZERO = '0x0000000000000000000000000000000000000000';
const STAND_IN = '0x' + '11'.repeat(20);

const cast = (...args) => execFileSync('cast', args, { encoding: 'utf8' }).trim();
const artifact = JSON.parse(readFileSync('contracts/out/NeoVerdictResolver.sol/NeoVerdictResolver.json', 'utf8'));
const expiry = String(Math.floor(Date.now() / 1000) + ONE_YEAR_SECONDS);

const steps = [
  {
    title: '1. Deploy NeoVerdictResolver (answers token questions for check.neo.vyqno.eth)', deploy: 'resolver',
    data: artifact.bytecode.object + cast('abi-encode', 'constructor(address,address,string)', OWNER, SIGNER, GATEWAY_URL).slice(2),
  },
  {
    title: '2. Create check.neo.vyqno.eth and point it at the resolver', to: REGISTRY,
    data: cast('calldata', 'register(string,address,address,address,uint256,uint64)', 'check', OWNER, ZERO, STAND_IN, NO_ROLES, expiry)
      .replace('11'.repeat(20), '{{resolver}}'),
  },
];

writeFileSync('ens/resolver.json', JSON.stringify({ from: OWNER, steps }, null, 2) + '\n');
console.log('wrote ens/resolver.json with', steps.length, 'steps');
