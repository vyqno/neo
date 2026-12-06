import test from 'node:test';
import assert from 'node:assert/strict';
import { decide, LIMITS } from './guard.mjs';

const NOW = 1_000_000;
const base = {
  amountUsd: 1, payee: '0.0.100', spentTodayUsd: 0,
  allowedPayees: ['0.0.100'], pulseExpiresAt: NOW + 60, now: NOW,
};

test('co-signs a small payment to a known payee while the pulse is alive', () => {
  assert.equal(decide(base).action, 'cosign');
});

test('refuses everything once the pulse has expired', () => {
  assert.equal(decide({ ...base, pulseExpiresAt: NOW }).action, 'refuse');
});

test('asks the owner above the per-payment cap', () => {
  assert.equal(decide({ ...base, amountUsd: LIMITS.perPaymentUsd + 0.01 }).action, 'ask-owner');
});

test('asks the owner when the daily cap would be passed', () => {
  assert.equal(decide({ ...base, spentTodayUsd: 9.5 }).action, 'ask-owner');
});

test('asks the owner for a new payee', () => {
  assert.equal(decide({ ...base, payee: '0.0.999' }).action, 'ask-owner');
});

test('refuses amounts that are not positive numbers', () => {
  for (const amountUsd of [0, -1, Number.NaN, Infinity, '1']) {
    assert.equal(decide({ ...base, amountUsd }).action, 'refuse', String(amountUsd));
  }
});

test('refuses when spend or pulse data is missing', () => {
  assert.equal(decide({ ...base, spentTodayUsd: undefined }).action, 'refuse');
  assert.equal(decide({ ...base, pulseExpiresAt: undefined }).action, 'refuse');
});
