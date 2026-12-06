// Builds ens/price.json: Neo sets its own price (tinybars) in the neo.price text record on neo.vyqno.eth.
// Usage: node ens/make-price.mjs <tinybars>
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const TINYBARS = process.argv[2];
if (!/^[1-9]\d{0,9}$/.test(TINYBARS ?? '')) throw new Error('Pass the price in tinybars, for example 5000000');
const NEO = '0x8D9ae4AB06bF776d359C348AD7a6d6c7C8e01fec';
const NAME_RESOLVER = '0xE393A00274CD3CE6be6F2D6af69F872D8F990ca3';
const DNS_NAME = '0x036e656f057679716e6f0365746800'; // neo.vyqno.eth
const data = execFileSync('cast', ['calldata', 'setText(bytes,string,string)', DNS_NAME, 'neo.price', TINYBARS], { encoding: 'utf8' }).trim();
writeFileSync('ens/price.json', JSON.stringify({ from: NEO, steps: [{ title: `Neo sets its price to ${TINYBARS} tinybars`, to: NAME_RESOLVER, data }] }, null, 2) + '\n');
console.log('wrote ens/price.json');
