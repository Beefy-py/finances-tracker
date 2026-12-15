import { Entry, Settings } from './constants';

export interface SyncResult {
  ok: boolean;
  savedIds: string[];
  /** Deletions the Sheet has handled (row removed, or it was never there). */
  deletedIds: string[];
  /** id -> updatedAt of each entry that was sent, for applySaved. */
  sentVersions: Record<string, string>;
  error?: string;
}

/** google/Code.gs reports this as scriptVersion. Version 2 updates and deletes rows. */
export const SCRIPT_VERSION = 2;
export const SCRIPT_OUTDATED =
  'Edits and deletes wait until the Google script is updated (paste the new Code.gs, deploy a new version).';

async function fetchWithTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function sendEntries(entries: Entry[], deletedIds: string[], settings: Settings): Promise<SyncResult> {
  const fail = (error: string): SyncResult => ({ ok: false, savedIds: [], deletedIds: [], sentVersions: {}, error });
  if (!settings.url || !settings.token) return fail('Sync is not set up yet (Settings)');
  const pending = entries.filter((e) => !e.synced);
  if (pending.length === 0 && deletedIds.length === 0) {
    return { ok: true, savedIds: [], deletedIds: [], sentVersions: {} };
  }
  const sentVersions: Record<string, string> = {};
  for (const e of pending) sentVersions[e.id] = e.updatedAt;
  try {
    const res = await fetchWithTimeout(
      settings.url,
      {
        method: 'POST',
        // text/plain avoids a CORS preflight; Apps Script reads the raw body
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          token: settings.token,
          entries: pending.map(({ synced: _s, ...rest }) => rest),
          deleted: deletedIds,
        }),
      },
      20000,
    );
    const data = (await res.json()) as {
      ok?: boolean;
      saved?: string[];
      deleted?: string[];
      scriptVersion?: number;
      error?: string;
    };
    if (!data.ok) return fail(data.error ?? 'Server said no');
    if ((data.scriptVersion ?? 1) < SCRIPT_VERSION) {
      // An old script adds new entries but skips edits and ignores deletes while saying ok.
      // Count only never-edited entries as saved; edits and deletes keep waiting.
      const fresh = new Set(pending.filter((e) => e.updatedAt === e.createdAt).map((e) => e.id));
      return {
        ok: true,
        savedIds: (data.saved ?? []).filter((id) => fresh.has(id)),
        deletedIds: [],
        sentVersions,
        error: SCRIPT_OUTDATED,
      };
    }
    return { ok: true, savedIds: data.saved ?? [], deletedIds: data.deleted ?? [], sentVersions };
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'Network error');
  }
}

export async function testConnection(settings: Settings): Promise<{ ok: boolean; message: string }> {
  if (!settings.url || !settings.token) return { ok: false, message: 'Fill in both fields first' };
  try {
    const sep = settings.url.includes('?') ? '&' : '?';
    const res = await fetchWithTimeout(
      `${settings.url}${sep}token=${encodeURIComponent(settings.token)}`,
      {},
      15000,
    );
    const data = (await res.json()) as { ok?: boolean; rows?: number; scriptVersion?: number; error?: string };
    if (data.ok && (data.scriptVersion ?? 1) < SCRIPT_VERSION) {
      return { ok: false, message: `Connected, but the Google script is out of date. ${SCRIPT_OUTDATED}` };
    }
    if (data.ok) return { ok: true, message: `Connected. The Google Sheet has ${data.rows ?? 0} entries.` };
    return { ok: false, message: data.error ?? 'The server refused the token' };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not reach the server' };
  }
}
