// Neo's real outbound spend, read from Hedera's mirror node instead of a counter in our own database.
// Counts HBAR that left the account for another ordinary account (id above the system range), never network fees.
const MIRROR = 'https://testnet.mirrornode.hedera.com';
const SYSTEM_ACCOUNT_LIMIT = 1000;
const PAGE = 100;

const numberOf = (id) => Number(id.split('.')[2]);

/** @returns {Promise<{tinybars:number, payments:{tx:string, to:string, tinybars:number}[]}>} */
export async function spentOnHedera(account, { fetcher = fetch } = {}) {
  const url = `${MIRROR}/api/v1/transactions?account.id=${account}&transactiontype=CRYPTOTRANSFER&limit=${PAGE}&order=desc`;
  const response = await fetcher(url, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error('Mirror node answered ' + response.status);
  const { transactions = [] } = await response.json();
  const payments = [];
  for (const tx of transactions) {
    const mine = tx.transfers.find((t) => t.account === account);
    if (!mine || mine.amount >= 0) continue;
    for (const t of tx.transfers) {
      if (t.account !== account && t.amount > 0 && numberOf(t.account) >= SYSTEM_ACCOUNT_LIMIT) {
        payments.push({ tx: tx.transaction_id, to: t.account, tinybars: t.amount });
      }
    }
  }
  return { tinybars: payments.reduce((sum, p) => sum + p.tinybars, 0), payments };
}
