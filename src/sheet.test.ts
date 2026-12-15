// Runs google/Code.gs (doPost and doGet) against a small fake Google Sheet.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

type Cell = unknown;

class FakeSheet {
  rows: Cell[][] = [];
  getLastRow() {
    return this.rows.length;
  }
  appendRow(r: Cell[]) {
    this.rows.push([...r]);
  }
  setFrozenRows() {}
  deleteRow(n: number) {
    this.rows.splice(n - 1, 1);
  }
  cell(r: number, c: number): Cell {
    return this.rows[r - 1]?.[c - 1] ?? '';
  }
  put(r: number, c: number, v: Cell) {
    while (this.rows.length < r) this.rows.push([]);
    const row = this.rows[r - 1];
    while (row.length < c - 1) row.push('');
    row[c - 1] = v;
  }
  getRange(a: number | string, c = 1, nr = 1, nc = 1) {
    if (typeof a === 'string') return { setNumberFormat() {} };   // whole columns like 'A:A'
    const r = a;
    return {
      getValue: () => this.cell(r, c),
      setValue: (v: Cell) => this.put(r, c, v),
      getValues: () =>
        Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => this.cell(r + i, c + j))),
      setValues: (vals: Cell[][]) => vals.forEach((row, i) => row.forEach((v, j) => this.put(r + i, c + j, v))),
      setNumberFormat() {},
    };
  }
}

const sheet = new FakeSheet();
const ctx: Record<string, unknown> = {
  SpreadsheetApp: {
    getActiveSpreadsheet: () => ({ getSheetByName: () => sheet, insertSheet: () => sheet }),
  },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  ContentService: {
    MimeType: { JSON: 'json' },
    createTextOutput: (text: string) => ({ text, setMimeType() { return this; } }),
  },
};
vm.createContext(ctx);
vm.runInContext(readFileSync(join(__dirname, '..', 'google', 'Code.gs'), 'utf8'), ctx);
const SECRET = 'CHANGE-THIS-SECRET-WORD';

function post(body: object): any {
  const res = (ctx.doPost as Function)({ postData: { contents: JSON.stringify({ token: SECRET, ...body }) } });
  return JSON.parse(res.text);
}
const en = (id: string, o: object = {}) => ({
  id, date: '2026-12-14', what: 'Bread', amount: 10, currency: 'SRD', paidFrom: 'Mope', category: 'Food & groceries',
  type: 'Expense', note: '', createdAt: '2026-12-14T10:00:00Z', updatedAt: '2026-12-14T10:00:00Z', ...o,
});
const ids = () => sheet.rows.slice(1).map((r) => r[0]);
const rowFor = (id: string) => sheet.rows.find((r) => r[0] === id)!;

// a sheet made by version 1: 11 columns, a skip mark typed in column L
sheet.rows = [
  ['id', 'date', 'what', 'amount', 'currency', 'paid_from', 'category', 'type', 'note', 'created_at', 'received_at', 'skip'],
  ['old', '2026-12-01', 'Fuel', 300, 'SRD', 'Mope', 'Transport & fuel', 'Expense', '', '2026-12-01T08:00:00Z', 'x', 'y'],
];

// wrong secret word
assert.equal((ctx.doPost as Function)({ postData: { contents: '{"token":"no"}' } }).text.includes('Wrong secret'), true);

// new entries are added, the header gets updated_at, the version is reported
let r = post({ entries: [en('a'), en('b')] });
assert.deepEqual([r.ok, r.scriptVersion, r.saved], [true, 2, ['a', 'b']]);
assert.equal(sheet.rows[0][12], 'updated_at');
assert.deepEqual(ids(), ['old', 'a', 'b']);
assert.equal(rowFor('a')[12], '2026-12-14T10:00:00Z');

// a retry adds nothing
post({ entries: [en('a')] });
assert.deepEqual(ids(), ['old', 'a', 'b']);

// an edit replaces the row, keeps received_at and the skip mark
const receivedAt = rowFor('old')[10];
r = post({ entries: [en('old', { what: 'Diesel', amount: 350, createdAt: '2026-12-01T08:00:00Z', updatedAt: '2026-12-15T09:00:00Z' })] });
assert.deepEqual(r.saved, ['old']);
assert.deepEqual([rowFor('old')[2], rowFor('old')[3], rowFor('old')[10], rowFor('old')[11], rowFor('old')[12]],
  ['Diesel', 350, receivedAt, 'y', '2026-12-15T09:00:00Z']);

// an older copy arriving late never overwrites a newer one
post({ entries: [en('old', { what: 'Fuel', createdAt: '2026-12-01T08:00:00Z', updatedAt: '2026-12-10T00:00:00Z' })] });
assert.equal(rowFor('old')[2], 'Diesel');

// deletes remove rows (also several at once), and unknown ids count as done
r = post({ entries: [en('c')], deleted: ['a', 'old', 'never'] });
assert.deepEqual([r.saved, r.deleted], [['c'], ['a', 'old', 'never']]);
assert.deepEqual(ids(), ['b', 'c']);

// test connection reports the version
const g = JSON.parse((ctx.doGet as Function)({ parameter: { token: SECRET } }).text);
assert.deepEqual([g.ok, g.scriptVersion, g.rows], [true, 2, 2]);

console.log('sheet tests passed');
