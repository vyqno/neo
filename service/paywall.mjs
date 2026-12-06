// x402 paywall: no payment, no answer. The buyer is charged only after the work succeeded.
import {
  decodePaymentSignatureHeader,
  encodePaymentRequiredHeader,
  encodePaymentResponseHeader,
} from '@x402/core/http';

export const NETWORK = 'hedera:testnet';
const HBAR = '0.0.0';

function readPayment(headers) {
  const raw = headers['payment-signature'] ?? headers['x-payment'];
  if (!raw) return undefined;
  try {
    return decodePaymentSignatureHeader(raw);
  } catch (error) {
    console.warn('unreadable payment header:', error.message);
    return undefined;
  }
}

export function createPaywall({ x402, payTo, tinybars }) {
  const terms = { scheme: 'exact', network: NETWORK, payTo, price: { asset: HBAR, amount: tinybars } };

  async function demand(accepts, url, reason) {
    const body = await x402.createPaymentRequiredResponse(accepts, { url, description: 'Neo token check' }, reason);
    return { status: 402, headers: { 'PAYMENT-REQUIRED': encodePaymentRequiredHeader(body) }, body };
  }

  return async function paid(headers, url, produce) {
    const accepts = await x402.buildPaymentRequirements(terms);
    const payment = readPayment(headers);
    if (!payment) return demand(accepts, url, 'Payment required');

    const matched = x402.findMatchingRequirements(accepts, payment);
    if (!matched) return demand(accepts, url, 'Payment does not match the price');
    const check = await x402.verifyPayment(payment, matched);
    if (!check.isValid) return demand(accepts, url, check.invalidReason ?? 'Payment is not valid');

    const body = await produce();
    const settlement = await x402.settlePayment(payment, matched);
    if (!settlement.success) return demand(accepts, url, settlement.errorReason ?? 'Settlement failed');
    console.log(`paid: ${settlement.transaction} for ${url}`);
    return { status: 200, headers: { 'PAYMENT-RESPONSE': encodePaymentResponseHeader(settlement) }, body };
  };
}
