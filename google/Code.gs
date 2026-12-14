// Receives entries from the Kenny Money app and adds them to the "Inbox" sheet.
// 1. Change SECRET_WORD below to any word you like (the same word goes into the app).
// 2. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
// 3. Copy the Web app URL into the app (Settings).

const SECRET_WORD = 'CHANGE-THIS-SECRET-WORD';
const SHEET_NAME = 'Inbox';
const HEADERS = [
  'id', 'date', 'what', 'amount', 'currency', 'paid_from',
  'category', 'type', 'note', 'created_at', 'received_at',
];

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
  return sh;
}

// Used by "Test connection" in the app
function doGet(e) {
  if (!e || !e.parameter || e.parameter.token !== SECRET_WORD) {
    return out_({ ok: false, error: 'Wrong secret word' });
  }
  const sh = sheet_();
  return out_({ ok: true, rows: Math.max(0, sh.getLastRow() - 1) });
}

// Receives new entries. Entries that are already in the sheet (same id) are skipped,
// so a retry after a bad connection never creates duplicates.
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const body = JSON.parse(e.postData.contents);
    if (body.token !== SECRET_WORD) return out_({ ok: false, error: 'Wrong secret word' });

    const entries = Array.isArray(body.entries) ? body.entries : [];
    const sh = sheet_();
    const last = sh.getLastRow();
    const known = {};
    if (last > 1) {
      sh.getRange(2, 1, last - 1, 1).getValues().forEach(function (r) { known[String(r[0])] = true; });
    }

    const now = new Date();
    const rows = [];
    const saved = [];
    entries.forEach(function (en) {
      const id = String(en.id || '');
      if (!id) return;
      saved.push(id);
      if (known[id]) return;
      known[id] = true;
      rows.push([
        id, en.date, en.what, en.amount, en.currency, en.paidFrom,
        en.category, en.type, en.note, en.createdAt, now,
      ]);
    });
    if (rows.length) sh.getRange(last + 1, 1, rows.length, HEADERS.length).setValues(rows);
    return out_({ ok: true, saved: saved });
  } catch (err) {
    return out_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}
