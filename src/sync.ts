import { Entry, Settings } from './constants';

export interface SyncResult {
  ok: boolean;
  savedIds: string[];
  error?: string;
}

async function fetchWithTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function sendEntries(entries: Entry[], settings: Settings): Promise<SyncResult> {
  if (!settings.url || !settings.token) {
    return { ok: false, savedIds: [], error: 'Sync is not set up yet (Settings)' };
  }
  const pending = entries.filter((e) => !e.synced);
  if (pending.length === 0) return { ok: true, savedIds: [] };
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
        }),
      },
      20000,
    );
    const data = (await res.json()) as { ok?: boolean; saved?: string[]; error?: string };
    if (!data.ok) return { ok: false, savedIds: [], error: data.error ?? 'Server said no' };
    return { ok: true, savedIds: data.saved ?? [] };
  } catch (e) {
    return { ok: false, savedIds: [], error: e instanceof Error ? e.message : 'Network error' };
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
    const data = (await res.json()) as { ok?: boolean; rows?: number; error?: string };
    if (data.ok) return { ok: true, message: `Connected. The Google Sheet has ${data.rows ?? 0} entries.` };
    return { ok: false, message: data.error ?? 'The server refused the token' };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not reach the server' };
  }
}
