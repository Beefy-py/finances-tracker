import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import NetInfo from '@react-native-community/netinfo';
import type * as UpdatesModule from 'expo-updates';

// An app binary built before expo-updates was added has no native module for
// it, and importing it there throws. Load it lazily so those builds still run.
let Updates: typeof UpdatesModule | null = null;
try {
  Updates = require('expo-updates');
} catch {
  Updates = null;
}
import {
  CATEGORIES,
  CURRENCIES,
  Currency,
  DEFAULT_SETTINGS,
  Entry,
  SOURCES,
  Settings,
  TYPES,
} from './src/constants';
import {
  applySaved,
  expenseTotals,
  lastMatch,
  money,
  newId,
  parseAmount,
  recentWhats,
  shiftDate,
  toCsv,
  toISODate,
} from './src/logic';
import { loadEntries, loadSettings, saveEntries, saveSettings } from './src/storage';
import { sendEntries, testConnection } from './src/sync';
import StatsScreen from './src/StatsScreen';

type Tab = 'add' | 'recent' | 'stats' | 'settings';

function makeTheme(dark: boolean) {
  return dark
    ? {
        bg: '#111418',
        card: '#1b2027',
        text: '#f2f4f7',
        sub: '#98a2b3',
        line: '#2c343f',
        accent: '#4c9aff',
        accentText: '#06121f',
        chip: '#242b34',
        good: '#3ecf8e',
        warn: '#f5a524',
        bad: '#ff6b6b',
      }
    : {
        bg: '#f4f6f9',
        card: '#ffffff',
        text: '#101828',
        sub: '#667085',
        line: '#e4e7ec',
        accent: '#1570ef',
        accentText: '#ffffff',
        chip: '#eef1f5',
        good: '#12875a',
        warn: '#b54708',
        bad: '#d92d20',
      };
}
type Theme = ReturnType<typeof makeTheme>;

function Chip(props: { label: string; selected: boolean; onPress: () => void; t: Theme }) {
  const { label, selected, onPress, t } = props;
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.chip,
        { backgroundColor: selected ? t.accent : t.chip, borderColor: selected ? t.accent : t.line },
      ]}
    >
      <Text style={{ color: selected ? t.accentText : t.text, fontSize: 15, fontWeight: selected ? '700' : '500' }}>
        {label}
      </Text>
    </Pressable>
  );
}

function Label({ text, t }: { text: string; t: Theme }) {
  return <Text style={[styles.label, { color: t.sub }]}>{text}</Text>;
}

function dateWord(iso: string, today: string): string {
  if (iso === today) return 'Today';
  if (iso === shiftDate(today, -1)) return 'Yesterday';
  return iso;
}

export default function App() {
  const dark = useColorScheme() === 'dark';
  const t = makeTheme(dark);

  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<Tab>('add');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [toast, setToast] = useState('');

  // form
  const [amountText, setAmountText] = useState('');
  const [currency, setCurrency] = useState<Currency>('SRD');
  const [what, setWhat] = useState('');
  const [paidFrom, setPaidFrom] = useState<string>(DEFAULT_SETTINGS.lastPaidFrom);
  const [category, setCategory] = useState('');
  const [type, setType] = useState<string>('Expense');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(toISODate(new Date()));
  const [showMore, setShowMore] = useState(false);

  // settings form
  const [urlText, setUrlText] = useState('');
  const [tokenText, setTokenText] = useState('');
  const [testMsg, setTestMsg] = useState('');
  const [updateMsg, setUpdateMsg] = useState('');
  const [updateBusy, setUpdateBusy] = useState(false);

  const entriesRef = useRef<Entry[]>([]);
  const settingsRef = useRef<Settings>(DEFAULT_SETTINGS);
  const syncingRef = useRef(false);

  const today = toISODate(new Date());

  const updateEntries = useCallback((next: Entry[]) => {
    entriesRef.current = next;
    setEntries(next);
    saveEntries(next).catch(() => undefined);
  }, []);

  const syncNow = useCallback(async () => {
    if (syncingRef.current) return;
    const s = settingsRef.current;
    if (!s.url || !s.token) return;
    if (!entriesRef.current.some((e) => !e.synced)) return;
    syncingRef.current = true;
    setSyncing(true);
    const res = await sendEntries(entriesRef.current, s);
    if (res.ok) {
      updateEntries(applySaved(entriesRef.current, res.savedIds));
      setSyncError('');
    } else {
      setSyncError(res.error ?? 'Could not sync');
    }
    syncingRef.current = false;
    setSyncing(false);
  }, [updateEntries]);

  // load saved data once
  useEffect(() => {
    (async () => {
      const [e, s] = await Promise.all([loadEntries(), loadSettings()]);
      entriesRef.current = e;
      settingsRef.current = s;
      setEntries(e);
      setSettings(s);
      setUrlText(s.url);
      setTokenText(s.token);
      setPaidFrom(s.lastPaidFrom);
      setLoaded(true);
      syncNow();
    })();
  }, [syncNow]);

  // sync when the app opens, when the network comes back, and every minute
  useEffect(() => {
    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setDate((d) => (d > toISODate(new Date()) ? toISODate(new Date()) : d));
        syncNow();
      }
    });
    const netUnsub = NetInfo.addEventListener((state) => {
      if (state.isConnected) syncNow();
    });
    const timer = setInterval(syncNow, 60000);
    return () => {
      appSub.remove();
      netUnsub();
      clearInterval(timer);
    };
  }, [syncNow]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(''), 2200);
    return () => clearTimeout(id);
  }, [toast]);

  const amount = parseAmount(amountText);
  const canSave = amount !== null && what.trim().length > 0;
  const pending = entries.filter((e) => !e.synced).length;
  const suggestions = useMemo(() => recentWhats(entries, 8), [entries]);
  const todayTotals = useMemo(() => expenseTotals(entries, today), [entries, today]);
  const monthTotals = useMemo(() => expenseTotals(entries, today.slice(0, 7)), [entries, today]);

  function pickSuggestion(text: string) {
    setWhat(text);
    const m = lastMatch(entriesRef.current, text);
    if (m) {
      setPaidFrom(m.paidFrom);
      setCategory(m.category);
      setCurrency(m.currency);
      setType(m.type);
      if (!amountText) setAmountText(String(m.amount));
    }
  }

  function save() {
    if (amount === null || !what.trim()) return;
    const entry: Entry = {
      id: newId(),
      date,
      what: what.trim(),
      amount,
      currency,
      paidFrom,
      category,
      type,
      note: note.trim(),
      createdAt: new Date().toISOString(),
      synced: false,
    };
    updateEntries([entry, ...entriesRef.current]);
    const s = { ...settingsRef.current, lastPaidFrom: paidFrom };
    settingsRef.current = s;
    setSettings(s);
    saveSettings(s).catch(() => undefined);
    setAmountText('');
    setWhat('');
    setCategory('');
    setType('Expense');
    setNote('');
    setShowMore(false);
    setToast(`Saved: ${entry.what}, ${money(entry.amount)} ${entry.currency}`);
    syncNow();
  }

  function removeEntry(e: Entry) {
    const extra = e.synced ? '\n\nIt is already in the Google Sheet, so delete it there too.' : '';
    Alert.alert('Delete this entry?', `${e.what}, ${money(e.amount)} ${e.currency}${extra}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => updateEntries(entriesRef.current.filter((x) => x.id !== e.id)),
      },
    ]);
  }

  async function saveConnection() {
    const s = { ...settingsRef.current, url: urlText.trim(), token: tokenText.trim() };
    settingsRef.current = s;
    setSettings(s);
    await saveSettings(s);
    setTestMsg('Saved.');
    syncNow();
  }

  async function runTest() {
    const s = { ...settingsRef.current, url: urlText.trim(), token: tokenText.trim() };
    setTestMsg('Testing...');
    const r = await testConnection(s);
    setTestMsg(r.message);
  }

  async function checkForUpdate() {
    if (!Updates || !Updates.isEnabled) {
      setUpdateMsg('Updates only work in the installed app, not in a dev build.');
      return;
    }
    setUpdateBusy(true);
    setUpdateMsg('Checking...');
    try {
      const check = await Updates.checkForUpdateAsync();
      if (!check.isAvailable) {
        setUpdateMsg('You have the latest version.');
        return;
      }
      setUpdateMsg('Downloading update...');
      await Updates.fetchUpdateAsync();
      setUpdateMsg('Update downloaded.');
      Alert.alert('Update ready', 'Restart the app now to use the new version? Your entries are kept.', [
        {
          text: 'Later',
          style: 'cancel',
          onPress: () => setUpdateMsg('Update downloaded. It loads the next time you open the app.'),
        },
        { text: 'Restart', onPress: () => Updates?.reloadAsync().catch(() => undefined) },
      ]);
    } catch (err) {
      setUpdateMsg(`Could not check for updates. ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setUpdateBusy(false);
    }
  }

  async function shareEntries(onlyPending: boolean) {
    const list = onlyPending ? entriesRef.current.filter((e) => !e.synced) : entriesRef.current;
    if (list.length === 0) {
      Alert.alert('Nothing to share', onlyPending ? 'Everything is already synced.' : 'No entries yet.');
      return;
    }
    await Share.share({ message: toCsv([...list].reverse()) });
  }

  if (!loaded) {
    return (
      <SafeAreaView style={[styles.fill, { backgroundColor: t.bg }]}>
        <StatusBar style={dark ? 'light' : 'dark'} />
      </SafeAreaView>
    );
  }

  const statusText = syncing
    ? 'Syncing...'
    : pending === 0
      ? settings.url
        ? 'All synced'
        : 'Saved on phone'
      : `${pending} waiting`;
  const statusColor = pending === 0 && !syncing ? t.good : t.warn;

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: t.bg }]}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <View style={styles.header}>
        <Text style={[styles.title, { color: t.text }]}>Money</Text>
        <Pressable onPress={syncNow}>
          <Text style={{ color: statusColor, fontWeight: '700' }}>{statusText}</Text>
        </Pressable>
      </View>
      {syncError && pending > 0 ? (
        <Text style={[styles.errorLine, { color: t.sub }]} numberOfLines={2}>
          Will retry when online. {syncError}
        </Text>
      ) : null}

      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {tab === 'add' && (
          <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
            <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
              <Label text="AMOUNT" t={t} />
              <View style={styles.row}>
                <TextInput
                  value={amountText}
                  onChangeText={setAmountText}
                  placeholder="0.00"
                  placeholderTextColor={t.sub}
                  keyboardType="decimal-pad"
                  style={[styles.amount, { color: t.text }]}
                />
                <View style={styles.currencyBox}>
                  {CURRENCIES.map((c) => (
                    <Chip key={c} label={c} selected={currency === c} onPress={() => setCurrency(c)} t={t} />
                  ))}
                </View>
              </View>

              <Label text="WHAT" t={t} />
              <TextInput
                value={what}
                onChangeText={setWhat}
                placeholder="Bread, fuel, Telesur..."
                placeholderTextColor={t.sub}
                style={[styles.input, { color: t.text, borderColor: t.line, backgroundColor: t.bg }]}
              />
              {suggestions.length > 0 && (
                <View style={styles.wrap}>
                  {suggestions.map((s) => (
                    <Chip key={s} label={s} selected={false} onPress={() => pickSuggestion(s)} t={t} />
                  ))}
                </View>
              )}

              <Label text="PAID FROM" t={t} />
              <View style={styles.wrap}>
                {SOURCES.map((s) => (
                  <Chip key={s} label={s} selected={paidFrom === s} onPress={() => setPaidFrom(s)} t={t} />
                ))}
              </View>

              <Label text="CATEGORY (OPTIONAL)" t={t} />
              <View style={styles.wrap}>
                {CATEGORIES.map((c) => (
                  <Chip
                    key={c}
                    label={c}
                    selected={category === c}
                    onPress={() => setCategory(category === c ? '' : c)}
                    t={t}
                  />
                ))}
              </View>

              <Pressable onPress={() => setShowMore(!showMore)} style={styles.moreBtn}>
                <Text style={{ color: t.accent, fontWeight: '600' }}>
                  {showMore ? 'Hide' : 'More'}: date {dateWord(date, today)}
                  {type !== 'Expense' ? `, ${type}` : ''}
                  {note ? ', note' : ''}
                </Text>
              </Pressable>

              {showMore && (
                <View>
                  <Label text="DATE" t={t} />
                  <View style={styles.dateRow}>
                    <Pressable
                      onPress={() => setDate(shiftDate(date, -1))}
                      style={[styles.dateBtn, { backgroundColor: t.chip, borderColor: t.line }]}
                    >
                      <Text style={[styles.dateArrow, { color: t.text }]}>{'<'}</Text>
                    </Pressable>
                    <Text style={[styles.dateText, { color: t.text }]}>{dateWord(date, today)}</Text>
                    <Pressable
                      disabled={date >= today}
                      onPress={() => setDate(shiftDate(date, 1))}
                      style={[
                        styles.dateBtn,
                        { backgroundColor: t.chip, borderColor: t.line, opacity: date >= today ? 0.4 : 1 },
                      ]}
                    >
                      <Text style={[styles.dateArrow, { color: t.text }]}>{'>'}</Text>
                    </Pressable>
                  </View>
                  {date !== today && <Text style={{ color: t.sub, textAlign: 'center' }}>{date}</Text>}

                  <Label text="TYPE" t={t} />
                  <View style={styles.wrap}>
                    {TYPES.map((x) => (
                      <Chip key={x} label={x} selected={type === x} onPress={() => setType(x)} t={t} />
                    ))}
                  </View>

                  <Label text="NOTE" t={t} />
                  <TextInput
                    value={note}
                    onChangeText={setNote}
                    placeholder="Optional"
                    placeholderTextColor={t.sub}
                    style={[styles.input, { color: t.text, borderColor: t.line, backgroundColor: t.bg }]}
                  />
                </View>
              )}
            </View>

            <Pressable
              disabled={!canSave}
              onPress={save}
              style={[styles.saveBtn, { backgroundColor: t.accent, opacity: canSave ? 1 : 0.35 }]}
            >
              <Text style={{ color: t.accentText, fontSize: 20, fontWeight: '800' }}>Save</Text>
            </Pressable>
            {toast ? <Text style={[styles.toast, { color: t.good }]}>{toast}</Text> : null}

            <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
              <Label text="SPENT TODAY" t={t} />
              <Text style={{ color: t.text, fontSize: 16 }}>
                SRD {money(todayTotals.SRD)}
                {todayTotals.USD > 0 ? `   +   USD ${money(todayTotals.USD)}` : ''}
              </Text>
              <Label text="SPENT THIS MONTH" t={t} />
              <Text style={{ color: t.text, fontSize: 16 }}>
                SRD {money(monthTotals.SRD)}
                {monthTotals.USD > 0 ? `   +   USD ${money(monthTotals.USD)}` : ''}
              </Text>
            </View>
          </ScrollView>
        )}

        {tab === 'recent' && (
          <ScrollView contentContainerStyle={styles.pad}>
            {entries.length === 0 && <Text style={{ color: t.sub }}>No entries yet.</Text>}
            {entries.slice(0, 80).map((e) => (
              <View key={e.id} style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
                <View style={styles.rowBetween}>
                  <Text style={{ color: t.text, fontSize: 16, fontWeight: '700', flexShrink: 1 }}>{e.what}</Text>
                  <Text style={{ color: t.text, fontSize: 16, fontWeight: '700' }}>
                    {money(e.amount)} {e.currency}
                  </Text>
                </View>
                <Text style={{ color: t.sub, marginTop: 2 }}>
                  {e.date} · {e.paidFrom}
                  {e.category ? ` · ${e.category}` : ''}
                  {e.type !== 'Expense' ? ` · ${e.type}` : ''}
                </Text>
                {e.note ? <Text style={{ color: t.sub }}>{e.note}</Text> : null}
                <View style={[styles.rowBetween, { marginTop: 8 }]}>
                  <Text style={{ color: e.synced ? t.good : t.warn, fontWeight: '600' }}>
                    {e.synced ? 'In Google Sheet' : 'Waiting to sync'}
                  </Text>
                  <Pressable onPress={() => removeEntry(e)}>
                    <Text style={{ color: t.bad, fontWeight: '600' }}>Delete</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </ScrollView>
        )}

        {tab === 'stats' && <StatsScreen t={t} settings={settings} pending={pending} />}

        {tab === 'settings' && (
          <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
            <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
              <Text style={{ color: t.text, fontSize: 17, fontWeight: '700' }}>Google Sheet sync</Text>
              <Label text="WEB APP URL" t={t} />
              <TextInput
                value={urlText}
                onChangeText={setUrlText}
                placeholder="https://script.google.com/macros/s/.../exec"
                placeholderTextColor={t.sub}
                autoCapitalize="none"
                autoCorrect={false}
                style={[styles.input, { color: t.text, borderColor: t.line, backgroundColor: t.bg }]}
              />
              <Label text="SECRET WORD" t={t} />
              <TextInput
                value={tokenText}
                onChangeText={setTokenText}
                placeholder="The same word as in the script"
                placeholderTextColor={t.sub}
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
                style={[styles.input, { color: t.text, borderColor: t.line, backgroundColor: t.bg }]}
              />
              <View style={[styles.wrap, { marginTop: 14 }]}>
                <Chip label="Save" selected onPress={saveConnection} t={t} />
                <Chip label="Test connection" selected={false} onPress={runTest} t={t} />
                <Chip label="Sync now" selected={false} onPress={syncNow} t={t} />
              </View>
              {testMsg ? <Text style={{ color: t.sub, marginTop: 10 }}>{testMsg}</Text> : null}
              <Text style={{ color: t.sub, marginTop: 10 }}>
                {pending} entries waiting, {entries.length - pending} synced.
              </Text>
            </View>

            <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
              <Text style={{ color: t.text, fontSize: 17, fontWeight: '700' }}>Backup</Text>
              <Text style={{ color: t.sub, marginTop: 4 }}>
                Share your entries as text (for example to Claude) if sync is not working.
              </Text>
              <View style={[styles.wrap, { marginTop: 12 }]}>
                <Chip label="Share waiting entries" selected={false} onPress={() => shareEntries(true)} t={t} />
                <Chip label="Share all entries" selected={false} onPress={() => shareEntries(false)} t={t} />
              </View>
            </View>
            <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
              <Text style={{ color: t.text, fontSize: 17, fontWeight: '700' }}>App updates</Text>
              <Text style={{ color: t.sub, marginTop: 4 }}>
                {Updates?.isEnabled
                  ? `Version ${Updates.runtimeVersion ?? '?'}, ${
                      Updates.isEmbeddedLaunch || !Updates.createdAt
                        ? 'as installed'
                        : `updated ${toISODate(Updates.createdAt)}`
                    }`
                  : 'Dev build (updates off)'}
              </Text>
              <View style={[styles.wrap, { marginTop: 12 }]}>
                <Chip
                  label={updateBusy ? 'Checking...' : 'Check for updates'}
                  selected={false}
                  onPress={() => {
                    if (!updateBusy) checkForUpdate();
                  }}
                  t={t}
                />
              </View>
              {updateMsg ? <Text style={{ color: t.sub, marginTop: 10 }}>{updateMsg}</Text> : null}
            </View>
          </ScrollView>
        )}
      </KeyboardAvoidingView>

      <View style={[styles.tabs, { backgroundColor: t.card, borderTopColor: t.line }]}>
        {(
          [
            ['add', 'Add'],
            ['recent', 'Recent'],
            ['stats', 'Stats'],
            ['settings', 'Settings'],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <Pressable key={key} onPress={() => setTab(key)} style={styles.tabBtn}>
            <Text style={{ color: tab === key ? t.accent : t.sub, fontWeight: '700', fontSize: 16 }}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: Platform.OS === 'android' ? 38 : 8,
    paddingBottom: 6,
  },
  title: { fontSize: 26, fontWeight: '800' },
  errorLine: { paddingHorizontal: 18, fontSize: 12, marginBottom: 4 },
  pad: { padding: 14, paddingBottom: 30 },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, marginBottom: 14 },
  label: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8, marginTop: 14, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, borderWidth: 1 },
  amount: { flex: 1, fontSize: 40, fontWeight: '800', paddingVertical: 4 },
  currencyBox: { flexDirection: 'row', gap: 8 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 12, fontSize: 17, marginBottom: 8 },
  moreBtn: { paddingVertical: 14 },
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16 },
  dateBtn: { width: 52, height: 48, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  dateArrow: { fontSize: 22, fontWeight: '800' },
  dateText: { fontSize: 20, fontWeight: '700', minWidth: 140, textAlign: 'center' },
  saveBtn: { borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingVertical: 18, marginBottom: 10 },
  toast: { textAlign: 'center', fontWeight: '700', marginBottom: 12 },
  tabs: { flexDirection: 'row', borderTopWidth: 1 },
  tabBtn: { flex: 1, alignItems: 'center', paddingVertical: 14 },
});
