// Builds ens/neo-key.json: the last batch the owner signs. After it, Neo signs its own transactions.
//   1. test ETH for gas to Neo's own address
//   2. ENSv2 role: Neo may set text records on neo.vyqno.eth (bit 4 of the resolver, nothing else)
//   3. NeoSpawner: Neo becomes the operator, so it can spawn and retire agents
// The owner keeps every right. No keys are used here.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const NEO = process.argv[2] ?? '0x8D9ae4AB06bF776d359C348AD7a6d6c7C8e01fec';
if (!/^0x[0-9a-fA-F]{40}$/.test(NEO)) throw new Error('Pass Neo\'s address');
const OWNER = '0xc4b02aE9603D3d9CD5653760dbdF337F6c552c0A';
const NAME_RESOLVER = '0xE393A00274CD3CE6be6F2D6af69F872D8F990ca3';
const SPAWNER = '0xc12E696BbAC9a5FC659797F3E305227C9832d87a';
const ROLE_SET_TEXT = String(1n << 4n);
const ONE_ETH_HEX = '0xde0b6b3a7640000';
const cast = (...args) => execFileSync('cast', args, { encoding: 'utf8' }).trim();

const steps = [
  { title: '1. Send Neo 1 Sepolia test ETH for gas', to: NEO, value: ONE_ETH_HEX, data: '0x' },
  { title: '2. Let Neo edit text records on neo.vyqno.eth (and nothing else)', to: NAME_RESOLVER, data: cast('calldata', 'grantRootRoles(uint256,address)', ROLE_SET_TEXT, NEO) },
  { title: '3. Make Neo the operator of NeoSpawner (it can create and retire agents)', to: SPAWNER, data: cast('calldata', 'setOperator(address)', NEO) },
];
writeFileSync('ens/neo-key.json', JSON.stringify({ from: OWNER, neo: NEO, steps }, null, 2) + '\n');
console.log('wrote ens/neo-key.json,', steps.length, 'steps, Neo =', NEO);
