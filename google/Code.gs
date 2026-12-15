
const SECRET_WORD = 'CHANGE-THIS-SECRET-WORD';
const SHEET_NAME = 'Inbox';
// The app reads this. Version 2 updates edited rows and removes deleted ones;
// with an older script the app keeps edits and deletes waiting on the phone.
const SCRIPT_VERSION = 2;
const HEADERS = [
  'id', 'date', 'what', 'amount', 'currency', 'paid_from',
  'category', 'type', 'note', 'created_at', 'received_at',
];
// Column L is the skip marker, typed by hand; this script never writes it.
const UPDATED_COL = 13;  // column M: when the entry was last changed on the phone

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) sh = ss.insertSheet(SHEET_NAME);
  if (sh.getLastRow() === 0) {
    sh.appendRow(HEADERS);
    sh.setFrozenRows(1);
    sh.getRange('A:A').setNumberFormat('@');   // ids stay text
    sh.getRange('C:C').setNumberFormat('@');   // "what" stays text
    sh.getRange('I:I').setNumberFormat('@');   // notes stay text
    sh.getRange('B:B').setNumberFormat('yyyy-mm-dd');
  }
  // sheets made by the first version of this script have no updated_at column yet
  if (sh.getRange(1, UPDATED_COL).getValue() !== 'updated_at') {
    sh.getRange(1, UPDATED_COL).setValue('updated_at');
    sh.getRange('M:M').setNumberFormat('@');
  }
  return sh;
}

// "Test connection" in the app, and ?action=metrics for the Stats screen
function doGet(e) {
  if (!e || !e.parameter || e.parameter.token !== SECRET_WORD) {
    return out_({ ok: false, error: 'Wrong secret word' });
  }
  if (e.parameter.action === 'metrics') {
    try {
      return out_(readMetrics_());
    } catch (err) {
      return out_({ ok: false, error: String(err) });
    }
  }
  const sh = sheet_();
  return out_({ ok: true, scriptVersion: SCRIPT_VERSION, rows: Math.max(0, sh.getLastRow() - 1) });
}

// ---------- metrics (read only: nothing in the spreadsheet is changed) ----------

const METRIC_MONTHS = 12;
const METRIC_CURRENCIES = ['SRD', 'USD'];

function tabValues_(ss, name) {
  const sh = ss.getSheetByName(name);
  if (!sh || sh.getLastRow() < 1 || sh.getLastColumn() < 1) return [];
  return sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues();
}

function readMetrics_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tz = ss.getSpreadsheetTimeZone();
  return buildMetrics_({
    transactions: tabValues_(ss, 'Transactions'),
    inbox: tabValues_(ss, SHEET_NAME),
    lending: tabValues_(ss, 'Lend & Borrow'),
  }, tz, new Date());
}

function metricMonth_(value, tz) {
  if (Object.prototype.toString.call(value) === '[object Date]') {
    if (isNaN(value.getTime())) return '';
    return tz ? Utilities.formatDate(value, tz, 'yyyy-MM') :
      value.getFullYear() + '-' + ('0' + (value.getMonth() + 1)).slice(-2);
  }
  const m = String(value || '').trim().match(/^(\d{4})-(\d{1,2})/);
  return m ? m[1] + '-' + ('0' + m[2]).slice(-2) : '';
}

function metricDay_(value, tz) {
  if (Object.prototype.toString.call(value) === '[object Date]') {
    if (isNaN(value.getTime())) return '';
    return tz ? Utilities.formatDate(value, tz, 'yyyy-MM-dd') :
      value.getFullYear() + '-' + ('0' + (value.getMonth() + 1)).slice(-2) + '-' + ('0' + value.getDate()).slice(-2);
  }
  const m = String(value || '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  return m ? m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) : '';
}

function metricNumber_(value) {
  if (typeof value === 'number') return value;
  const n = parseFloat(String(value || '').replace(/,/g, ''));
  return isNaN(n) ? NaN : n;
}

function round2_(n) {
  return Math.round(n * 100) / 100;
}

// Finds the header row (the first row that has every name) and returns the column of each name.
function findHeader_(values, names) {
  for (let r = 0; r < Math.min(values.length, 15); r++) {
    const row = values[r].map(function (v) { return String(v).trim().toLowerCase(); });
    const cols = {};
    let all = true;
    names.forEach(function (n) {
      const i = row.indexOf(n.toLowerCase());
      if (i === -1) all = false;
      cols[n] = i;
    });
    if (all) return { row: r, cols: cols };
  }
  return null;
}

function lastMonths_(now, tz, count) {
  const cur = metricMonth_(now, tz).split('-').map(Number);
  const list = [];
  for (let i = count - 1; i >= 0; i--) {
    let y = cur[0], m = cur[1] - i;
    while (m < 1) { m += 12; y--; }
    list.push(y + '-' + ('0' + m).slice(-2));
  }
  return list;   // oldest first, current month last
}

// Pure logic (no Google services except date formatting), tested in Node.
// tabs: raw values (with headers) of Transactions, Inbox and Lend & Borrow.
function buildMetrics_(tabs, tz, now) {
  const months = lastMonths_(now, tz, METRIC_MONTHS);
  const inRange = {};
  months.forEach(function (m) { inRange[m] = true; });

  const totals = {};      // currency -> month -> { income, spent }
  const cats = {};        // currency -> month -> category -> amount
  const appLending = {};  // currency -> { lent, repaidToMe, borrowed, repaidByMe }
  const seen = {};        // day|currency|amount|what of Transactions rows
  const notes = [];
  let counted = 0;

  function add(source, day, month, what, category, type, amount, currency) {
    if (type === 'Lent' || type === 'Repaid to me' || type === 'Borrowed' || type === 'Repaid by me') {
      if (source !== 'inbox') return;   // the Lend & Borrow tab is the record for older lending
      const l = appLending[currency] || (appLending[currency] = { lent: 0, repaidToMe: 0, borrowed: 0, repaidByMe: 0 });
      if (type === 'Lent') l.lent += amount;
      else if (type === 'Repaid to me') l.repaidToMe += amount;
      else if (type === 'Borrowed') l.borrowed += amount;
      else l.repaidByMe += amount;
      return;
    }
    if (type !== 'Expense' && type !== 'Income') return;   // e.g. Business investment
    if (!inRange[month]) return;
    counted++;
    const byMonth = totals[currency] || (totals[currency] = {});
    const t = byMonth[month] || (byMonth[month] = { income: 0, spent: 0 });
    if (type === 'Income') { t.income += amount; return; }
    t.spent += amount;
    const cm = (cats[currency] || (cats[currency] = {}));
    const c = cm[month] || (cm[month] = {});
    const name = category || 'No category';
    c[name] = (c[name] || 0) + amount;
  }

  const tx = tabs.transactions || [];
  const th = findHeader_(tx, ['Date', 'Description', 'Category', 'Type', 'Amount', 'Currency']);
  if (!th) notes.push('Transactions tab: header row not found');
  else {
    const c = th.cols;
    for (let r = th.row + 1; r < tx.length; r++) {
      const row = tx[r];
      const day = metricDay_(row[c.Date], tz);
      const amount = metricNumber_(row[c.Amount]);
      const currency = String(row[c.Currency] || '').trim().toUpperCase();
      if (!day && (row[c.Amount] === '' || row[c.Amount] === null)) continue;   // blank row
      if (!day || isNaN(amount) || !currency) continue;
      const what = String(row[c.Description] || '').trim();
      seen[[day, currency, round2_(amount), what.toLowerCase()].join('|')] = true;
      add('transactions', day, day.slice(0, 7), what, String(row[c.Category] || '').trim(),
        String(row[c.Type] || '').trim(), amount, currency);
    }
  }

  // Inbox: entries from the app. Skipped when marked in column L, or when the same entry
  // (date, currency, amount, description) was already copied into Transactions.
  const ib = tabs.inbox || [];
  let inboxCounted = 0, inboxDuplicates = 0;
  for (let r = 1; r < ib.length; r++) {
    const row = ib[r];
    if (!row[0] && !row[1] && !row[3]) continue;
    if (String(row[11] || '').trim() !== '') continue;
    const day = metricDay_(row[1], tz);
    const amount = metricNumber_(row[3]);
    const currency = String(row[4] || '').trim().toUpperCase();
    if (!day || isNaN(amount) || !currency) continue;
    const what = String(row[2] || '').trim();
    if (seen[[day, currency, round2_(amount), what.toLowerCase()].join('|')]) { inboxDuplicates++; continue; }
    inboxCounted++;
    add('inbox', day, day.slice(0, 7), what, String(row[6] || '').trim(), String(row[7] || '').trim(), amount, currency);
  }

  // Lend & Borrow tab: Open = confirmed, Check = still to confirm.
  const lb = tabs.lending || [];
  const lending = {};
  const lh = findHeader_(lb, ['Person', 'Direction', 'Amount', 'Currency', 'Paid back', 'Status']);
  if (lb.length && !lh) notes.push('Lend & Borrow tab: header row not found');
  if (lh) {
    const c = lh.cols;
    for (let r = lh.row + 1; r < lb.length; r++) {
      const row = lb[r];
      const amount = metricNumber_(row[c.Amount]);
      const currency = String(row[c.Currency] || '').trim().toUpperCase();
      if (isNaN(amount) || !currency) continue;
      const back = metricNumber_(row[c['Paid back']]);
      const open = amount - (isNaN(back) ? 0 : back);
      const status = String(row[c.Status] || '').trim().toLowerCase();
      const dir = String(row[c.Direction] || '').trim().toLowerCase();
      const l = lending[currency] || (lending[currency] = { owedToMe: 0, owedToMeToCheck: 0, iOwe: 0, iOweToCheck: 0, people: {} });
      if (status !== 'open' && status !== 'check') continue;
      if (dir === 'i lent') {
        if (status === 'open') {
          l.owedToMe += open;
          const p = String(row[c.Person] || '').trim() || 'Someone';
          l.people[p] = (l.people[p] || 0) + open;
        } else l.owedToMeToCheck += open;
      } else if (dir === 'i borrowed') {
        if (status === 'open') l.iOwe += open; else l.iOweToCheck += open;
      }
    }
  }

  const curSet = {};
  METRIC_CURRENCIES.forEach(function (c) { curSet[c] = true; });
  [totals, lending, appLending].forEach(function (o) { Object.keys(o).forEach(function (c) { curSet[c] = true; }); });
  const currencies = Object.keys(curSet).sort(function (a, b) {
    const ia = METRIC_CURRENCIES.indexOf(a), ib2 = METRIC_CURRENCIES.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib2 === -1 ? 99 : ib2) || (a < b ? -1 : a > b ? 1 : 0);
  });

  const byCurrency = {};
  currencies.forEach(function (cur) {
    const tm = totals[cur] || {};
    const cm = cats[cur] || {};
    const l = lending[cur] || { owedToMe: 0, owedToMeToCheck: 0, iOwe: 0, iOweToCheck: 0, people: {} };
    const a = appLending[cur] || { lent: 0, repaidToMe: 0, borrowed: 0, repaidByMe: 0 };
    byCurrency[cur] = {
      months: months.map(function (m) {
        const t = tm[m] || { income: 0, spent: 0 };
        const c = cm[m] || {};
        return {
          month: m,
          income: round2_(t.income),
          spent: round2_(t.spent),
          categories: Object.keys(c).map(function (name) { return { name: name, amount: round2_(c[name]) }; })
            .sort(function (x, y) { return y.amount - x.amount; }),
        };
      }),
      lending: {
        owedToMe: round2_(l.owedToMe),
        owedToMeToCheck: round2_(l.owedToMeToCheck),
        iOwe: round2_(l.iOwe),
        iOweToCheck: round2_(l.iOweToCheck),
        people: Object.keys(l.people).map(function (p) { return { name: p, amount: round2_(l.people[p]) }; })
          .filter(function (p) { return Math.abs(p.amount) >= 0.005; })
          .sort(function (x, y) { return y.amount - x.amount; }),
        // Lending typed in the app (Inbox) that is not in the Lend & Borrow tab yet
        fromApp: round2_(a.lent - a.repaidToMe),
        fromAppIOwe: round2_(a.borrowed - a.repaidByMe),
      },
    };
  });

  return {
    ok: true,
    version: 1,
    generatedAt: now.toISOString(),
    currentMonth: months[months.length - 1],
    currencies: currencies,
    byCurrency: byCurrency,
    counted: counted,
    inboxCounted: inboxCounted,
    inboxDuplicates: inboxDuplicates,
    notes: notes,
  };
}

function time_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return v.getTime();
  const t = new Date(String(v || '')).getTime();
  return isNaN(t) ? 0 : t;
}

function entryRow_(en, receivedAt) {
  return [
    String(en.id), en.date, en.what, en.amount, en.currency, en.paidFrom,
    en.category, en.type, en.note, en.createdAt, receivedAt,
  ];
}

// Receives new and edited entries, plus the ids of entries deleted on the phone.
// Everything is matched by entry id, so a retry after a bad connection never creates
// duplicates, and an older copy of an entry never overwrites a newer one (updated_at decides).
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const body = JSON.parse(e.postData.contents);
    if (body.token !== SECRET_WORD) return out_({ ok: false, error: 'Wrong secret word' });

    const entries = Array.isArray(body.entries) ? body.entries : [];
    const deleted = Array.isArray(body.deleted) ? body.deleted.map(String) : [];
    const sh = sheet_();
    const last = sh.getLastRow();
    const rowOf = {};      // id -> sheet row number (0 = added in this request)
    const updatedOf = {};  // id -> time of the copy in the sheet
    if (last > 1) {
      sh.getRange(2, 1, last - 1, UPDATED_COL).getValues().forEach(function (r, i) {
        const id = String(r[0]);
        if (!id) return;
        rowOf[id] = i + 2;
        updatedOf[id] = time_(r[UPDATED_COL - 1] || r[9]);   // rows from version 1 have only created_at
      });
    }

    const now = new Date();
    const rows = [];
    const saved = [];
    entries.forEach(function (en) {
      const id = String(en.id || '');
      if (!id) return;
      saved.push(id);
      const updatedAt = en.updatedAt || en.createdAt || '';
      if (rowOf[id] === 0) return;   // twice in one request
      if (rowOf[id]) {
        const incoming = time_(updatedAt);
        if (incoming <= updatedOf[id]) return;   // same or older copy: nothing to change
        const r = rowOf[id];
        const receivedAt = sh.getRange(r, 11).getValue() || now;
        sh.getRange(r, 1, 1, HEADERS.length).setValues([entryRow_(en, receivedAt)]);   // A..K; L untouched
        sh.getRange(r, UPDATED_COL).setValue(updatedAt);
        updatedOf[id] = incoming;
        return;
      }
      rowOf[id] = 0;
      rows.push(entryRow_(en, now).concat(['', updatedAt]));
    });
    if (rows.length) sh.getRange(last + 1, 1, rows.length, UPDATED_COL).setValues(rows);

    // Remove deleted entries, bottom row first so the row numbers above stay right.
    const toRemove = [];
    deleted.forEach(function (id) { if (rowOf[id]) toRemove.push(rowOf[id]); });
    toRemove.sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });

    // A delete of an id the sheet never had counts as done too, so the app can forget it.
    return out_({ ok: true, scriptVersion: SCRIPT_VERSION, saved: saved, deleted: deleted });
  } catch (err) {
    return out_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}
