import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_SETTINGS, Entry, Settings } from './constants';
import { normalizeEntries } from './logic';

const ENTRIES_KEY = 'money.entries.v1';
const SETTINGS_KEY = 'money.settings.v1';
// ids deleted on the phone whose Google Sheet rows still have to be removed
const DELETED_KEY = 'money.deleted.v1';

export async function loadEntries(): Promise<Entry[]> {
  try {
    const raw = await AsyncStorage.getItem(ENTRIES_KEY);
    return raw ? normalizeEntries(JSON.parse(raw) as Entry[]) : [];
  } catch {
    return [];
  }
}

export async function saveEntries(entries: Entry[]): Promise<void> {
  await AsyncStorage.setItem(ENTRIES_KEY, JSON.stringify(entries));
}

export async function loadSettings(): Promise<Settings> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    return raw ? { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(s: Settings): Promise<void> {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
}

export async function loadDeleted(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(DELETED_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export async function saveDeleted(ids: string[]): Promise<void> {
  await AsyncStorage.setItem(DELETED_KEY, JSON.stringify(ids));
}
