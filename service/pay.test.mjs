import test from 'node:test';
import assert from 'node:assert/strict';
import { payWithGuard, spentTodayUsd } from './pay.mjs';

const NOW = Date.parse('2026-12-05T10:00:00Z') / 1000;

function deps(overrides = {}) {
  const entries = [];
  const sent = [];
  return {
    entries, sent,
    usdPerHbar: 0.1, spentTodayUsd: 0, allowedPayees: ['0.0.100'], pulseExpiresAt: NOW + 60, now: NOW,
    transfer: async (payee, hbar) => { sent.push([payee, hbar]); return '0.0.1@2.3'; },
    record: async (entry) => { entries.push(entry); },
    ...overrides,
  };
}

test('pays within limits and records the transaction', async () => {
  const d = deps();
  const result = await payWithGuard({ payee: '0.0.100', hbar: 5 }, d);
  assert.equal(result.action, 'cosign');
  assert.deepEqual(d.sent, [['0.0.100', 5]]);
  assert.equal(d.entries[0].transaction, '0.0.1@2.3');
  assert.equal(d.entries[0].usd, 0.5);
});

test('a refusal moves nothing and is still recorded', async () => {
  const d = deps();
  const result = await payWithGuard({ payee: '0.0.100', hbar: 50 }, d);
  assert.equal(result.action, 'ask-owner');
  assert.equal(d.sent.length, 0);
  assert.equal(d.entries[0].action, 'ask-owner');
  assert.equal(d.entries[0].transaction, undefined);
});

test('refuses when the price of HBAR is unknown', async () => {
  const d = deps({ usdPerHbar: undefined });
  assert.equal((await payWithGuard({ payee: '0.0.100', hbar: 1 }, d)).action, 'refuse');
  assert.equal(d.sent.length, 0);
});

test('counts only today\'s successful payments toward the daily limit', () => {
  const entries = [
    { time: '2026-12-05T01:00:00Z', usd: 1, transaction: 'a' },
    { time: '2026-12-05T02:00:00Z', usd: 7 },
    { time: '2026-12-04T23:00:00Z', usd: 3, transaction: 'b' },
  ];
  assert.equal(spentTodayUsd(entries, NOW), 1);
});
