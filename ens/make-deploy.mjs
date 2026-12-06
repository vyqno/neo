// Builds ens/deploy.json: every transaction Hitesh signs to put Neo's agent factory on Sepolia.
// Addresses of the new contracts are not known yet, so later steps use {{spawner}} and {{renewer}};
// the signing page fills them in from each deploy receipt. No keys are used here.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const OWNER = '0xc4b02aE9603D3d9CD5653760dbdF337F6c552c0A';
const REGISTRY = '0xAf6e4c526e8eDB8Aa522548D9c7b69EDBb187e8A';
const PARENT_NODE = '0x75409418e5368d68090d224287775fdd742ea193a8671b1d6d182c082cfe9954';
const WORKER_URL = 'https://neo-agent.vyqno-xyz.workers.dev';
const SPAWNER_ROLES = (1n << 0n) | (1n << 12n); // registrar, unregister
const RENEWER_ROLE = 1n << 16n; // renew
const PULSE_STEP_SECONDS = 6 * 3600;
const MIN_INTERACTIONS = 3;
const LIFETIME_SECONDS = 24 * 3600;

const AGENTS = [
  { label: 'scout', job: 'Finds new Hedera tokens and reports them to Neo.' },
  { label: 'auditor', job: 'Runs Neo token checks for other agents and signs the verdict.' },
  { label: 'trader', job: 'Decides whether a checked token is worth a small swap, inside Guard limits.' },
];

const SPAWNER_STAND_IN = '0x' + '11'.repeat(20);
const RENEWER_STAND_IN = '0x' + '22'.repeat(20);
const fill = (data) => data.replace('11'.repeat(20), '{{spawner}}').replace('22'.repeat(20), '{{renewer}}');
const cast = (...args) => execFileSync('cast', args, { encoding: 'utf8' }).trim();
const bytecode = (name) => JSON.parse(readFileSync(`contracts/out/${name}.sol/${name}.json`, 'utf8')).bytecode.object;
const deployData = (name, sig, ...args) => bytecode(name) + cast('abi-encode', sig, ...args).slice(2);

const steps = [
  {
    title: '1. Deploy NeoSpawner (Neo creates agents)', deploy: 'spawner',
    data: deployData('NeoSpawner', 'constructor(address,bytes32,address)', REGISTRY, PARENT_NODE, OWNER),
  },
  {
    title: '2. Deploy PulseRenewer (Neo stays alive only while it is used)', deploy: 'renewer',
    data: deployData('PulseRenewer', 'constructor(address,address,uint64,uint32)', REGISTRY, OWNER, String(PULSE_STEP_SECONDS), String(MIN_INTERACTIONS)),
  },
  {
    title: '3. Let NeoSpawner register and retire agent names', to: REGISTRY,
    data: fill(cast('calldata', 'grantRootRoles(uint256,address)', String(SPAWNER_ROLES), SPAWNER_STAND_IN)),
  },
  {
    title: '4. Let PulseRenewer extend the pulse name', to: REGISTRY,
    data: fill(cast('calldata', 'grantRootRoles(uint256,address)', String(RENEWER_ROLE), RENEWER_STAND_IN)),
  },
  ...AGENTS.map(({ label, job }, index) => ({
    title: `${5 + index}. Neo creates ${label}.neo.vyqno.eth`, to: '{{spawner}}',
    data: cast('calldata', 'spawn(string,string,string,address,uint64)', label, job, `${WORKER_URL}/agents/${label}/mcp`, OWNER, String(LIFETIME_SECONDS)),
  })),
];

writeFileSync('ens/deploy.json', JSON.stringify({ from: OWNER, steps }, null, 2) + '\n');
console.log(`wrote ens/deploy.json with ${steps.length} steps`);
