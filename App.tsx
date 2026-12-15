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
import type { ScrollViewInstance } from 'react-native';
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
// Keep the splash screen (green ring) up until saved entries are loaded, so
// the app opens straight onto the real screen. Wrapped like expo-updates so
// an older app binary without this native module still runs.
let SplashScreen: typeof import('expo-splash-screen') | null = null;
try {
  SplashScreen = require('expo-splash-screen');
  SplashScreen?.setOptions({ duration: 300, fade: true });
  SplashScreen?.preventAutoHideAsync().catch(() => undefined);
  // never leave it up for long, even if loading gets stuck
  setTimeout(() => SplashScreen?.hideAsync().catch(() => undefined), 4000);
} catch {
  SplashScreen = null;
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
  applyDeleted,
  applyEdit,
  applySaved,
  deleteEntry,
  expenseTotals,
  lastMatch,
  money,
  newId,
  parseAmount,
  suggestWhats,
  shiftDate,
  toCsv,
  toISODate,
} from './src/logic';
import { loadDeleted, loadEntries, loadSettings, saveDeleted, saveEntries, saveSettings } from './src/storage';
import { sendEntries, testConnection } from './src/sync';
import StatsScreen from './src/StatsScreen';
import { makeTheme } from './src/theme';
import { Button, Caption, Chip, Divider, PickerRow, ProgressLine, Segmented, Skeleton, StatusDot } from './src/ui';

type Tab = 'add' | 'recent' | 'stats' | 'settings';

// Types that bring money in get a "+" in the list; the rest a "-".
const MONEY_IN = new Set(['Income', 'Repaid to me', 'Borrowed']);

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
  // ids deleted on the phone whose Sheet rows are still to be removed
  const [deleted, setDeleted] = useState<string[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [toast, setToast] = useState('');

  // form
  const [amountText, setAmountText] = useState('');
  const [currency, setCurrency] = useState<Currency>('SRD');
  const [what, setWhat] = useState('');
  const addScroll = useRef<ScrollViewInstance>(null);
  const [paidFrom, setPaidFrom] = useState<string>(DEFAULT_SETTINGS.lastPaidFrom);
  const [category, setCategory] = useState('');
  const [type, setType] = useState<string>('Expense');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(toISODate(new Date()));
  const [openRow, setOpenRow] = useState<'' | 'paid' | 'category' | 'date' | 'type'>('');
  // set while the Add form holds an existing entry
  const [editingId, setEditingId] = useState<string | null>(null);

  // settings form
  const [urlText, setUrlText] = useState('');
  const [tokenText, setTokenText] = useState('');
  const [testMsg, setTestMsg] = useState('');
  const [testBusy, setTestBusy] = useState(false);
  const [updateMsg, setUpdateMsg] = useState('');
  const [updateBusy, setUpdateBusy] = useState(false);

  const entriesRef = useRef<Entry[]>([]);
  const deletedRef = useRef<string[]>([]);
  const settingsRef = useRef<Settings>(DEFAULT_SETTINGS);
  const syncingRef = useRef(false);

  const today = toISODate(new Date());

  const updateEntries = useCallback((next: Entry[]) => {
    entriesRef.current = next;
    setEntries(next);
    saveEntries(next).catch(() => undefined);
  }, []);

  const updateDeleted = useCallback((next: string[]) => {
    deletedRef.current = next;
    setDeleted(next);
    saveDeleted(next).catch(() => undefined);
  }, []);

  const syncNow = useCallback(async () => {
    if (syncingRef.current) return;
    const s = settingsRef.current;
    if (!s.url || !s.token) return;
    if (!entriesRef.current.some((e) => !e.synced) && deletedRef.current.length === 0) return;
    syncingRef.current = true;
    setSyncing(true);
    const res = await sendEntries(entriesRef.current, deletedRef.current, s);
    if (res.ok) {
      // read the refs again: an entry may have been edited or deleted while this was on its way
      updateEntries(applySaved(entriesRef.current, res.savedIds, res.sentVersions));
      updateDeleted(applyDeleted(deletedRef.current, res.deletedIds));
      setSyncError(res.error ?? '');
    } else {
      setSyncError(res.error ?? 'Could not sync');
    }
    syncingRef.current = false;
    setSyncing(false);
  }, [updateEntries, updateDeleted]);

  // load saved data once
  useEffect(() => {
    (async () => {
      const [e, s, d] = await Promise.all([loadEntries(), loadSettings(), loadDeleted()]);
      entriesRef.current = e;
      deletedRef.current = d;
      setDeleted(d);
      settingsRef.current = s;
      setEntries(e);
      setSettings(s);
      setUrlText(s.url);
      setTokenText(s.token);
      setPaidFrom(s.lastPaidFrom);
      setLoaded(true);
      SplashScreen?.hideAsync().catch(() => undefined);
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
  const pendingEntries = entries.filter((e) => !e.synced).length;
  const pending = pendingEntries + deleted.length;
  const suggestions = useMemo(() => suggestWhats(entries, what, 5), [entries, what]);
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

  function clearForm() {
    setAmountText('');
    setWhat('');
    setCategory('');
    setType('Expense');
    setNote('');
    setOpenRow('');
    if (editingId) {
      // leaving edit mode: back to what a new entry starts with
      setDate(toISODate(new Date()));
      setPaidFrom(settingsRef.current.lastPaidFrom);
      setCurrency('SRD');
      setEditingId(null);
    }
  }

  function save() {
    if (amount === null || !what.trim()) return;
    const fields = { date, what: what.trim(), amount, currency, paidFrom, category, type, note: note.trim() };

    if (editingId) {
      const exists = entriesRef.current.some((e) => e.id === editingId);
      if (exists) updateEntries(applyEdit(entriesRef.current, editingId, fields));
      clearForm();
      setTab('recent');
      syncNow();
      return;
    }

    const nowIso = new Date().toISOString();
    const entry: Entry = { id: newId(), ...fields, createdAt: nowIso, updatedAt: nowIso, synced: false };
    updateEntries([entry, ...entriesRef.current]);
    const s = { ...settingsRef.current, lastPaidFrom: paidFrom };
    settingsRef.current = s;
    setSettings(s);
    saveSettings(s).catch(() => undefined);
    clearForm();
    setToast(`Saved: ${entry.what}, ${money(entry.amount)} ${entry.currency}`);
    syncNow();
  }

  function startEdit(e: Entry) {
    setEditingId(e.id);
    setAmountText(String(e.amount));
    setCurrency(e.currency);
    setWhat(e.what);
    setPaidFrom(e.paidFrom);
    setCategory(e.category);
    setType(e.type);
    setNote(e.note);
    setDate(e.date);
    setOpenRow('');
    setTab('add');
  }

  function removeEntry(e: Entry) {
    const extra = settingsRef.current.url ? '\n\nIt is removed from the Google Sheet too.' : '';
    Alert.alert('Delete this entry?', `${e.what}, ${money(e.amount)} ${e.currency}${extra}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          const next = deleteEntry(entriesRef.current, deletedRef.current, e.id);
          updateEntries(next.entries);
          updateDeleted(next.deleted);
          if (editingId === e.id) {
            clearForm();
            setTab('recent');
          }
          syncNow();
        },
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
    setTestBusy(true);
    setTestMsg('');
    const r = await testConnection(s);
    setTestBusy(false);
    setTestMsg(r.message);
  }

  async function checkForUpdate() {
    if (!Updates || !Updates.isEnabled) {
      setUpdateMsg('Updates only work in the installed app, not in a dev build.');
      return;
    }
    setUpdateBusy(true);
    setUpdateMsg('Looking for a new version');
    try {
      const check = await Updates.checkForUpdateAsync();
      if (!check.isAvailable) {
        setUpdateMsg('You have the latest version.');
        return;
      }
      setUpdateMsg('Downloading the new version');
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
        <View style={[styles.header, { justifyContent: 'flex-start' }]}>
          <Skeleton t={t} width={90} height={22} />
        </View>
        <View style={styles.pad}>
          <Skeleton t={t} width={120} height={12} style={{ marginTop: 8 }} />
          <Skeleton t={t} width={200} height={30} style={{ marginTop: 10 }} />
          <Skeleton t={t} width="60%" height={56} style={{ marginTop: 40 }} radius={12} />
          <Skeleton t={t} height={44} style={{ marginTop: 28 }} radius={12} />
          <Skeleton t={t} height={18} style={{ marginTop: 28 }} />
          <Skeleton t={t} height={18} style={{ marginTop: 22 }} />
        </View>
      </SafeAreaView>
    );
  }

  const statusText = syncing
    ? 'Syncing'
    : pending === 0
      ? settings.url
        ? 'Synced'
        : 'On phone'
      : `${pending} waiting`;
  const statusColor = syncing ? t.accent : pending === 0 ? t.good : t.warn;

  // Recent: newest day first, grouped under a heading per day.
  const recent = [...entries]
    .sort((x, y) => (x.date === y.date ? (x.createdAt < y.createdAt ? 1 : -1) : x.date < y.date ? 1 : -1))
    .slice(0, 80);
  const days: { day: string; list: Entry[] }[] = [];
  for (const e of recent) {
    const last = days[days.length - 1];
    if (last && last.day === e.date) last.list.push(e);
    else days.push({ day: e.date, list: [e] });
  }

  const saveLabel = toast ? toast : canSave ? (editingId ? 'Save changes' : 'Save') : amount === null ? 'Enter an amount' : 'Say what it was';

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: t.bg }]}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <View style={styles.header}>
        <Text style={[styles.title, { color: t.text }]}>
          {tab === 'add' ? (editingId ? 'Edit' : 'Money') : tab === 'recent' ? 'Recent' : tab === 'stats' ? 'Stats' : 'Settings'}
        </Text>
        <Pressable onPress={syncNow} hitSlop={10} style={styles.status}>
          <StatusDot color={statusColor} busy={syncing} />
          <Text style={{ color: t.sub, fontSize: 13 }}>{statusText}</Text>
        </Pressable>
      </View>
      {syncError && pending > 0 ? (
        <Text style={[styles.errorLine, { color: t.sub }]} numberOfLines={2}>
          Will retry when online. {syncError}
        </Text>
      ) : null}

      <KeyboardAvoidingView style={styles.fill} behavior="padding">
        {tab === 'add' && (
          <>
            <ScrollView ref={addScroll} contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
              {editingId ? (
                <View style={[styles.rowBetween, styles.editBar]}>
                  <Caption text="Change anything, then save." t={t} style={{ flex: 1 }} />
                  <Pressable
                    hitSlop={10}
                    onPress={() => {
                      const e = entriesRef.current.find((x) => x.id === editingId);
                      if (e) removeEntry(e);
                    }}
                  >
                    <Text style={{ color: t.bad, fontSize: 15, fontWeight: '500' }}>Delete</Text>
                  </Pressable>
                  <Pressable hitSlop={10} onPress={clearForm} style={{ marginLeft: 18 }}>
                    <Text style={{ color: t.accentInk, fontSize: 15, fontWeight: '600' }}>Cancel</Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.summary}>
                  <View style={{ flex: 1 }}>
                    <Caption text="This month" t={t} />
                    <Text style={[styles.summaryNum, { color: t.text }]} numberOfLines={1} adjustsFontSizeToFit>
                      {money(monthTotals.SRD)}
                      <Text style={{ color: t.sub, fontSize: 14 }}> SRD</Text>
                    </Text>
                    {monthTotals.USD > 0 ? <Caption text={`+ ${money(monthTotals.USD)} USD`} t={t} /> : null}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Caption text="Today" t={t} />
                    <Text style={[styles.summaryNum, { color: t.text }]} numberOfLines={1} adjustsFontSizeToFit>
                      {money(todayTotals.SRD)}
                      <Text style={{ color: t.sub, fontSize: 14 }}> SRD</Text>
                    </Text>
                    {todayTotals.USD > 0 ? <Caption text={`+ ${money(todayTotals.USD)} USD`} t={t} /> : null}
                  </View>
                </View>
              )}
              <Divider t={t} />

              <View style={[styles.rowBetween, { marginTop: 26 }]}>
                <Caption text="Amount" t={t} />
                <Segmented options={CURRENCIES} value={currency} onChange={setCurrency} t={t} style={{ width: 124 }} />
              </View>
              <TextInput
                value={amountText}
                onChangeText={setAmountText}
                placeholder="0.00"
                placeholderTextColor={t.faint}
                keyboardType="decimal-pad"
                style={[styles.amount, { color: t.text }]}
              />

              <TextInput
                value={what}
                onChangeText={setWhat}
                placeholder="What was it? Bread, fuel, Telesur..."
                placeholderTextColor={t.faint}
                style={[styles.whatInput, { color: t.text, borderBottomColor: t.line }]}
              />
              {!editingId && suggestions.length > 0 && (
                // A short, capped list of chips that wraps, so it can't pile up.
                <View style={[styles.wrap, { marginTop: 12 }]}>
                  {suggestions.map((s) => (
                    <Chip key={s} label={s} selected={false} onPress={() => pickSuggestion(s)} t={t} />
                  ))}
                </View>
              )}

              <View style={{ marginTop: 18 }}>
                <PickerRow
                  label="Paid from"
                  value={paidFrom}
                  open={openRow === 'paid'}
                  onToggle={() => setOpenRow(openRow === 'paid' ? '' : 'paid')}
                  t={t}
                >
                  <View style={styles.wrap}>
                    {SOURCES.map((x) => (
                      <Chip
                        key={x}
                        label={x}
                        selected={paidFrom === x}
                        onPress={() => {
                          setPaidFrom(x);
                          setOpenRow('');
                        }}
                        t={t}
                      />
                    ))}
                  </View>
                </PickerRow>
                <PickerRow
                  label="Category"
                  value={category || 'None'}
                  open={openRow === 'category'}
                  onToggle={() => setOpenRow(openRow === 'category' ? '' : 'category')}
                  t={t}
                >
                  <View style={styles.wrap}>
                    {CATEGORIES.map((c) => (
                      <Chip
                        key={c}
                        label={c}
                        selected={category === c}
                        onPress={() => {
                          setCategory(category === c ? '' : c);
                          setOpenRow('');
                        }}
                        t={t}
                      />
                    ))}
                  </View>
                </PickerRow>
                <PickerRow
                  label="Date"
                  value={date === today || date === shiftDate(today, -1) ? dateWord(date, today) : date}
                  open={openRow === 'date'}
                  onToggle={() => setOpenRow(openRow === 'date' ? '' : 'date')}
                  t={t}
                >
                  <View style={styles.dateRow}>
                    <Pressable onPress={() => setDate(shiftDate(date, -1))} style={[styles.dateBtn, { backgroundColor: t.surface }]}>
                      <Text style={[styles.dateArrow, { color: t.text }]}>{'<'}</Text>
                    </Pressable>
                    <Text style={[styles.dateText, { color: t.text }]}>{dateWord(date, today)}</Text>
                    <Pressable
                      disabled={date >= today}
                      onPress={() => setDate(shiftDate(date, 1))}
                      style={[styles.dateBtn, { backgroundColor: t.surface, opacity: date >= today ? 0.3 : 1 }]}
                    >
                      <Text style={[styles.dateArrow, { color: t.text }]}>{'>'}</Text>
                    </Pressable>
                  </View>
                </PickerRow>
                <PickerRow
                  label="Type"
                  value={type}
                  open={openRow === 'type'}
                  onToggle={() => setOpenRow(openRow === 'type' ? '' : 'type')}
                  t={t}
                >
                  <View style={styles.wrap}>
                    {TYPES.map((x) => (
                      <Chip
                        key={x}
                        label={x}
                        selected={type === x}
                        onPress={() => {
                          setType(x);
                          setOpenRow('');
                        }}
                        t={t}
                      />
                    ))}
                  </View>
                </PickerRow>
                <TextInput
                  value={note}
                  onChangeText={setNote}
                  placeholder="Add a note"
                  // Keep the note above the keyboard while typing.
                  onFocus={() => setTimeout(() => addScroll.current?.scrollToEnd({ animated: true }), 250)}
                  placeholderTextColor={t.faint}
                  style={[styles.noteInput, { color: t.text }]}
                />
              </View>
            </ScrollView>

            {/* Save stays at the bottom, under the thumb. */}
            <View style={[styles.footer, { backgroundColor: t.bg }]}>
              <Pressable
                disabled={!canSave || !!toast}
                onPress={save}
                style={({ pressed }) => [
                  styles.saveBtn,
                  {
                    backgroundColor: toast ? t.accentSoft : canSave ? t.accent : t.surface,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    color: toast ? t.accentInk : canSave ? t.onAccent : t.sub,
                    fontSize: toast ? 15 : 17,
                    fontWeight: '600',
                  }}
                >
                  {toast ? `✓  ${saveLabel}` : saveLabel}
                </Text>
              </Pressable>
            </View>
          </>
        )}

        {tab === 'recent' && (
          <ScrollView contentContainerStyle={styles.pad}>
            {entries.length === 0 && (
              <View style={styles.empty}>
                <Text style={{ color: t.text, fontSize: 17, fontWeight: '600' }}>Nothing here yet</Text>
                <Caption text="Entries you add show up here." t={t} style={{ marginTop: 6 }} />
              </View>
            )}
            {entries.length > 0 && <Caption text="Tap an entry to edit it, hold to delete it." t={t} style={{ color: t.faint }} />}
            {days.map(({ day, list }) => (
              <View key={day}>
                <Text style={[styles.dayHead, { color: t.sub }]}>{dateWord(day, today)}</Text>
                {list.map((e, n) => {
                  const into = MONEY_IN.has(e.type);
                  return (
                    <Pressable
                      key={e.id}
                      onPress={() => startEdit(e)}
                      onLongPress={() => removeEntry(e)}
                      style={({ pressed }) => [styles.txRow, { opacity: pressed ? 0.6 : 1 }]}
                    >
                      <View style={[styles.avatar, { backgroundColor: into ? t.accentSoft : t.surface }]}>
                        <Text style={{ color: into ? t.accentInk : t.sub, fontWeight: '600', fontSize: 15 }}>
                          {e.what.trim().charAt(0).toUpperCase() || '?'}
                        </Text>
                      </View>
                      <View style={[styles.txBody, n > 0 && { borderTopColor: t.line, borderTopWidth: StyleSheet.hairlineWidth }]}>
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: t.text, fontSize: 16 }} numberOfLines={1}>
                            {e.what}
                          </Text>
                          <Text style={{ color: t.sub, fontSize: 13, marginTop: 2 }} numberOfLines={1}>
                            {[e.category || e.paidFrom, e.type !== 'Expense' ? e.type : '', e.note].filter(Boolean).join(' · ')}
                          </Text>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={{ color: into ? t.good : t.text, fontSize: 16, fontWeight: '500' }}>
                            {into ? '+' : '−'}
                            {money(e.amount)}
                          </Text>
                          <View style={[styles.row, { marginTop: 3, gap: 5 }]}>
                            {!e.synced && <StatusDot color={t.warn} busy={false} />}
                            <Text style={{ color: t.faint, fontSize: 12 }}>{e.synced ? e.currency : `${e.currency} · waiting`}</Text>
                          </View>
                        </View>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </ScrollView>
        )}

        {tab === 'stats' && <StatsScreen t={t} settings={settings} pending={pending} />}

        {tab === 'settings' && (
          <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
            <Text style={[styles.setHead, { color: t.text }]}>Google Sheet</Text>
            <Caption text="Web app URL" t={t} style={{ marginTop: 14 }} />
            <TextInput
              value={urlText}
              onChangeText={setUrlText}
              placeholder="https://script.google.com/macros/s/.../exec"
              placeholderTextColor={t.faint}
              autoCapitalize="none"
              autoCorrect={false}
              style={[styles.field, { color: t.text, borderBottomColor: t.line }]}
            />
            <Caption text="Secret word" t={t} style={{ marginTop: 18 }} />
            <TextInput
              value={tokenText}
              onChangeText={setTokenText}
              placeholder="The same word as in the script"
              placeholderTextColor={t.faint}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              style={[styles.field, { color: t.text, borderBottomColor: t.line }]}
            />
            <View style={[styles.wrap, { marginTop: 20 }]}>
              <Button label="Save" kind="primary" onPress={saveConnection} t={t} />
              <Button label="Test connection" disabled={testBusy} onPress={runTest} t={t} />
              <Button label="Sync now" disabled={syncing} onPress={syncNow} t={t} />
            </View>
            <ProgressLine t={t} active={testBusy || syncing} style={{ marginTop: 14 }} />
            {testMsg ? <Caption text={testMsg} t={t} style={{ marginTop: 8 }} /> : null}
            <Caption
              text={`${pendingEntries} waiting · ${entries.length - pendingEntries} synced${
                deleted.length ? ` · ${deleted.length} ${deleted.length === 1 ? 'delete' : 'deletes'} waiting` : ''
              }`}
              t={t}
              style={{ marginTop: 8, color: pending ? t.warn : t.sub }}
            />

            <Divider t={t} style={{ marginTop: 30 }} />
            <Text style={[styles.setHead, { color: t.text, marginTop: 30 }]}>Backup</Text>
            <Caption text="Share your entries as text (for example to Claude) if sync is not working." t={t} style={{ marginTop: 6 }} />
            <View style={[styles.wrap, { marginTop: 16 }]}>
              <Button label="Share waiting" onPress={() => shareEntries(true)} t={t} />
              <Button label="Share all" onPress={() => shareEntries(false)} t={t} />
            </View>

            <Divider t={t} style={{ marginTop: 30 }} />
            <Text style={[styles.setHead, { color: t.text, marginTop: 30 }]}>App updates</Text>
            <Caption
              text={
                Updates?.isEnabled
                  ? `Version ${Updates.runtimeVersion ?? '?'}, ${
                      Updates.isEmbeddedLaunch || !Updates.createdAt
                        ? 'as installed'
                        : `updated ${toISODate(Updates.createdAt)}`
                    }`
                  : 'Dev build (updates off)'
              }
              t={t}
              style={{ marginTop: 6 }}
            />
            <View style={[styles.wrap, { marginTop: 16 }]}>
              <Button label="Check for updates" disabled={updateBusy} onPress={checkForUpdate} t={t} />
            </View>
            <ProgressLine t={t} active={updateBusy} style={{ marginTop: 14 }} />
            {updateMsg ? <Caption text={updateMsg} t={t} style={{ marginTop: 8 }} /> : null}
          </ScrollView>
        )}
      </KeyboardAvoidingView>

      <View style={[styles.tabs, { borderTopColor: t.line, backgroundColor: t.bg }]}>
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
            <Pressable key={key} onPress={() => setTab(key)} style={styles.tabBtn}>
              <Text style={{ color: on ? t.text : t.faint, fontWeight: on ? '600' : '400', fontSize: 15 }}>{label}</Text>
              <View style={[styles.tabMark, { backgroundColor: on ? t.accent : 'transparent' }]} />
            </Pressable>
          );
        })}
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
    paddingHorizontal: 22,
    paddingTop: Platform.OS === 'android' ? 40 : 10,
    paddingBottom: 8,
  },
  title: { fontSize: 24, fontWeight: '600', letterSpacing: -0.3 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  errorLine: { paddingHorizontal: 22, fontSize: 12, marginBottom: 6 },
  pad: { paddingHorizontal: 22, paddingTop: 8, paddingBottom: 28 },
  summary: { flexDirection: 'row', gap: 16, paddingTop: 6, paddingBottom: 20 },
  editBar: { paddingTop: 10, paddingBottom: 22 },
  summaryNum: { fontSize: 24, fontWeight: '500', letterSpacing: -0.5, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  amount: { fontSize: 56, fontWeight: '300', letterSpacing: -1.5, paddingVertical: 4, marginTop: 6 },
  whatInput: { fontSize: 18, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, marginTop: 6 },
  noteInput: { fontSize: 15, paddingVertical: 16 },
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16 },
  dateBtn: { width: 48, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  dateArrow: { fontSize: 18, fontWeight: '500' },
  dateText: { fontSize: 18, fontWeight: '500', minWidth: 130, textAlign: 'center' },
  footer: { paddingHorizontal: 22, paddingTop: 8, paddingBottom: 8 },
  saveBtn: { borderRadius: 18, alignItems: 'center', justifyContent: 'center', height: 56, paddingHorizontal: 16 },
  empty: { alignItems: 'center', paddingTop: 80 },
  dayHead: { fontSize: 13, fontWeight: '500', marginTop: 24, marginBottom: 4 },
  txRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  txBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  setHead: { fontSize: 17, fontWeight: '600', marginTop: 8 },
  field: { fontSize: 16, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  tabs: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingBottom: 6 },
  tabBtn: { flex: 1, alignItems: 'center', paddingTop: 14, paddingBottom: 8 },
  tabMark: { width: 16, height: 3, borderRadius: 2, marginTop: 6 },
});
