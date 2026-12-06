import test from 'node:test';
import assert from 'node:assert/strict';
import { assessToken, checkToken, isTokenId } from './check.mjs';

const plain = {
  token_id: '0.0.1234', symbol: 'OK', deleted: false, pause_status: 'NOT_APPLICABLE',
  freeze_key: null, wipe_key: null, pause_key: null, kyc_key: null, supply_key: null,
  admin_key: null, fee_schedule_key: null, freeze_default: false,
  custom_fees: { fixed_fees: [], fractional_fees: [] },
};
const key = { _type: 'ED25519', key: 'ab' };

test('reports no issuer controls when no keys or fees exist', () => {
  const report = assessToken(plain);
  assert.equal(report.verdict, 'no-issuer-controls-found');
  assert.deepEqual(report.reasons, []);
});

test('warns when the issuer can freeze or wipe a holder', () => {
  const report = assessToken({ ...plain, freeze_key: key, wipe_key: key });
  assert.equal(report.verdict, 'caution');
  assert.match(report.reasons.join(' '), /freeze/);
  assert.match(report.reasons.join(' '), /wipe/);
});

test('refuses a paused, deleted or frozen-by-default token', () => {
  assert.equal(assessToken({ ...plain, pause_status: 'PAUSED' }).verdict, 'refuse');
  assert.equal(assessToken({ ...plain, deleted: true }).verdict, 'refuse');
  assert.equal(assessToken({ ...plain, freeze_default: true, freeze_key: key }).verdict, 'refuse');
});

test('warns about custom transfer fees', () => {
  const report = assessToken({ ...plain, custom_fees: { fixed_fees: [{ amount: 1 }], fractional_fees: [] } });
  assert.equal(report.verdict, 'caution');
});

test('always lists what was not checked', () => {
  assert.ok(assessToken(plain).notChecked.includes('price impact'));
});

test('accepts only Hedera token ids', () => {
  assert.ok(isTokenId('0.0.5'));
  assert.ok(!isTokenId('0.0.5/../accounts'));
  assert.ok(!isTokenId(''));
});

test('rejects a bad id without calling the network', async () => {
  await assert.rejects(checkToken('nope', { fetchImpl: () => assert.fail('called') }), /token id/);
});

test('reports a missing token as an error, not as safe', async () => {
  const fetchImpl = async () => ({ ok: false, status: 404 });
  await assert.rejects(checkToken('0.0.9', { fetchImpl }), /404/);
});
