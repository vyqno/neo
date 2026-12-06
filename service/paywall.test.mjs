import test from 'node:test';
import assert from 'node:assert/strict';
import { encodePaymentSignatureHeader, decodePaymentRequiredHeader } from '@x402/core/http';
import { createPaywall } from './paywall.mjs';

const requirements = { scheme: 'exact', network: 'hedera:testnet', asset: '0.0.0', amount: '5000000', payTo: '0.0.1' };
const payment = { x402Version: 2, accepted: requirements, payload: { transaction: 'abc' } };
const header = { 'payment-signature': encodePaymentSignatureHeader(payment) };
const URL_ = 'http://neo.test/check?token=0.0.5';

function fakeServer({ valid = true, settled = true, log = [] } = {}) {
  return {
    log,
    buildPaymentRequirements: async () => [requirements],
    createPaymentRequiredResponse: async (accepts, resource, error) => ({ x402Version: 2, accepts, resource, error }),
    findMatchingRequirements: (accepts) => accepts[0],
    verifyPayment: async () => { log.push('verify'); return { isValid: valid, invalidReason: 'bad' }; },
    settlePayment: async () => { log.push('settle'); return { success: settled, transaction: 'tx1', network: 'hedera:testnet' }; },
  };
}

const paywallFor = (x402) => createPaywall({ x402, payTo: '0.0.1', tinybars: '5000000' });

test('asks for payment and does no work when none is offered', async () => {
  const x402 = fakeServer();
  const result = await paywallFor(x402)({}, URL_, async () => assert.fail('ran'));
  assert.equal(result.status, 402);
  assert.equal(decodePaymentRequiredHeader(result.headers['PAYMENT-REQUIRED']).accepts[0].payTo, '0.0.1');
});

test('does the work first, then settles, then answers', async () => {
  const x402 = fakeServer();
  const result = await paywallFor(x402)(header, URL_, async () => { x402.log.push('work'); return { ok: 1 }; });
  assert.deepEqual(x402.log, ['verify', 'work', 'settle']);
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { ok: 1 });
  assert.ok(result.headers['PAYMENT-RESPONSE']);
});

test('does not charge when the work fails', async () => {
  const x402 = fakeServer();
  await assert.rejects(paywallFor(x402)(header, URL_, async () => { throw new Error('mirror down'); }), /mirror down/);
  assert.ok(!x402.log.includes('settle'));
});

test('gives nothing for an invalid or unsettled payment', async () => {
  const invalid = await paywallFor(fakeServer({ valid: false }))(header, URL_, async () => assert.fail('ran'));
  assert.equal(invalid.status, 402);
  const unsettled = await paywallFor(fakeServer({ settled: false }))(header, URL_, async () => ({ secret: 1 }));
  assert.equal(unsettled.status, 402);
  assert.equal(unsettled.body.secret, undefined);
});

test('treats a garbled payment header as unpaid', async () => {
  const result = await paywallFor(fakeServer())({ 'payment-signature': '%%%' }, URL_, async () => assert.fail('ran'));
  assert.equal(result.status, 402);
});
