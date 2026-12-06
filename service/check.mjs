// Token safety check: what can the issuer do to someone who holds this token?
// Reads public data from a Hedera mirror node. No keys.

export const MIRROR = 'https://testnet.mirrornode.hedera.com';
const TOKEN_ID = /^\d{1,10}\.\d{1,10}\.\d{1,18}$/;
const TIMEOUT_MS = 15_000;
const NOT_CHECKED = ['price impact', 'liquidity', 'payee name match', 'token contract code'];

const CONTROLS = [
  ['freeze_key', 'The issuer can freeze your balance.'],
  ['wipe_key', 'The issuer can wipe tokens from your account.'],
  ['pause_key', 'The issuer can pause all transfers.'],
  ['kyc_key', 'The issuer can require or revoke KYC.'],
  ['supply_key', 'The issuer can create more supply.'],
  ['fee_schedule_key', 'The issuer can change transfer fees.'],
  ['admin_key', 'The issuer can change or delete the token.'],
];

export const isTokenId = (value) => typeof value === 'string' && TOKEN_ID.test(value);

function blockers(token) {
  return [
    token.deleted && 'The token has been deleted.',
    token.pause_status === 'PAUSED' && 'Transfers are paused right now.',
    token.freeze_default && 'New holders are frozen by default.',
  ].filter(Boolean);
}

function warnings(token) {
  const fees = token.custom_fees ?? {};
  const hasFees = [fees.fixed_fees, fees.fractional_fees, fees.royalty_fees].some((list) => list?.length);
  return [
    ...CONTROLS.filter(([field]) => token[field]).map(([, reason]) => reason),
    ...(hasFees ? ['Transfers carry custom fees.'] : []),
  ];
}

export function assessToken(token) {
  const blocking = blockers(token);
  const reasons = [...blocking, ...warnings(token)];
  const verdict = blocking.length ? 'refuse' : reasons.length ? 'caution' : 'no-issuer-controls-found';
  return {
    token: token.token_id, symbol: token.symbol, network: 'hedera-testnet',
    verdict, reasons, notChecked: [...NOT_CHECKED],
  };
}

export async function checkToken(tokenId, { fetchImpl = fetch, mirror = MIRROR } = {}) {
  if (!isTokenId(tokenId)) throw new Error('Not a Hedera token id (expected 0.0.1234)');
  const response = await fetchImpl(`${mirror}/api/v1/tokens/${tokenId}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Mirror node answered ${response.status} for ${tokenId}`);
  return assessToken(await response.json());
}
