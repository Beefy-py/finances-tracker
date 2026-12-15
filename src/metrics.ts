import AsyncStorage from '@react-native-async-storage/async-storage';
import { Settings } from './constants';

export interface CategoryAmount {
  name: string;
  amount: number;
}

export interface MonthMetrics {
  month: string; // YYYY-MM
  income: number;
  spent: number;
  categories: CategoryAmount[]; // expenses only, biggest first
}

export interface LendingMetrics {
  owedToMe: number;
  owedToMeToCheck: number;
  iOwe: number;
  iOweToCheck: number;
  people: CategoryAmount[];
  fromApp: number;
  fromAppIOwe: number;
}

export interface CurrencyMetrics {
  months: MonthMetrics[]; // oldest first, current month last
  lending: LendingMetrics;
}

export interface Metrics {
  ok: true;
  version: number;
  generatedAt: string;
  currentMonth: string;
  currencies: string[];
  byCurrency: Record<string, CurrencyMetrics>;
  counted: number;
  inboxCounted: number;
  inboxDuplicates: number;
  notes: string[];
}

const METRICS_KEY = 'money.metrics.v1';

export async function loadCachedMetrics(): Promise<Metrics | null> {
  try {
    const raw = await AsyncStorage.getItem(METRICS_KEY);
    return raw ? (JSON.parse(raw) as Metrics) : null;
  } catch {
    return null;
  }
}

export async function saveCachedMetrics(m: Metrics): Promise<void> {
  await AsyncStorage.setItem(METRICS_KEY, JSON.stringify(m));
}

export async function fetchMetrics(
  settings: Settings,
): Promise<{ ok: true; metrics: Metrics } | { ok: false; error: string }> {
  if (!settings.url || !settings.token) return { ok: false, error: 'Sync is not set up yet (Settings)' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const sep = settings.url.includes('?') ? '&' : '?';
    const res = await fetch(
      `${settings.url}${sep}action=metrics&token=${encodeURIComponent(settings.token)}`,
      { signal: controller.signal },
    );
    const data = (await res.json()) as Partial<Metrics> & { ok?: boolean; error?: string };
    if (!data.ok) return { ok: false, error: data.error ?? 'The server said no' };
    if (!data.byCurrency) {
      return {
        ok: false,
        error: 'The Google script is the old version. Paste the new Code.gs and deploy a new version.',
      };
    }
    return { ok: true, metrics: data as Metrics };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Could not reach the server' };
  } finally {
    clearTimeout(timer);
  }
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12" -> "Dec 2026"; short: "Dec". */
export function monthLabel(ym: string, short = false): string {
  const [y, m] = ym.split('-').map(Number);
  const name = MONTH_NAMES[(m || 1) - 1] ?? ym;
  return short ? name : `${name} ${y}`;
}

/** Change from the previous value, as a sign and amount. */
export function change(now: number, before: number): { diff: number; up: boolean } {
  const diff = Math.round((now - before) * 100) / 100;
  return { diff: Math.abs(diff), up: diff > 0 };
}

/** How long ago an ISO time was, in plain words. */
export function ago(iso: string, now: Date = new Date()): string {
  const ms = now.getTime() - new Date(iso).getTime();
  if (!isFinite(ms)) return '';
  const min = Math.floor(ms / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}
