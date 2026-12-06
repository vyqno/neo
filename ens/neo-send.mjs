// Neo signs a plan with its own key. Usage: node ens/neo-send.mjs <plan.json> [--rpc URL] [--dry] [--only N]
// The key is read from service/.env.neo-evm and used in-process by viem. It is never put on a command line,
// in an environment variable of a child process, or in an error message.
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../worker/package.json', import.meta.url));
const { createPublicClient, createWalletClient, http } = require('viem');
const { privateKeyToAccount } = require('viem/accounts');
const { sepolia } = require('viem/chains');

const args = process.argv.slice(2);
const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const plan = JSON.parse(readFileSync(args[0], 'utf8'));
const rpc = flag('--rpc') ?? 'https://ethereum-sepolia-rpc.publicnode.com';
const dry = args.includes('--dry');
const only = flag('--only');

const keyFile = fileURLToPath(new URL('../service/.env.neo-evm', import.meta.url));
const match = readFileSync(keyFile, 'utf8').match(/^NEO_EVM_PRIVATE_KEY=(0x[0-9a-fA-F]{64})$/m);
if (!match) throw new Error('service/.env.neo-evm has no NEO_EVM_PRIVATE_KEY');
const account = privateKeyToAccount(match[1]);
const transport = http(rpc);
const publicClient = createPublicClient({ chain: sepolia, transport });
const wallet = createWalletClient({ account, chain: sepolia, transport });
const known = existsSync('ens/.deployed.json') ? JSON.parse(readFileSync('ens/.deployed.json', 'utf8')) : {};
const fill = (text) => text.replace(/\{\{(\w+)\}\}/g, (_, k) => { if (!known[k]) throw new Error(`unknown ${k}`); return known[k]; });

console.log('Neo signs as', account.address);
let index = 0;
for (const step of plan.steps) {
  index += 1;
  if (only && Number(only) !== index) continue;
  if (step.value && step.value !== '0x0') throw new Error('Neo does not send value from a plan');
  const request = { to: fill(step.to), data: fill(step.data) };
  try {
    if (dry) {
      await publicClient.call({ account: account.address, ...request });
      console.log('ok (dry)', step.title);
      continue;
    }
    const hash = await wallet.sendTransaction(request);
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    console.log(receipt.status === 'success' ? 'done  ' : 'FAILED', step.title, hash);
    if (receipt.status !== 'success') process.exit(1);
  } catch (error) {
    console.log('FAILED', step.title, '-', String(error.shortMessage ?? error.message).split('\n')[0].slice(0, 160));
    process.exit(1);
  }
}
