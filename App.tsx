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
import { makeTheme, lift } from './src/theme';
import { Button, Card, Chip, Hero, HeroPill, Label, Segmented } from './src/ui';

type Tab = 'add' | 'recent' | 'stats' | 'settings';

// Types that bring money in get a "+" in the list; the rest a "-".
const MONEY_IN = new Set(['Income', 'Repaid to me', 'Borrowed']);

function greeting(d: Date): string {
  const h = d.getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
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
  const inputStyle = [styles.input, { color: t.text, backgroundColor: t.raised, borderColor: t.line }];

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: t.bg }]}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <View style={styles.header}>
        <View>
          <Text style={{ color: t.sub, fontSize: 14 }}>{greeting(new Date())}</Text>
          <Text style={[styles.title, { color: t.text }]}>Money</Text>
        </View>
        <Pressable onPress={syncNow} style={[styles.statusPill, { backgroundColor: t.card }, lift(t)]}>
          <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
          <Text style={{ color: t.text, fontWeight: '700', fontSize: 13 }}>{statusText}</Text>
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
            <Hero t={t}>
              <Text style={styles.heroLabel}>Spent this month</Text>
              <Text style={styles.heroAmount} numberOfLines={1} adjustsFontSizeToFit>
                SRD {money(monthTotals.SRD)}
              </Text>
              <View style={styles.heroPills}>
                <HeroPill>Today SRD {money(todayTotals.SRD)}</HeroPill>
                {monthTotals.USD > 0 ? <HeroPill>USD {money(monthTotals.USD)} this month</HeroPill> : null}
                {todayTotals.USD > 0 ? <HeroPill>Today USD {money(todayTotals.USD)}</HeroPill> : null}
              </View>
            </Hero>

            <Card t={t}>
              <View style={styles.rowBetween}>
                <Text style={{ color: t.sub, fontSize: 13, fontWeight: '600' }}>Amount</Text>
                <Segmented options={CURRENCIES} value={currency} onChange={setCurrency} t={t} style={{ width: 132 }} />
              </View>
              <TextInput
                value={amountText}
                onChangeText={setAmountText}
                placeholder="0.00"
                placeholderTextColor={t.sub}
                keyboardType="decimal-pad"
                style={[styles.amount, { color: t.text }]}
              />

              <Label text="What" t={t} />
              <TextInput
                value={what}
                onChangeText={setWhat}
                placeholder="Bread, fuel, Telesur..."
                placeholderTextColor={t.sub}
                style={inputStyle}
              />
              {suggestions.length > 0 && (
                <View style={[styles.wrap, { marginTop: 10 }]}>
                  {suggestions.map((s) => (
                    <Chip key={s} label={s} selected={false} onPress={() => pickSuggestion(s)} t={t} />
                  ))}
                </View>
              )}

              <Label text="Paid from" t={t} />
              <View style={styles.wrap}>
                {SOURCES.map((s) => (
                  <Chip key={s} label={s} selected={paidFrom === s} onPress={() => setPaidFrom(s)} t={t} />
                ))}
              </View>

              <Label text="Category (optional)" t={t} />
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

              <Pressable
                onPress={() => setShowMore(!showMore)}
                style={[styles.moreBtn, { backgroundColor: t.raised, borderColor: t.line }]}
              >
                <Text style={{ color: t.text, fontWeight: '600', flexShrink: 1 }}>
                  {dateWord(date, today)}
                  {type !== 'Expense' ? ` · ${type}` : ''}
                  {note ? ' · note' : ''}
                </Text>
                <Text style={{ color: t.accentInk, fontWeight: '700' }}>{showMore ? 'Hide' : 'Date, type, note'}</Text>
              </Pressable>

              {showMore && (
                <View>
                  <Label text="Date" t={t} />
                  <View style={styles.dateRow}>
                    <Pressable onPress={() => setDate(shiftDate(date, -1))} style={[styles.dateBtn, { backgroundColor: t.chip }]}>
                      <Text style={[styles.dateArrow, { color: t.text }]}>{'<'}</Text>
                    </Pressable>
                    <Text style={[styles.dateText, { color: t.text }]}>{dateWord(date, today)}</Text>
                    <Pressable
                      disabled={date >= today}
                      onPress={() => setDate(shiftDate(date, 1))}
                      style={[styles.dateBtn, { backgroundColor: t.chip, opacity: date >= today ? 0.35 : 1 }]}
                    >
                      <Text style={[styles.dateArrow, { color: t.text }]}>{'>'}</Text>
                    </Pressable>
                  </View>
                  {date !== today && <Text style={{ color: t.sub, textAlign: 'center', marginTop: 4 }}>{date}</Text>}

                  <Label text="Type" t={t} />
                  <View style={styles.wrap}>
                    {TYPES.map((x) => (
                      <Chip key={x} label={x} selected={type === x} onPress={() => setType(x)} t={t} />
                    ))}
                  </View>

                  <Label text="Note" t={t} />
                  <TextInput
                    value={note}
                    onChangeText={setNote}
                    placeholder="Optional"
                    placeholderTextColor={t.sub}
                    style={inputStyle}
                  />
                </View>
              )}
            </Card>

            <Pressable
              disabled={!canSave}
              onPress={save}
              style={({ pressed }) => [
                styles.saveBtn,
                { backgroundColor: t.accent, opacity: !canSave ? 0.35 : pressed ? 0.85 : 1 },
                canSave && lift(t, 2),
              ]}
            >
              <Text style={{ color: t.onAccent, fontSize: 19, fontWeight: '800' }}>Save</Text>
            </Pressable>
            {toast ? (
              <View style={[styles.toast, { backgroundColor: t.accentSoft }]}>
                <Text style={{ color: t.accentInk, fontWeight: '700', textAlign: 'center' }}>{toast}</Text>
              </View>
            ) : null}
          </ScrollView>
        )}

        {tab === 'recent' && (
          <ScrollView contentContainerStyle={styles.pad}>
            <Text style={[styles.sectionTitle, { color: t.text }]}>Recent entries</Text>
            {entries.length === 0 && <Text style={{ color: t.sub }}>No entries yet.</Text>}
            {entries.slice(0, 80).map((e) => {
              const into = MONEY_IN.has(e.type);
              return (
                <View key={e.id} style={[styles.txRow, { backgroundColor: t.card, borderColor: t.dark ? t.line : t.card }, lift(t)]}>
                  <View style={[styles.avatar, { backgroundColor: into ? t.accentSoft : t.chip }]}>
                    <Text style={{ color: into ? t.accentInk : t.text, fontWeight: '800', fontSize: 17 }}>
                      {e.what.trim().charAt(0).toUpperCase() || '?'}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={styles.rowBetween}>
                      <Text style={{ color: t.text, fontSize: 16, fontWeight: '700', flexShrink: 1 }} numberOfLines={1}>
                        {e.what}
                      </Text>
                      <Text style={{ color: into ? t.good : t.text, fontSize: 16, fontWeight: '800' }}>
                        {into ? '+' : '-'}
                        {money(e.amount)} {e.currency}
                      </Text>
                    </View>
                    <Text style={{ color: t.sub, marginTop: 2, fontSize: 13 }}>
                      {dateWord(e.date, today)} · {e.paidFrom}
                      {e.category ? ` · ${e.category}` : ''}
                      {e.type !== 'Expense' ? ` · ${e.type}` : ''}
                    </Text>
                    {e.note ? <Text style={{ color: t.sub, fontSize: 13 }}>{e.note}</Text> : null}
                    <View style={[styles.rowBetween, { marginTop: 8 }]}>
                      <View style={styles.row}>
                        <View style={[styles.statusDot, { backgroundColor: e.synced ? t.good : t.warn }]} />
                        <Text style={{ color: t.sub, fontSize: 13 }}>{e.synced ? 'In Google Sheet' : 'Waiting to sync'}</Text>
                      </View>
                      <Pressable onPress={() => removeEntry(e)} hitSlop={10}>
                        <Text style={{ color: t.bad, fontWeight: '600', fontSize: 13 }}>Delete</Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              );
            })}
          </ScrollView>
        )}

        {tab === 'stats' && <StatsScreen t={t} settings={settings} pending={pending} />}

        {tab === 'settings' && (
          <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
            <Card t={t}>
              <Text style={[styles.cardTitle, { color: t.text }]}>Google Sheet sync</Text>
              <Label text="Web app URL" t={t} />
              <TextInput
                value={urlText}
                onChangeText={setUrlText}
                placeholder="https://script.google.com/macros/s/.../exec"
                placeholderTextColor={t.sub}
                autoCapitalize="none"
                autoCorrect={false}
                style={inputStyle}
              />
              <Label text="Secret word" t={t} />
              <TextInput
                value={tokenText}
                onChangeText={setTokenText}
                placeholder="The same word as in the script"
                placeholderTextColor={t.sub}
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
                style={inputStyle}
              />
              <View style={[styles.wrap, { marginTop: 16 }]}>
                <Button label="Save" kind="primary" onPress={saveConnection} t={t} />
                <Button label="Test connection" onPress={runTest} t={t} />
                <Button label="Sync now" onPress={syncNow} t={t} />
              </View>
              {testMsg ? <Text style={{ color: t.sub, marginTop: 12 }}>{testMsg}</Text> : null}
              <View style={[styles.statRow, { backgroundColor: t.raised }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: t.sub, fontSize: 13 }}>Waiting</Text>
                  <Text style={{ color: pending ? t.warn : t.text, fontSize: 22, fontWeight: '800' }}>{pending}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: t.sub, fontSize: 13 }}>Synced</Text>
                  <Text style={{ color: t.text, fontSize: 22, fontWeight: '800' }}>{entries.length - pending}</Text>
                </View>
              </View>
            </Card>

            <Card t={t}>
              <Text style={[styles.cardTitle, { color: t.text }]}>Backup</Text>
              <Text style={{ color: t.sub, marginTop: 4 }}>
                Share your entries as text (for example to Claude) if sync is not working.
              </Text>
              <View style={[styles.wrap, { marginTop: 14 }]}>
                <Button label="Share waiting entries" onPress={() => shareEntries(true)} t={t} />
                <Button label="Share all entries" onPress={() => shareEntries(false)} t={t} />
              </View>
            </Card>

            <Card t={t}>
              <Text style={[styles.cardTitle, { color: t.text }]}>App updates</Text>
              <Text style={{ color: t.sub, marginTop: 4 }}>
                {Updates?.isEnabled
                  ? `Version ${Updates.runtimeVersion ?? '?'}, ${
                      Updates.isEmbeddedLaunch || !Updates.createdAt
                        ? 'as installed'
                        : `updated ${toISODate(Updates.createdAt)}`
                    }`
                  : 'Dev build (updates off)'}
              </Text>
              <View style={[styles.wrap, { marginTop: 14 }]}>
                <Button
                  label={updateBusy ? 'Checking...' : 'Check for updates'}
                  disabled={updateBusy}
                  onPress={checkForUpdate}
                  t={t}
                />
              </View>
              {updateMsg ? <Text style={{ color: t.sub, marginTop: 12 }}>{updateMsg}</Text> : null}
            </Card>
          </ScrollView>
        )}
      </KeyboardAvoidingView>

      <View style={styles.tabsWrap}>
        <View style={[styles.tabs, { backgroundColor: t.card, borderColor: t.dark ? t.line : t.card }, lift(t, 2)]}>
          {(
            [
              ['add', 'Add'],
              ['recent', 'Recent'],
              ['stats', 'Stats'],
              ['settings', 'Settings'],
            ] as [Tab, string][]
          ).map(([key, label]) => {
            const on = tab === key;
            return (
              <Pressable key={key} onPress={() => setTab(key)} style={[styles.tabBtn, on && { backgroundColor: t.accent }]}>
                <Text style={{ color: on ? t.onAccent : t.sub, fontWeight: '700', fontSize: 15 }}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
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
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'android' ? 38 : 8,
    paddingBottom: 10,
  },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  statusPill: { flexDirection: 'row', alignItems: 'center', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9 },
  statusDot: { width: 8, height: 8, borderRadius: 4, marginRight: 7 },
  errorLine: { paddingHorizontal: 20, fontSize: 12, marginBottom: 6 },
  pad: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 24 },
  heroLabel: { color: 'rgba(255,255,255,0.85)', fontSize: 14, fontWeight: '600' },
  heroAmount: { color: '#ffffff', fontSize: 38, fontWeight: '800', letterSpacing: -1, marginTop: 4 },
  heroPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  sectionTitle: { fontSize: 20, fontWeight: '800', marginBottom: 12, marginLeft: 4 },
  cardTitle: { fontSize: 18, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  amount: { fontSize: 46, fontWeight: '800', letterSpacing: -1, paddingVertical: 2, marginTop: 4 },
  input: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 13, fontSize: 17 },
  moreBtn: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
    marginTop: 18,
  },
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16 },
  dateBtn: { width: 52, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  dateArrow: { fontSize: 20, fontWeight: '800' },
  dateText: { fontSize: 20, fontWeight: '700', minWidth: 140, textAlign: 'center' },
  saveBtn: { borderRadius: 22, alignItems: 'center', justifyContent: 'center', paddingVertical: 19, marginBottom: 12 },
  toast: { borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 12 },
  txRow: { flexDirection: 'row', gap: 12, borderRadius: 22, borderWidth: 1, padding: 14, marginBottom: 10 },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  statRow: { flexDirection: 'row', borderRadius: 16, padding: 14, marginTop: 16 },
  tabsWrap: { paddingHorizontal: 14, paddingTop: 6, paddingBottom: 12 },
  tabs: { flexDirection: 'row', borderRadius: 999, padding: 6, borderWidth: 1 },
  tabBtn: { flex: 1, alignItems: 'center', paddingVertical: 13, borderRadius: 999 },
});
