// Every call Neo receives is written down, paid or not, and shown on the public page.
// Peers are named only by what they chose to send, never by IP address.

const SAFE_NAME = /[^a-zA-Z0-9._:\-]/g;
const MAX_PEER = 80;

/** who is calling, as far as they told us: an ENS name or agent name header */
export function peerOf(headers) {
  const named = headers.get('x-agent-ens') ?? headers.get('x-agent-name');
  if (named) return named.replace(SAFE_NAME, '').slice(0, MAX_PEER) || 'anonymous';
  const agent = headers.get('user-agent') ?? '';
  return agent ? 'ua:' + agent.split(/[\s/]/)[0].replace(SAFE_NAME, '').slice(0, 30) : 'anonymous';
}

export async function logInteraction(db, entry) {
  if (!db) return;
  const { dir = 'in', peer = 'anonymous', route, status, paid = false, tx = null, note = null } = entry;
  await db
    .prepare('INSERT INTO interactions (at, dir, peer, route, status, paid, tx, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(new Date().toISOString(), dir, peer, route, status, paid ? 1 : 0, tx, note)
    .run();
}

export async function recentInteractions(db, limit = 100) {
  if (!db) return [];
  const { results } = await db.prepare('SELECT * FROM interactions ORDER BY id DESC LIMIT ?').bind(limit).all();
  return results;
}

export async function totals(db) {
  if (!db) return { calls: 0, paid: 0, peers: 0 };
  const row = await db
    .prepare('SELECT COUNT(*) AS calls, COALESCE(SUM(paid), 0) AS paid, COUNT(DISTINCT peer) AS peers FROM interactions')
    .first();
  return { calls: row.calls, paid: row.paid, peers: row.peers };
}

/** money in and out, counted from the same feed everyone can read */
export async function ledger(db, tinybarsPerCall) {
  if (!db) return { earnedTinybars: 0, spentTinybars: 0, paidCallsIn: 0, paidCallsOut: 0 };
  const row = await db
    .prepare("SELECT COALESCE(SUM(CASE WHEN dir = 'in' THEN paid END), 0) AS paidIn, COALESCE(SUM(CASE WHEN dir = 'out' THEN paid END), 0) AS paidOut FROM interactions")
    .first();
  return {
    paidCallsIn: row.paidIn, paidCallsOut: row.paidOut,
    earnedTinybars: row.paidIn * Number(tinybarsPerCall),
    spentTinybars: 0, // outbound payments are recorded with their own price once the CLI posts them
  };
}
