// Creates Neo's testnet key straight into .env. The key is never printed. Run once.
import { writeFileSync } from 'node:fs';
import { PrivateKey } from '@hiero-ledger/sdk';

const ENV_FILE = new URL('./.env', import.meta.url);
const key = PrivateKey.generateECDSA();

try {
  // 'wx' refuses to overwrite an existing file, so a funded key cannot be lost.
  writeFileSync(
    ENV_FILE,
    `# Neo on Hedera TESTNET only. Never reuse on mainnet.\nNEO_PRIVATE_KEY=${key.toStringRaw()}\n`,
    { flag: 'wx', mode: 0o600 },
  );
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.error('.env already exists. Nothing was changed.');
  process.exit(1);
}

console.log(`Neo's address: 0x${key.publicKey.toEvmAddress()}`);
console.log('Send it test HBAR to create the account.');
