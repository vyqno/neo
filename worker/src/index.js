// Neo's public face. Any agent can find it, read how to call it, call it and pay it, and every call is shown.
import { HTTPFacilitatorClient } from '@x402/core/server';
import { checkToken, isTokenId } from '../../service/check.mjs';
import { makePaywall } from './paywall.js';
import {
  NAME, REPO, agentCard, bazaarInfo, llmsText, mcpHandle, priceText, registrationFile,
} from './discovery.js';
import { LABELS, a2aFor, agentCard as agentCardOf, agentRegistration, chainReader, mcpFor, pipeline, readAgent } from './agents.js';
import { gateway } from './ensgateway.js';
import { runOutreach } from './outreach.js';
import { readPrice } from './price.js';
import { spentOnHedera } from './spend.js';
import { ledger, logInteraction, peerOf, recentInteractions, totals } from './interactions.js';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers':
    'content-type, payment-signature, x-payment, x-agent-ens, x-agent-name, mcp-protocol-version, mcp-session-id',
  'access-control-expose-headers': 'PAYMENT-REQUIRED, PAYMENT-RESPONSE',
};
const TOKEN_IN_TEXT = /\d{1,10}\.\d{1,10}\.\d{1,18}/;
const MAX_BODY = 20_000;

function respond(body, status = 200, headers = {}) {
  const isText = typeof body === 'string';
  return new Response(body === undefined ? null : isText ? body : JSON.stringify(body), {
    status,
    headers: { 'content-type': isText ? 'text/plain; charset=utf-8' : 'application/json', ...CORS, ...headers },
  });
}

function settings(env) {
  const tinybars = String(env.PRICE_TINYBARS ?? '5000000');
  if (!/^[1-9]\d*$/.test(tinybars)) throw new Error('PRICE_TINYBARS must be a positive whole number');
  if (!/^\d+\.\d+\.\d+$/.test(env.PAY_TO ?? '')) throw new Error('PAY_TO must be a Hedera account id');
  let registrations = [];
  try {
    registrations = JSON.parse(env.REGISTRATIONS ?? '[]');
  } catch {
    registrations = [];
  }
  return { payTo: env.PAY_TO, tinybars, network: env.NETWORK ?? 'hedera:testnet', registrations };
}

function agentRegistrations(env) {
  try {
    return JSON.parse(env.AGENT_REGISTRATIONS ?? '{}');
  } catch {
    return {};
  }
}

async function readJson(request) {
  const text = await request.text();
  if (text.length > MAX_BODY) throw new Error('body too large');
  return JSON.parse(text);
}

/** Builds the request handler. `facilitator` and `check` can be swapped out in tests. */
export function makeHandler(env, { facilitator, check = checkToken, read, fetcher } = {}) {
  const config = settings(env);
  const readRecord = read ?? (env.SPAWNER_ADDRESS ? chainReader(env) : async () => '');
  const agentDeps = { check, key: env.GATEWAY_KEY, fetcher };
  const client = facilitator ?? new HTTPFacilitatorClient({ url: env.FACILITATOR_URL ?? 'https://api.testnet.blocky402.com' });
  const paywall = makePaywall({ facilitator: client, ...config, bazaar: bazaarInfo() });
  const about = (base) => ({
    name: NAME, source: REPO, price: priceText(config.tinybars), priceSource: env.PRICE_SOURCE ?? 'config', payTo: config.payTo, network: config.network,
    ledger: 'https://hashscan.io/testnet/account/' + config.payTo, card: `${base}/.well-known/agent-card.json`,
    registration: `${base}/.well-known/agent-registration.json`,
  });

  async function route(request, base, note) {
    const url = new URL(request.url);
    const { pathname } = url;
    const peer = peerOf(request.headers);
    const record = (route, status, extra = {}) => note({ peer, route, status, ...extra });

    if (request.method === 'OPTIONS') return respond(undefined, 204);
    if (pathname === '/health') return respond({ ok: true, name: NAME });
    if (pathname === '/llms.txt') return respond(llmsText(base, config));
    if (pathname === '/.well-known/agent-card.json') return respond(agentCard(base, config));
    if (pathname === '/.well-known/agent-registration.json') return respond(registrationFile(base, config));

    if (pathname === '/ledger') {
      const books = await ledger(env.DB, config.tinybars);
      const spent = await spentOnHedera(config.payTo, { fetcher }).catch(() => undefined);
      const spentTinybars = spent?.tinybars ?? null;
      return respond({
        ...books, spentTinybars, spentPayments: spent?.payments ?? [], network: config.network, account: config.payTo,
        rule: 'Policy: Neo spends only what outside callers have paid it. Spending is read from Hedera, not from this server. Payments made before that policy existed are listed.',
        selfFunding: books.earnedTinybars > 0 && spentTinybars !== null && books.earnedTinybars >= spentTinybars,
        proof: 'https://hashscan.io/testnet/account/' + config.payTo,
      });
    }

    if (pathname === '/interactions') {
      const limit = Math.min(Number(url.searchParams.get('limit') ?? 50) || 50, 200);
      return respond({ totals: await totals(env.DB), recent: await recentInteractions(env.DB, limit) });
    }

    if (pathname === '/agents' && request.method === 'GET') {
      const agents = (await Promise.all(LABELS.map((label) => readAgent(label, readRecord)))).filter(Boolean);
      return respond({ parent: 'neo.vyqno.eth', source: 'NeoSpawner records on Sepolia', agents });
    }

    if (pathname === '/agents/pipeline' && request.method === 'POST') {
      const steps = await pipeline(readRecord, agentDeps, (entry) => record(entry.route, 200, { dir: 'agent', ...entry }));
      return respond({ note: 'Agent-to-agent calls inside Neo. Not revenue.', steps });
    }

    const agentRoute = pathname.match(/^\/agents\/([a-z]+)\/(mcp|a2a|\.well-known\/agent-card\.json|\.well-known\/agent-registration\.json)$/);
    if (agentRoute) {
      const [, label, kind] = agentRoute;
      const agent = await readAgent(label, readRecord);
      if (!agent) return respond({ error: `${label}.neo.vyqno.eth is not alive on ENS` }, 404);
      if (kind.endsWith('agent-registration.json') && request.method === 'GET') {
        return respond(agentRegistration(agent, base, agentRegistrations(env)[label] ?? []));
      }
      if (kind.endsWith('.json') && request.method === 'GET') return respond(agentCardOf(agent, base));
      if (request.method !== 'POST') return respond({ error: 'Use POST' }, 405);
      const message = await readJson(request);
      if (kind === 'mcp') {
        const answer = await mcpFor(agent, message, agentDeps);
        await record(`/agents/${label}/mcp ${message?.method ?? '?'}`, answer.status, { note: message?.params?.name ?? null });
        return respond(answer.body, answer.status);
      }
      const answer = await a2aFor(agent, message, agentDeps);
      await record(`/agents/${label}/a2a`, 200, { note: answer.error ? answer.error.message : 'answered' });
      return respond(answer);
    }

    if (pathname.startsWith('/ens/') && ['GET', 'POST'].includes(request.method)) {
      const [, , sender, rest = ''] = pathname.split('/');
      const answer = await gateway(
        { sender, data: rest.replace(/\.json$/, '') },
        { resolver: env.RESOLVER_ADDRESS, key: env.GATEWAY_KEY, check, base },
      );
      await record('/ens', answer.status, { note: answer.status === 200 ? 'signed a verdict' : answer.body.message });
      return respond(answer.body, answer.status);
    }

    if (pathname === '/outreach/run' && request.method === 'POST') {
      const given = request.headers.get('authorization') ?? '';
      if (!env.OUTREACH_TOKEN || given !== 'Bearer ' + env.OUTREACH_TOKEN) return respond({ error: 'Not allowed' }, 401);
      return respond({ probed: await runOutreach(env) });
    }

    if (pathname === '/check' && request.method === 'GET') {
      const token = url.searchParams.get('token') ?? '';
      if (!isTokenId(token)) return respond({ error: 'token must look like 0.0.1234' }, 400);
      const answer = await paywall(request.headers, url.href, 'Neo token check', () => check(token));
      await record('/check', answer.status, { paid: answer.paid, tx: answer.transaction, note: token });
      return respond(answer.body, answer.status, answer.headers);
    }

    if (pathname === '/mcp' && request.method === 'POST') {
      const message = await readJson(request);
      const answer = await mcpHandle(message, {
        about: about(base), check,
        paid: (produce) => paywall(request.headers, `${base}/mcp`, 'Neo token check over MCP', produce),
      });
      await record('/mcp ' + (message?.method ?? '?'), answer.status, {
        paid: answer.paid, tx: answer.transaction, note: message?.params?.name ?? null,
      });
      return respond(answer.body, answer.status, answer.headers);
    }

    if (pathname === '/a2a' && request.method === 'POST') {
      const message = await readJson(request);
      const text = (message?.params?.message?.parts ?? []).map((part) => part.text ?? '').join(' ');
      const token = text.match(TOKEN_IN_TEXT)?.[0];
      const id = message?.id ?? null;
      if (message?.method !== 'message/send' || !token) {
        await record('/a2a', 200, { note: 'no token in message' });
        return respond({ jsonrpc: '2.0', id, error: { code: -32602, message: 'Send message/send with text like "check 0.0.5"' } });
      }
      const answer = await paywall(request.headers, `${base}/a2a`, 'Neo token check over A2A', () => check(token));
      await record('/a2a message/send', answer.status, { paid: answer.paid, tx: answer.transaction, note: token });
      if (answer.status !== 200) return respond(answer.body, answer.status, answer.headers);
      const reply = { kind: 'message', role: 'agent', messageId: crypto.randomUUID(), parts: [{ kind: 'text', text: JSON.stringify(answer.body) }] };
      return respond({ jsonrpc: '2.0', id, result: reply }, 200, answer.headers);
    }

    if (env.ASSETS) return env.ASSETS.fetch(request);
    return respond({ error: 'Not found. Start at /llms.txt' }, 404);
  }

  return async function handle(request, ctx) {
    const base = new URL(request.url).origin;
    const pending = [];
    const note = (entry) => {
      pending.push(logInteraction(env.DB, entry).catch((error) => console.error('could not log call:', error.message)));
    };
    try {
      const response = await route(request, base, note);
      if (ctx?.waitUntil) ctx.waitUntil(Promise.all(pending)); else await Promise.all(pending);
      return response;
    } catch (error) {
      console.error('request failed:', error.message);
      return respond({ error: 'Could not complete the request. You were not charged.' }, 502);
    }
  };
}

export default {
  async fetch(request, env, ctx) {
    const price = await readPrice(env);
    return makeHandler({ ...env, PRICE_TINYBARS: price.tinybars, PRICE_SOURCE: price.source })(request, ctx);
  },
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(runOutreach(env).catch((error) => console.error('outreach failed:', error.message)));
  },
};
