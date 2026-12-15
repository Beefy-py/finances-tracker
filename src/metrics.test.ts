import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { ago, change, monthLabel } from './metrics';

// Load the Apps Script into a sandbox; buildMetrics_ only needs Utilities when a time zone is given.
const ctx: Record<string, unknown> = {};
vm.createContext(ctx);
vm.runInContext(readFileSync(join(__dirname, '..', 'google', 'Code.gs'), 'utf8'), ctx);
const build = ctx.buildMetrics_ as (tabs: unknown, tz: string, now: Date) => unknown;
// JSON round trip, as over HTTP (also drops the sandbox's own Array prototype)
const buildMetrics = (tabs: unknown, tz: string, now: Date): any => JSON.parse(JSON.stringify(build(tabs, tz, now)));

const transactions = [
  ['Date', 'Description', 'Category', 'Type', 'Amount', 'Currency', 'Rate', 'Amount in SRD', 'Source', 'Note', 'Paid from'],
  ['2026-11-03', 'Groceries', 'Food & groceries', 'Expense', 300, 'SRD'],
  ['2026-11-25', 'Salary', 'Salary', 'Income', '37,500.00', 'SRD'],
  [new Date(2026, 11, 2), 'Water', 'Water', 'Expense', 120, 'SRD'],
  ['2026-12-05', 'Steam', 'Entertainment & tech', 'Expense', 5.21, 'USD'],
  ['2026-12-06', 'Poultry plot', 'Other', 'Business investment', 61000, 'SRD'],
  ['2026-12-07', 'Loan', 'Lending', 'Lent', 500, 'SRD'],
  ['2025-06-01', 'Too old', 'Other', 'Expense', 999, 'SRD'],
  ['', '', '', '', '', ''],
];
const inbox = [
  ['id', 'date', 'what', 'amount', 'currency', 'paid_from', 'category', 'type', 'note', 'created_at', 'received_at'],
  ['a1', '2026-12-10', 'Bread', 25, 'SRD', 'Slingbag (cash)', 'Food & groceries', 'Expense', '', '', ''],
  ['a2', '2026-12-02', 'water', 120, 'SRD', 'Mope', 'Water', 'Expense', '', '', ''], // copied into Transactions
  ['a3', '2026-12-11', 'To Angelo', 200, 'SRD', 'Mope', 'Lending', 'Lent', '', '', ''],
  ['a4', '2026-12-12', 'Skipped', 50, 'SRD', 'Mope', '', 'Expense', '', '', '', 'x'],
  ['a5', '2026-12-12', 'Fuel', 400, 'SRD', 'Mope', '', 'Expense', '', '', ''],
];
const lending = [
  ['Owed to me (SRD)', 58473.78],
  ['I owe (SRD)', 0],
  [],
  [],
  ['Date', 'Person', 'Direction', 'What', 'Amount', 'Currency', 'Paid back', 'Still open (SRD)', 'Status', 'Note'],
  ['2025-01-10', 'Elvira', 'I borrowed', 'Bus card', 100, 'SRD', '', 100, 'Check', ''],
  ['2025-01-21', 'A Cerson', 'I lent', 'USDT', 104, 'USD', 104, 0, 'Repaid', ''],
  ['2025-02-04', 'Tante Helga', 'I lent', 'Make-up', 60.29, 'USD', '', 2252, 'Check', ''],
  ['2024-12-15', 'Angelo', 'I lent', 'Loan', 41760, 'SRD', '', 41760, 'Open', ''],
  ['2026-09-13', 'Elvira', 'I lent', 'Loan', 29000, 'SRD', 20000, 9000, 'Open', ''],
  ['2026-09-14', 'Elvira', 'I lent', 'Gift', 50, 'SRD', '', 50, 'Gift', ''],
];

const m = buildMetrics({ transactions, inbox, lending }, '', new Date(2026, 11, 15));
assert.equal(m.ok, true);
assert.equal(m.currentMonth, '2026-12');
assert.deepEqual(m.currencies, ['SRD', 'USD']);

const srd = m.byCurrency.SRD;
assert.equal(srd.months.length, 12);
assert.equal(srd.months[0].month, '2026-01');
const dec = srd.months[11];
const nov = srd.months[10];
assert.equal(nov.income, 37500);
assert.equal(nov.spent, 300);
// 120 water (Transactions) + 25 bread + 400 fuel; the copied water and the skipped row are not counted again
assert.equal(dec.spent, 545);
assert.equal(dec.income, 0);
assert.deepEqual(dec.categories[0], { name: 'No category', amount: 400 });
assert.equal(m.inboxDuplicates, 1);
assert.equal(m.inboxCounted, 3);
assert.equal(m.byCurrency.USD.months[11].spent, 5.21);

// lending: Open rows are confirmed, Check rows are "to check", Repaid and Gift are left out
assert.equal(srd.lending.owedToMe, 50760);
assert.deepEqual(srd.lending.people, [{ name: 'Angelo', amount: 41760 }, { name: 'Elvira', amount: 9000 }]);
assert.equal(srd.lending.iOwe, 0);
assert.equal(srd.lending.iOweToCheck, 100);
assert.equal(srd.lending.fromApp, 200); // only the Inbox "Lent", not the one already in Transactions
assert.equal(m.byCurrency.USD.lending.owedToMe, 0);
assert.equal(m.byCurrency.USD.lending.owedToMeToCheck, 60.29);

// missing tabs do not crash
const empty = buildMetrics({ transactions: [], inbox: [], lending: [] }, '', new Date(2026, 0, 31));
assert.equal(empty.currentMonth, '2026-01');
assert.equal(empty.byCurrency.SRD.months[0].month, '2025-02');
assert.equal(empty.notes.length, 1);

// app helpers
assert.equal(monthLabel('2026-12'), 'Dec 2026');
assert.equal(monthLabel('2026-01', true), 'Jan');
assert.deepEqual(change(100, 150), { diff: 50, up: false });
assert.deepEqual(change(200.5, 100), { diff: 100.5, up: true });
const now = new Date('2026-12-15T12:00:00Z');
assert.equal(ago('2026-12-15T11:59:40Z', now), 'just now');
assert.equal(ago('2026-12-15T11:30:00Z', now), '30 min ago');
assert.equal(ago('2026-12-14T10:00:00Z', now), 'yesterday');

console.log('metrics tests passed');
