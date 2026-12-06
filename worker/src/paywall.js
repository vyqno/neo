// x402 paywall for a Worker: no payment, no answer. The buyer is charged only after the work succeeded.
// It talks to the facilitator over HTTP only, so it needs no Hedera SDK.
import {
  decodePaymentSignatureHeader,
  encodePaymentRequiredHeader,
  encodePaymentResponseHeader,
} from '@x402/core/http';

const HBAR = '0.0.0';

function readPayment(headers) {
  const raw = headers.get('payment-signature') ?? headers.get('x-payment');
  if (!raw) return undefined;
  try {
    return decodePaymentSignatureHeader(raw);
  } catch {
    return undefined;
  }
}

/** does what the buyer agreed to match what we asked for? */
export function matches(requirements, payment) {
  const accepted = payment?.accepted;
  if (!accepted) return undefined;
  return requirements.find((want) =>
    ['scheme', 'network', 'asset', 'payTo', 'amount'].every((key) => String(accepted[key]) === String(want[key])),
  );
}

export function makePaywall({ facilitator, payTo, tinybars, network, bazaar }) {
  let feePayer;

  async function requirements() {
    if (!feePayer) {
      const supported = await facilitator.getSupported();
      const kind = supported.kinds.find((entry) => entry.network === network && entry.scheme === 'exact');
      feePayer = kind?.extra?.feePayer;
      if (!feePayer) throw new Error('The facilitator does not offer exact payments on ' + network);
    }
    return [{ scheme: 'exact', network, amount: tinybars, asset: HBAR, payTo, maxTimeoutSeconds: 300, extra: { feePayer } }];
  }

  function demand(accepts, url, reason, description) {
    const body = {
      x402Version: 2, error: reason, resource: { url, description }, accepts,
      ...(bazaar ? { extensions: { bazaar } } : {}),
    };
    return { status: 402, headers: { 'PAYMENT-REQUIRED': encodePaymentRequiredHeader(body) }, body, paid: false };
  }

  /** @returns {Promise<{status:number, headers:object, body:any, paid:boolean, transaction?:string}>} */
  return async function paid(headers, url, description, produce) {
    const accepts = await requirements();
    const payment = readPayment(headers);
    if (!payment) return demand(accepts, url, 'Payment required', description);

    const matched = matches(accepts, payment);
    if (!matched) return demand(accepts, url, 'Payment does not match the price', description);
    const check = await facilitator.verify(payment, matched);
    if (!check.isValid) return demand(accepts, url, check.invalidReason ?? 'Payment is not valid', description);

    const body = await produce();
    const settlement = await facilitator.settle(payment, matched);
    if (!settlement.success) return demand(accepts, url, settlement.errorReason ?? 'Settlement failed', description);
    return {
      status: 200, body, paid: true, transaction: settlement.transaction,
      headers: { 'PAYMENT-RESPONSE': encodePaymentResponseHeader(settlement) },
    };
  };
}
