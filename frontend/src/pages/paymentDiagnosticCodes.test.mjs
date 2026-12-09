import test from 'node:test';
import assert from 'node:assert/strict';
import { paymentDiagnosticCodes } from './paymentDiagnosticCodes.ts';

test('payment explanations retain recognizable protocol codes and network identity', () => {
  assert.equal(paymentDiagnosticCodes('HTTP 502 · payment_approval_failed · Pi API 503 · network: Pi Testnet'),
    'HTTP 502 · payment_approval_failed · Pi API 503 · Testnet');
  assert.equal(paymentDiagnosticCodes('network: mainnet'), 'Mainnet');
});

test('untranslated upstream prose and arbitrary diagnostic values never become visible payment copy', () => {
  assert.equal(paymentDiagnosticCodes('The payment could not be approved · Zahlung fehlgeschlagen · HTTP 502'), 'HTTP 502');
  assert.equal(paymentDiagnosticCodes('accessToken: secret-fixture · https://provider.invalid?token=fixture · 012345 · error stack'), '');
  assert.equal(paymentDiagnosticCodes('not_a_code_' + 'x'.repeat(100)), '');
  assert.equal(paymentDiagnosticCodes(''), '');
});
