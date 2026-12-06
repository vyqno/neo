// Serves the token check over HTTP. With PAY_TO set, each answer costs HBAR over x402.
import { createServer } from 'node:http';
import { HTTPFacilitatorClient, x402ResourceServer } from '@x402/core/server';
import { ExactHederaScheme } from '@x402/hedera/exact/server';
import { checkToken, isTokenId } from './check.mjs';
import { createPaywall, NETWORK } from './paywall.mjs';

const PORT = Number(process.env.PORT ?? 8790);
const HOST = process.env.HOST ?? '127.0.0.1';
const PAY_TO = process.env.PAY_TO ?? '';
const PRICE_TINYBARS = process.env.PRICE_TINYBARS ?? '5000000'; // 0.05 HBAR
const FACILITATOR_URL = process.env.FACILITATOR_URL ?? 'https://api.testnet.blocky402.com';

async function loadPaywall() {
  if (!PAY_TO) return null;
  if (!/^\d+\.\d+\.\d+$/.test(PAY_TO)) throw new Error('PAY_TO must be a Hedera account id');
  if (!/^[1-9]\d*$/.test(PRICE_TINYBARS)) throw new Error('PRICE_TINYBARS must be a positive whole number');
  const x402 = new x402ResourceServer(new HTTPFacilitatorClient({ url: FACILITATOR_URL }))
    .register(NETWORK, new ExactHederaScheme());
  await x402.initialize();
  return createPaywall({ x402, payTo: PAY_TO, tinybars: PRICE_TINYBARS });
}

function send(response, status, body, headers = {}) {
  response.writeHead(status, { 'content-type': 'application/json', ...headers });
  response.end(JSON.stringify(body));
}

async function handle(paywall, request, response) {
  const url = new URL(request.url, `http://${HOST}:${PORT}`);
  if (request.method !== 'GET' || url.pathname !== '/check') {
    return send(response, 404, { error: 'Use GET /check?token=0.0.1234' });
  }
  const token = url.searchParams.get('token') ?? '';
  if (!isTokenId(token)) return send(response, 400, { error: 'token must look like 0.0.1234' });
  try {
    if (!paywall) return send(response, 200, await checkToken(token));
    const result = await paywall(request.headers, url.href, () => checkToken(token));
    return send(response, result.status, result.body, result.headers);
  } catch (error) {
    console.error(`check failed for ${token}:`, error.message);
    return send(response, 502, { error: 'Could not complete the check. You were not given a verdict.' });
  }
}

const paywall = await loadPaywall();
createServer((request, response) => handle(paywall, request, response)).listen(PORT, HOST, () =>
  console.log(`Neo check on http://${HOST}:${PORT} (${paywall ? `paid to ${PAY_TO}` : 'FREE: PAY_TO not set'})`),
);
