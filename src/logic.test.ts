import assert from 'node:assert/strict';
import { Entry } from './constants';
import {
  applyDeleted, applyEdit, applySaved, deleteEntry, expenseTotals, normalizeEntries, lastMatch, money, parseAmount, recentWhats, shiftDate, suggestWhats, toCsv, toISODate,
} from './logic';
import { SCRIPT_OUTDATED, sendEntries, testConnection } from './sync';

const mk = (o: Partial<Entry>): Entry => ({
  id: 'x', date: '2026-12-14', what: 'Bread', amount: 10, currency: 'SRD', paidFrom: 'Slingbag (cash)',
  category: 'Food & groceries', type: 'Expense', note: '', createdAt: '2026-12-14T10:00:00Z',
  updatedAt: '2026-12-14T10:00:00Z', synced: false, ...o,
});

// amounts
assert.equal(parseAmount('12.5'), 12.5);
assert.equal(parseAmount('12,50'), 12.5);
assert.equal(parseAmount(' 1 200 '), 1200);
assert.equal(parseAmount('0'), null);
assert.equal(parseAmount('abc'), null);
assert.equal(parseAmount(''), null);
assert.equal(parseAmount('.5'), 0.5);
assert.equal(parseAmount('-3'), null);
assert.equal(money(1234567.891), '1,234,567.89');
assert.equal(money(5), '5.00');

// dates
assert.equal(toISODate(new Date(2026, 0, 5)), '2026-01-05');
assert.equal(shiftDate('2026-03-01', -1), '2026-02-28');
assert.equal(shiftDate('2026-12-31', 1), '2027-01-01');

// totals
const list = [
  mk({ id: 'a', amount: 100 }),
  mk({ id: 'b', amount: 50, currency: 'USD' }),
  mk({ id: 'c', amount: 999, type: 'Income' }),
  mk({ id: 'd', amount: 7, date: '2026-11-30' }),
];
assert.deepEqual(expenseTotals(list, '2026-12-14'), { SRD: 100, USD: 50 });
assert.deepEqual(expenseTotals(list, '2026-12'), { SRD: 100, USD: 50 });
assert.deepEqual(expenseTotals(list, '2026-11'), { SRD: 7, USD: 0 });

// suggestions
const hist = [
  mk({ id: '1', what: 'Bread', createdAt: '2026-12-01T00:00:00Z', amount: 90 }),
  mk({ id: '2', what: 'bread', createdAt: '2026-12-05T00:00:00Z', amount: 95, paidFrom: 'Mope' }),
  mk({ id: '3', what: 'Fuel', createdAt: '2026-12-03T00:00:00Z' }),
];
assert.deepEqual(recentWhats(hist, 5), ['bread', 'Fuel']);
{
  const mk = (what: string, createdAt: string) => ({ what, createdAt }) as any;
  const many = [mk('Bread', '2026-12-01'), mk('fuel', '2026-12-02'), mk('Fuel', '2026-12-03'), mk('Telesur', '2026-12-04'), mk('bread', '2026-12-05'), mk('Bread', '2026-12-06')];
  assert.deepEqual(suggestWhats(many, '', 2), ['Bread', 'Fuel']); // most used first, newest spelling
  assert.deepEqual(suggestWhats(many, 'e', 5), ['Bread', 'Fuel', 'Telesur']);
  assert.deepEqual(suggestWhats(many, 'tel', 5), ['Telesur']);
  assert.deepEqual(suggestWhats(many, 'bread', 5), []); // already typed in full
}
assert.equal(lastMatch(hist, ' BREAD ')?.paidFrom, 'Mope');
assert.equal(lastMatch(hist, 'nothing'), undefined);

// csv
const csv = toCsv([mk({ id: 'q', what: 'Milk, "big"', note: 'a\nb' })]);
assert.ok(csv.startsWith('id,date,what,amount'));
assert.ok(csv.includes('"Milk, ""big"""'));

// applySaved
const after = applySaved([mk({ id: 'a' }), mk({ id: 'b' })], ['b']);
assert.deepEqual(after.map((e) => e.synced), [false, true]);
// an entry edited again while the request was on its way stays unsynced
const raced = applySaved([mk({ id: 'a', updatedAt: '2026-12-14T11:00:00Z' })], ['a'], { a: '2026-12-14T10:00:00Z' });
assert.equal(raced[0].synced, false);

// entries saved before edits existed get updatedAt = createdAt
const old = { ...mk({}) } as Partial<Entry>;
delete old.updatedAt;
assert.equal(normalizeEntries([old as Entry])[0].updatedAt, '2026-12-14T10:00:00Z');

// editing
const edited = applyEdit(
  [mk({ id: 'a', synced: true }), mk({ id: 'b', synced: true })],
  'a',
  { date: '2026-12-13', what: 'Milk', amount: 12, currency: 'USD', paidFrom: 'Mope', category: 'Other', type: 'Expense', note: 'x' },
  new Date('2026-12-15T09:00:00Z'),
);
assert.deepEqual(
  [edited[0].what, edited[0].amount, edited[0].synced, edited[0].updatedAt, edited[0].createdAt, edited[0].id],
  ['Milk', 12, false, '2026-12-15T09:00:00.000Z', '2026-12-14T10:00:00Z', 'a'],
);
assert.equal(edited[1].synced, true);
// a phone clock behind the last change still moves updatedAt forward
const behind = applyEdit([mk({ id: 'a' })], 'a', edited[0], new Date('2026-12-01T00:00:00Z'));
assert.ok(Date.parse(behind[0].updatedAt) > Date.parse('2026-12-14T10:00:00Z'));

// deleting
const d1 = deleteEntry([mk({ id: 'a' }), mk({ id: 'b' })], [], 'a');
assert.deepEqual([d1.entries.map((e) => e.id), d1.deleted], [['b'], ['a']]);
assert.deepEqual(deleteEntry(d1.entries, d1.deleted, 'a').deleted, ['a']);
assert.deepEqual(applyDeleted(['a', 'b'], ['a']), ['b']);

(async () => {
  const settings = { url: 'https://example.test/exec', token: 'tok', lastPaidFrom: '' };
  // not set up
  let r = await sendEntries([mk({})], [], { ...settings, url: '' });
  assert.equal(r.ok, false);
  // nothing to send does not call the network
  (globalThis as any).fetch = async () => { throw new Error('should not be called'); };
  r = await sendEntries([mk({ synced: true })], [], settings);
  assert.equal(r.ok, true);
  // success: only unsynced entries are sent, without the synced flag
  let body: any;
  (globalThis as any).fetch = async (_u: string, init: any) => {
    body = JSON.parse(init.body);
    assert.equal(init.headers['Content-Type'], 'text/plain;charset=utf-8');
    return {
      json: async () => ({ ok: true, scriptVersion: 2, saved: body.entries.map((e: any) => e.id), deleted: body.deleted }),
    };
  };
  r = await sendEntries([mk({ id: 'n1' }), mk({ id: 'n2', synced: true })], ['gone'], settings);
  assert.deepEqual(body.entries.map((e: any) => e.id), ['n1']);
  assert.equal('synced' in body.entries[0], false);
  assert.equal(body.token, 'tok');
  assert.deepEqual(body.deleted, ['gone']);
  assert.deepEqual([r.savedIds, r.deletedIds, r.sentVersions], [['n1'], ['gone'], { n1: '2026-12-14T10:00:00Z' }]);
  // only deletes waiting still syncs
  r = await sendEntries([mk({ synced: true })], ['gone'], settings);
  assert.deepEqual([body.entries, r.deletedIds], [[], ['gone']]);
  // an old script (no scriptVersion): new entries count, edits and deletes keep waiting
  (globalThis as any).fetch = async (_u: string, init: any) => {
    body = JSON.parse(init.body);
    return { json: async () => ({ ok: true, saved: body.entries.map((e: any) => e.id) }) };
  };
  r = await sendEntries([mk({ id: 'new' }), mk({ id: 'ed', updatedAt: '2026-12-15T00:00:00Z' })], ['gone'], settings);
  assert.deepEqual([r.ok, r.savedIds, r.deletedIds, r.error], [true, ['new'], [], SCRIPT_OUTDATED]);
  // bad token
  (globalThis as any).fetch = async () => ({ json: async () => ({ ok: false, error: 'bad token' }) });
  r = await sendEntries([mk({})], [], settings);
  assert.deepEqual([r.ok, r.error], [false, 'bad token']);
  // offline
  (globalThis as any).fetch = async () => { throw new Error('Network request failed'); };
  r = await sendEntries([mk({})], [], settings);
  assert.deepEqual([r.ok, r.error], [false, 'Network request failed']);
  // test connection
  (globalThis as any).fetch = async (u: string) => {
    assert.ok(u.endsWith('?token=tok'));
    return { json: async () => ({ ok: true, scriptVersion: 2, rows: 3 }) };
  };
  let tc = await testConnection(settings);
  assert.equal(tc.ok, true);
  (globalThis as any).fetch = async () => ({ json: async () => ({ ok: true, rows: 3 }) });
  tc = await testConnection(settings);
  assert.equal(tc.ok, false);
  console.log('all tests passed');
})();
