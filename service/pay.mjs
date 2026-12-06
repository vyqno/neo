// A payment that goes through Guard's rules first. Every outcome is recorded.
import { decide } from './guard.mjs';

const day = (isoTime) => isoTime.slice(0, 10);

export function spentTodayUsd(entries, now) {
  const today = day(new Date(now * 1000).toISOString());
  return entries
    .filter((entry) => entry.transaction && day(entry.time) === today)
    .reduce((sum, entry) => sum + entry.usd, 0);
}

export async function payWithGuard({ payee, hbar }, deps) {
  const { usdPerHbar, allowedPayees, pulseExpiresAt, now, transfer, record } = deps;
  const usd = hbar * usdPerHbar;
  const verdict = decide({
    amountUsd: usd, payee, allowedPayees, pulseExpiresAt, now, spentTodayUsd: deps.spentTodayUsd,
  });
  const entry = {
    time: new Date(now * 1000).toISOString(), kind: 'payment', payee, hbar,
    usd: Number.isFinite(usd) ? usd : null, action: verdict.action, reason: verdict.reason,
  };

  if (verdict.action !== 'cosign') {
    await record(entry);
    return verdict;
  }
  const transaction = await transfer(payee, hbar);
  await record({ ...entry, transaction });
  return { ...verdict, transaction };
}
