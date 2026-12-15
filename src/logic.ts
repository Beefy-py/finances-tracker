import { Currency, Entry } from './constants';

export function pad(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

/** Local date as YYYY-MM-DD. */
export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function shiftDate(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d + days);
  return toISODate(date);
}

export function parseAmount(text: string): number | null {
  const cleaned = text.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d*\.?\d+$|^\d+\.$/.test(cleaned)) return null;
  const n = Number(cleaned);
  if (!isFinite(n) || n <= 0) return null;
  return Math.round(n * 100) / 100;
}

export function newId(now: Date = new Date()): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${now.getTime().toString(36)}-${rand}`;
}

export function money(n: number): string {
  const [i, f] = n.toFixed(2).split('.');
  return `${i.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${f}`;
}

/** Sum of Expense entries per currency for entries whose date starts with the prefix. */
export function expenseTotals(
  entries: Entry[],
  datePrefix: string,
): Record<Currency, number> {
  const totals: Record<Currency, number> = { SRD: 0, USD: 0 };
  for (const e of entries) {
    if (e.type === 'Expense' && e.date.startsWith(datePrefix)) {
      totals[e.currency] += e.amount;
    }
  }
  return totals;
}

/** Latest entry with the same text (case-insensitive), used to prefill the form. */
export function lastMatch(entries: Entry[], what: string): Entry | undefined {
  const key = what.trim().toLowerCase();
  if (!key) return undefined;
  let best: Entry | undefined;
  for (const e of entries) {
    if (e.what.trim().toLowerCase() === key) {
      if (!best || e.createdAt > best.createdAt) best = e;
    }
  }
  return best;
}

/** Most recent distinct descriptions, newest first. */
export function recentWhats(entries: Entry[], max: number): string[] {
  const sorted = [...entries].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const e of sorted) {
    const k = e.what.trim().toLowerCase();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(e.what.trim());
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Titles to offer on Add: the most used first (ties: most recent), at most `max`.
 * While typing, only titles that contain the typed text, and never the exact text itself.
 */
export function suggestWhats(entries: Entry[], query: string, max: number): string[] {
  const q = query.trim().toLowerCase();
  const stats = new Map<string, { text: string; count: number; last: string }>();
  for (const e of entries) {
    const text = e.what.trim();
    const k = text.toLowerCase();
    if (!k) continue;
    const s = stats.get(k);
    if (!s) stats.set(k, { text, count: 1, last: e.createdAt });
    else {
      s.count++;
      if (e.createdAt > s.last) { s.last = e.createdAt; s.text = text; }
    }
  }
  return [...stats.entries()]
    .filter(([k]) => !q || (k.includes(q) && k !== q))
    .sort(([, a], [, b]) => b.count - a.count || (a.last < b.last ? 1 : -1))
    .slice(0, max)
    .map(([, s]) => s.text);
}

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(entries: Entry[]): string {
  const head = 'id,date,what,amount,currency,paid_from,category,type,note,created_at,updated_at';
  const rows = entries.map((e) =>
    [e.id, e.date, e.what, e.amount, e.currency, e.paidFrom, e.category, e.type, e.note, e.createdAt, e.updatedAt]
      .map(csvCell)
      .join(','),
  );
  return [head, ...rows].join('\n');
}

/**
 * Marks entries as synced when the server says it has them.
 * With sentVersions (id -> updatedAt that was sent), an entry edited again while the
 * request was on its way stays unsynced, so the newer version goes next time.
 */
export function applySaved(
  entries: Entry[],
  savedIds: string[],
  sentVersions?: Record<string, string>,
): Entry[] {
  const set = new Set(savedIds);
  return entries.map((e) => {
    if (!set.has(e.id)) return e;
    if (sentVersions && sentVersions[e.id] !== e.updatedAt) return e;
    return { ...e, synced: true };
  });
}

/** Fills in fields that entries saved by older app versions do not have. */
export function normalizeEntries(entries: Entry[]): Entry[] {
  return entries.map((e) => (e.updatedAt ? e : { ...e, updatedAt: e.createdAt }));
}

export type EntryFields = Pick<
  Entry,
  'date' | 'what' | 'amount' | 'currency' | 'paidFrom' | 'category' | 'type' | 'note'
>;

/** Replaces the fields of one entry, keeps its id and createdAt, and queues it to sync again. */
export function applyEdit(entries: Entry[], id: string, fields: EntryFields, now: Date = new Date()): Entry[] {
  return entries.map((e) => {
    if (e.id !== id) return e;
    // updatedAt must always move forward, or the Sheet would keep the older copy
    const last = Date.parse(e.updatedAt) || 0;
    const at = new Date(Math.max(now.getTime(), last + 1)).toISOString();
    return { ...e, ...fields, updatedAt: at, synced: false };
  });
}

/** Removes an entry on the phone and remembers its id so its Google Sheet row goes too. */
export function deleteEntry(
  entries: Entry[],
  deleted: string[],
  id: string,
): { entries: Entry[]; deleted: string[] } {
  return {
    entries: entries.filter((e) => e.id !== id),
    deleted: deleted.includes(id) ? deleted : [...deleted, id],
  };
}

/** Forgets the deletions the server has confirmed. */
export function applyDeleted(deleted: string[], confirmed: string[]): string[] {
  const set = new Set(confirmed);
  return deleted.filter((id) => !set.has(id));
}
