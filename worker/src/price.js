// Neo's price lives in an ENS text record (`neo.price`, in tinybars) on neo.vyqno.eth. Neo writes it with its own
// delegated key; the paywall reads it from the chain. If the chain cannot be read, the price from config applies.
import { createPublicClient, decodeAbiParameters, encodeFunctionData, http, namehash, parseAbi } from 'viem';
import { sepolia } from 'viem/chains';

export const PRICE_KEY = 'neo.price';
const NAME = 'neo.vyqno.eth';
const DNS_NAME = '0x036e656f057679716e6f0365746800'; // neo.vyqno.eth
const MAX_TINYBARS = 100_000_000n; // 1 HBAR: a bad record can never charge more than this
const CACHE_MS = 60_000;
const DEFAULT_RPC = 'https://ethereum-sepolia-rpc.publicnode.com';
const RESOLVER_ABI = parseAbi(['function resolve(bytes name, bytes data) view returns (bytes)']);
const TEXT_ABI = parseAbi(['function text(bytes32 node, string key) view returns (string)']);

let cached;

/** @returns {Promise<{tinybars:string, source:'ens'|'config'}>} */
export async function readPrice(env, now = Date.now()) {
  const fallback = { tinybars: String(env.PRICE_TINYBARS ?? '5000000'), source: 'config' };
  if (!env.NAME_RESOLVER) return fallback;
  if (cached && now - cached.at < CACHE_MS) return cached.value;
  try {
    const client = createPublicClient({ chain: sepolia, transport: http(env.SEPOLIA_RPC ?? DEFAULT_RPC) });
    const inner = encodeFunctionData({ abi: TEXT_ABI, functionName: 'text', args: [namehash(NAME), PRICE_KEY] });
    const raw = await client.readContract({ address: env.NAME_RESOLVER, abi: RESOLVER_ABI, functionName: 'resolve', args: [DNS_NAME, inner] });
    const [text] = decodeAbiParameters([{ type: 'string' }], raw);
    const valid = /^[1-9]\d{0,9}$/.test(text) && BigInt(text) <= MAX_TINYBARS;
    const value = valid ? { tinybars: text, source: 'ens' } : fallback;
    cached = { at: now, value };
    return value;
  } catch (error) {
    console.error('could not read price from ENS:', error.message);
    return fallback;
  }
}
