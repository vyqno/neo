// The off-chain half of NeoVerdictResolver. An ENS client resolving <token>.check.neo.vyqno.eth is sent here
// (EIP-3668). We look the token up on Hedera's mirror node, answer the ENS record it asked for, and sign the
// answer so the resolver contract can verify it. The free answer is a headline; the paid x402 check has the detail.
import {
  bytesToString, decodeAbiParameters, decodeFunctionData, encodeAbiParameters, encodePacked, hexToBytes,
  isAddress, isHex, keccak256, parseAbi, toFunctionSelector,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

export const SUFFIX = ['check', 'neo', 'vyqno', 'eth'];
export const ANSWER_SECONDS = 300;
const TOKEN_LABEL = /^(\d{1,10})-(\d{1,10})-(\d{1,18})$/;
const RESOLVE_ABI = parseAbi(['function resolve(bytes name, bytes data) view returns (bytes)']);
const TEXT = toFunctionSelector('text(bytes32,string)');
const ADDR = toFunctionSelector('addr(bytes32)');
const ADDR_COIN = toFunctionSelector('addr(bytes32,uint256)');
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

/** DNS wire format to labels. Returns undefined if the bytes are not a well-formed name. */
export function labelsOf(dnsName) {
  const bytes = hexToBytes(dnsName);
  const labels = [];
  let at = 0;
  while (at < bytes.length) {
    const length = bytes[at];
    if (length === 0) return at === bytes.length - 1 ? labels : undefined;
    if (at + 1 + length > bytes.length) return undefined;
    labels.push(bytesToString(bytes.slice(at + 1, at + 1 + length)).toLowerCase());
    at += 1 + length;
  }
  return undefined;
}

/** `0-0-5.check.neo.vyqno.eth` gives `0.0.5`; anything else gives undefined. */
export function tokenOfName(labels) {
  if (!labels || labels.length !== SUFFIX.length + 1) return undefined;
  if (SUFFIX.some((label, index) => labels[index + 1] !== label)) return undefined;
  const match = TOKEN_LABEL.exec(labels[0]);
  return match ? `${match[1]}.${match[2]}.${match[3]}` : undefined;
}

const HEADLINE = {
  refuse: 'DO NOT HOLD: the issuer can take or freeze what you hold.',
  caution: 'CAUTION: the issuer keeps some control over holders.',
  'no-issuer-controls-found': 'No issuer controls found on this token.',
};

/** the text records a client may ask for: the free headline, with the paid detail one link away */
export function textRecords(token, assessment, base) {
  const verdict = assessment.verdict;
  return {
    description: `${HEADLINE[verdict] ?? verdict} Token ${token}.`,
    verdict,
    reasons: (assessment.reasons ?? []).slice(0, 5).join(' | '),
    url: `${base}/check?token=${token}`,
    'agent-endpoint[mcp]': `${base}/mcp`,
    'agent-context': 'Free headline from Neo. The paid x402 check returns the full report and logs it on Hedera.',
    'hedera.token': token,
  };
}

/** answer one ENS record question. Unknown questions get an empty, valid answer, never an error. */
export function answerFor(innerData, token, assessment, base) {
  const selector = innerData.slice(0, 10).toLowerCase();
  if (selector === TEXT) {
    const [, key] = decodeAbiParameters([{ type: 'bytes32' }, { type: 'string' }], `0x${innerData.slice(10)}`);
    return encodeAbiParameters([{ type: 'string' }], [textRecords(token, assessment, base)[key] ?? '']);
  }
  if (selector === ADDR) return encodeAbiParameters([{ type: 'address' }], [ZERO_ADDRESS]);
  if (selector === ADDR_COIN) return encodeAbiParameters([{ type: 'bytes' }], ['0x']);
  return '0x';
}

/** the hash NeoVerdictResolver.signedHash rebuilds on chain */
export function signedHash(resolver, expires, request, result) {
  return keccak256(encodePacked(
    ['bytes', 'address', 'uint64', 'bytes32', 'bytes32'],
    ['0x1900', resolver, expires, keccak256(request), keccak256(result)],
  ));
}

/**
 * @returns {Promise<{status:number, body:object}>}
 * `resolver` is the only contract this gateway signs for; a request naming another is refused.
 */
export async function gateway({ sender, data }, { resolver, key, check, base, now = Date.now }) {
  if (!isAddress(sender) || !isAddress(resolver) || sender.toLowerCase() !== resolver.toLowerCase()) {
    return { status: 400, body: { message: 'Unknown resolver' } };
  }
  if (!key) return { status: 503, body: { message: 'Gateway has no signing key' } };
  if (!isHex(data)) return { status: 400, body: { message: 'Bad request data' } };

  let name;
  let inner;
  try {
    ({ args: [name, inner] } = decodeFunctionData({ abi: RESOLVE_ABI, data }));
  } catch {
    return { status: 400, body: { message: 'Not a resolve() call' } };
  }
  const token = tokenOfName(labelsOf(name));
  if (!token) return { status: 404, body: { message: 'Not a token name. Try 0-0-5.check.neo.vyqno.eth' } };

  const assessment = await check(token);
  const result = answerFor(inner, token, assessment, base);
  const expires = BigInt(Math.floor(now() / 1000) + ANSWER_SECONDS);
  const hash = signedHash(resolver, expires, data, result);
  const signature = await privateKeyToAccount(key).sign({ hash });
  return {
    status: 200,
    body: { data: encodeAbiParameters([{ type: 'bytes' }, { type: 'uint64' }, { type: 'bytes' }], [result, expires, signature]) },
  };
}
