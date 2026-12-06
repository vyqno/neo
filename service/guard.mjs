// Guard's rules: should it co-sign a payment Neo asks for?
// A pure decision. Signing is not part of this module.

export const LIMITS = Object.freeze({ perPaymentUsd: 2, perDayUsd: 10 });

const answer = (action, reason) => Object.freeze({ action, reason });
const isAmount = (value) => typeof value === 'number' && Number.isFinite(value);

export function decide({ amountUsd, payee, spentTodayUsd, allowedPayees, pulseExpiresAt, now }, limits = LIMITS) {
  if (!isAmount(amountUsd) || amountUsd <= 0) return answer('refuse', 'Amount must be a positive number.');
  if (!isAmount(spentTodayUsd) || spentTodayUsd < 0) return answer('refuse', 'Spend so far is unknown.');
  if (!isAmount(pulseExpiresAt) || !isAmount(now)) return answer('refuse', 'Pulse state is unknown.');
  if (pulseExpiresAt <= now) return answer('refuse', 'The pulse has expired.');
  if (!Array.isArray(allowedPayees) || !allowedPayees.includes(payee)) {
    return answer('ask-owner', 'New payee.');
  }
  if (amountUsd > limits.perPaymentUsd) return answer('ask-owner', 'Above the per-payment limit.');
  if (spentTodayUsd + amountUsd > limits.perDayUsd) return answer('ask-owner', 'Above the daily limit.');
  return answer('cosign', 'Within limits.');
}
