// Neo calls other agents. It finds them in the public x402 Bazaar, then makes an unpaid GET to read their price.
// Every probe is written to the same public feed as inbound calls, marked dir = "out". Paying is not done here:
// a payment needs a key, and keys never live in the Worker. Paid calls run from the CLI under Guard's limits.
import { decodePaymentRequiredHeader } from '@x402/core/http';
import { logInteraction } from './interactions.js';

export const BAZAAR = 'https://api.cdp.coinbase.com/platform/v2/x402/discovery/resources?limit=100';
export const ME = 'neo.vyqno.eth';
const PROBES_PER_RUN = 6;
const TIMEOUT_MS = 8000;
const RELEVANT = /token|verdict|risk|audit|security|rug|scan|check|hedera|agent/i;

/** pick a few resources worth talking to: https only, relevant to Neo's field, Hedera first, no repeats */
export function pickTargets(items, already = new Set(), limit = PROBES_PER_RUN) {
  const score = (item) =>
    (item.accepts ?? []).some((a) => String(a.network).startsWith('hedera:')) ? 2
    : RELEVANT.test(item.description ?? '') || RELEVANT.test(item.resource ?? '') ? 1 : 0;
  return [...items]
    .filter((item) => typeof item.resource === 'string' && item.resource.startsWith('https://'))
    .filter((item) => !already.has(item.resource))
    .map((item) => ({ item, points: score(item) }))
    .filter(({ points }) => points > 0)
    .sort((a, b) => b.points - a.points)
    .slice(0, limit)
    .map(({ item }) => item);
}

function describePrice(accepts) {
  const first = accepts?.[0];
  if (!first) return 'no price shown';
  return `${first.amount} of ${String(first.asset).slice(0, 12)} on ${first.network}`;
}

/** one unpaid GET. Returns what the other agent said, never throws. */
export async function probe(url, { fetcher = fetch } = {}) {
  try {
    const response = await fetcher(url, {
      method: 'GET',
      headers: { 'x-agent-ens': ME, accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'manual',
    });
    if (response.status !== 402) return { status: response.status, note: 'answered without asking for payment' };
    let terms = await response.json().catch(() => ({}));
    const header = response.headers.get('payment-required');
    if (!terms.accepts && header) {
      try { terms = decodePaymentRequiredHeader(header); } catch { /* keep the body */ }
    }
    return { status: 402, note: 'asks ' + describePrice(terms.accepts) };
  } catch (error) {
    return { status: 0, note: 'no answer: ' + String(error.message).slice(0, 80) };
  }
}

/** one round: discover, probe, record. Safe to run on a schedule. */
export async function runOutreach(env, { fetcher = fetch } = {}) {
  const listing = await fetcher(BAZAAR, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!listing.ok) throw new Error('Bazaar answered ' + listing.status);
  const { items = [] } = await listing.json();

  const seen = new Set();
  if (env.DB) {
    const { results } = await env.DB.prepare("SELECT note FROM interactions WHERE dir = 'out' ORDER BY id DESC LIMIT 200").all();
    for (const row of results) seen.add(String(row.note ?? '').split(' | ')[0]);
  }

  const done = [];
  for (const item of pickTargets(items, seen)) {
    const result = await probe(item.resource, { fetcher });
    const host = new URL(item.resource).host;
    await logInteraction(env.DB, {
      dir: 'out', peer: host.slice(0, 80), route: 'GET ' + new URL(item.resource).pathname.slice(0, 60),
      status: result.status, note: `${item.resource} | ${result.note}`,
    });
    done.push({ url: item.resource, ...result });
  }
  return done;
}
