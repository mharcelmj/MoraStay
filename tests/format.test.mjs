import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCsv,
  escapeCsvCell,
  formatCurrency,
  getDefaultDueDateForMonth,
  getTodayIsoDate,
} from '../src/lib/format.ts';

test('escapeCsvCell escapes commas, quotes, and newlines per RFC 4180', () => {
  assert.equal(escapeCsvCell('Room 101'), 'Room 101');
  assert.equal(escapeCsvCell('Dela Cruz, Juan'), '"Dela Cruz, Juan"');
  assert.equal(escapeCsvCell('He said "Paid"'), '"He said ""Paid"""');
  assert.equal(escapeCsvCell('Line 1\nLine 2'), '"Line 1\nLine 2"');
  assert.equal(escapeCsvCell(null), '');
  assert.equal(escapeCsvCell(undefined), '');
});

test('buildCsv outputs CRLF-delimited header and rows', () => {
  const csv = buildCsv(
    ['Room', 'Tenant', 'Total'],
    [['Room 101', 'Morales, Jean', '6850.00']]
  );
  assert.equal(csv, 'Room,Tenant,Total\r\nRoom 101,"Morales, Jean",6850.00');
});

test('getDefaultDueDateForMonth never returns a date earlier than today', () => {
  const today = getTodayIsoDate();
  assert.match(today, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(getDefaultDueDateForMonth('2020-01'), today);
  assert.equal(getDefaultDueDateForMonth('2099-05'), '2099-05-28');
});

test('formatCurrency formats PHP amounts with two decimals', () => {
  const formatted = formatCurrency(6850);
  assert.match(formatted, /6,850\.00/);
});
