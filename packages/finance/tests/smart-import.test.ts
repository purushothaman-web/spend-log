import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseSmartEntries,
  evaluateImportRows,
  escapeSpreadsheetCell,
} from '../src/index.js';

test('Tanglish smart entry parses multi-item draft with relative day, A2B, ₹1.5k, and account ambiguity', () => {
  const proposals = parseSmartEntries(
    'Nethu petrol 500, A2B Coffee 180, lunch ₹1.5k SBI UPI',
    '2027-01-10',
    [
      { id: 'acc-1', label: 'SBI Savings' },
      { id: 'acc-2', label: 'SBI Credit' },
    ]
  );
  assert.equal(proposals.length, 3);
  assert.equal(proposals[0].occurredOn, '2027-01-09');
  assert.equal(proposals[0].amountMinor, '50000');
  assert.equal(proposals[0].categoryId, 'transport');
  assert.equal(proposals[0].method, 'upi');
  assert.equal(proposals[0].ambiguousAccount, true);

  assert.equal(proposals[1].merchant, 'A2B Coffee');
  assert.equal(proposals[1].amountMinor, '18000');
  assert.equal(proposals[1].categoryId, 'food');

  assert.equal(proposals[2].amountMinor, '150000');
});

test('evaluateImportRows keeps equal fares as possible_match and flags invalid dates', () => {
  const res = evaluateImportRows(
    [
      { rowId: 'r1', occurredOn: '2027-01-10', merchant: 'Chennai Metro', amountMinor: '6000', kind: 'expense' },
      { rowId: 'r2', occurredOn: '2027-01-10', merchant: 'Chennai Metro', amountMinor: '6000', kind: 'expense' },
      { rowId: 'r3', occurredOn: 'bad-date', merchant: 'Invalid', amountMinor: '100', kind: 'expense' },
    ],
    [
      { id: 'tx-1', occurredOn: '2027-01-10', merchant: 'Chennai Metro', amountMinor: '6000', kind: 'expense', revision: 1 },
    ]
  );
  assert.equal(res[0].status, 'possible_match');
  assert.equal(res[1].status, 'possible_match');
  assert.equal(res[2].status, 'invalid');
  assert.equal(escapeSpreadsheetCell('=CMD()'), "'=CMD()");
});
