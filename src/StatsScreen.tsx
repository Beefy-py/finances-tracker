import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Settings } from './constants';
import { Theme } from './theme';
import { Button, Caption, ProgressLine, Segmented, Skeleton } from './ui';
import { money } from './logic';
import {
  CurrencyMetrics,
  Metrics,
  ago,
  fetchMetrics,
  loadCachedMetrics,
  monthLabel,
  saveCachedMetrics,
} from './metrics';

const STALE_MS = 15 * 60 * 1000;
const TREND_MONTHS = 6;
const TOP_CATEGORIES = 5;

// Minimal: one big number per section, small grey labels, hairlines between
// sections, and colour only where it means something (kept or short).

function Label({ text, t, right }: { text: string; t: Theme; right?: React.ReactNode }) {
  return (
    <View style={s.labelRow}>
      <Text style={[s.label, { color: t.sub }]}>{text}</Text>
      {right}
    </View>
  );
}

function Section({ t, children }: { t: Theme; children: React.ReactNode }) {
  return <View style={[s.section, { borderTopColor: t.line }]}>{children}</View>;
}

function Overview({ t, data, cur }: { t: Theme; data: CurrencyMetrics; cur: string }) {
  const now = data.months[data.months.length - 1];
  const left = Math.round((now.income - now.spent) * 100) / 100;
  return (
    <View>
      <View style={s.labelRow}>
        <Text style={[s.label, { color: t.sub }]}>
          {monthLabel(now.month)} ·{' '}
          <Text style={{ color: left < 0 ? t.bad : left > 0 ? t.good : t.sub }}>{left < 0 ? 'short' : 'kept'}</Text>
        </Text>
      </View>
      <Text style={[s.big, { color: t.text }]} numberOfLines={1} adjustsFontSizeToFit>
        {money(Math.abs(left))} <Text style={[s.unit, { color: t.faint }]}>{cur}</Text>
      </Text>
      <Text style={[s.small, { color: t.sub }]}>
        {money(now.income)} in  ·  {money(now.spent)} out
      </Text>
    </View>
  );
}

function Categories({ t, data }: { t: Theme; data: CurrencyMetrics }) {
  const ms = data.months;
  const [index, setIndex] = useState(ms.length - 1);
  const [all, setAll] = useState(false);
  const i = Math.min(index, ms.length - 1);
  const m = ms[i];
  const cats = all ? m.categories : m.categories.slice(0, TOP_CATEGORIES);
  const top = m.categories[0]?.amount || 1;
  const step = (d: number) => setIndex(Math.max(0, Math.min(ms.length - 1, i + d)));
  return (
    <Section t={t}>
      <Label
        text="Spending"
        t={t}
        right={
          <View style={s.picker}>
            <Text onPress={() => step(-1)} style={[s.arrow, { color: i > 0 ? t.sub : t.line }]}>‹</Text>
            <Text style={[s.label, { color: t.text, minWidth: 64, textAlign: 'center' }]}>
              {monthLabel(m.month, true)} {m.month.slice(2, 4)}
            </Text>
            <Text onPress={() => step(1)} style={[s.arrow, { color: i < ms.length - 1 ? t.sub : t.line }]}>›</Text>
          </View>
        }
      />
      {m.categories.length === 0 && <Caption text="Nothing spent." t={t} style={{ color: t.faint }} />}
      {cats.map((c) => (
        <View key={c.name} style={s.catRow}>
          <View style={s.rowBetween}>
            <Text style={[s.body, { color: t.text, flexShrink: 1 }]} numberOfLines={1}>{c.name}</Text>
            <Text style={[s.body, { color: t.text }]}>{money(c.amount)}</Text>
          </View>
          <View style={[s.track, { backgroundColor: t.surface }]}>
            <View style={[s.fill, { backgroundColor: t.accent, width: `${(c.amount / top) * 100}%` }]} />
          </View>
        </View>
      ))}
      {m.categories.length > TOP_CATEGORIES && (
        <Pressable onPress={() => setAll(!all)} hitSlop={8}>
          <Text style={[s.small, { color: t.accentInk, marginTop: 4 }]}>
            {all ? 'Fewer' : `All ${m.categories.length}`}
          </Text>
        </Pressable>
      )}
    </Section>
  );
}

// One chart: per month, what came in (green) next to what went out.
// Tap a month to read both numbers and whether you kept money or came up short.
function Trend({ t, data }: { t: Theme; data: CurrencyMetrics }) {
  const ms = data.months.slice(-TREND_MONTHS);
  const [sel, setSel] = useState(ms.length - 1);
  const max = Math.max(1, ...ms.map((m) => Math.max(m.income, m.spent)));
  const out = t.dark ? '#5b625a' : '#c3c8c1';
  const m = ms[sel];
  const left = Math.round((m.income - m.spent) * 100) / 100;
  const h = (v: number) => `${v > 0 ? Math.max(2, (v / max) * 100) : 0}%` as const;
  return (
    <Section t={t}>
      <Label
        text="In and out per month"
        t={t}
        right={
          <View style={s.legend}>
            <View style={[s.key, { backgroundColor: t.accent }]} />
            <Text style={[s.small, { color: t.sub }]}>In</Text>
            <View style={[s.key, { backgroundColor: out, marginLeft: 12 }]} />
            <Text style={[s.small, { color: t.sub }]}>Out</Text>
          </View>
        }
      />
      <Text style={[s.small, { color: t.sub }]}>{monthLabel(m.month)}</Text>
      <Text style={[s.mid, { color: t.text }]}>
        {money(m.income)} <Text style={[s.small, { color: t.faint }]}>in</Text>  {money(m.spent)}{' '}
        <Text style={[s.small, { color: t.faint }]}>out</Text>
      </Text>
      <Text style={[s.small, { color: left < 0 ? t.bad : left > 0 ? t.good : t.sub }]}>
        {left < 0 ? `${money(-left)} short` : left > 0 ? `Kept ${money(left)}` : 'Even'}
      </Text>
      <View style={s.bars}>
        {ms.map((mo, n) => {
          const on = n === sel;
          return (
            <Pressable key={mo.month} onPress={() => setSel(n)} style={s.barCol} hitSlop={4}>
              <View style={[s.barArea, { opacity: on ? 1 : 0.4 }]}>
                <View style={[s.bar, { backgroundColor: t.accent, height: h(mo.income) }]} />
                <View style={[s.bar, { backgroundColor: out, height: h(mo.spent) }]} />
              </View>
              <Text style={[s.tick, { color: on ? t.text : t.faint, fontWeight: on ? '600' : '400' }]}>
                {monthLabel(mo.month, true)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Section>
  );
}

function Lending({ t, data, cur }: { t: Theme; data: CurrencyMetrics; cur: string }) {
  const l = data.lending;
  const owedToMe = l.owedToMe + l.fromApp;
  const iOwe = l.iOwe + l.fromAppIOwe;
  const toCheck = l.owedToMeToCheck + l.iOweToCheck;
  if (!owedToMe && !iOwe && !toCheck) return null;
  return (
    <Section t={t}>
      <Label text="Owed" t={t} />
      <View style={s.pair}>
        <View style={{ flex: 1 }}>
          <Text style={[s.small, { color: t.sub }]}>To me</Text>
          <Text style={[s.mid, { color: t.text }]}>{money(owedToMe)}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[s.small, { color: t.sub }]}>I owe</Text>
          <Text style={[s.mid, { color: t.text }]}>{money(iOwe)}</Text>
        </View>
      </View>
      {l.people.map((p) => (
        <View key={p.name} style={[s.rowBetween, { paddingVertical: 4 }]}>
          <Text style={[s.small, { color: t.sub }]}>{p.name}</Text>
          <Text style={[s.small, { color: t.text }]}>{money(p.amount)}</Text>
        </View>
      ))}
      {toCheck !== 0 && (
        <Text style={[s.small, { color: t.warn, marginTop: 8 }]}>
          {money(Math.abs(toCheck))} {cur} still to check in Lend & Borrow
        </Text>
      )}
    </Section>
  );
}

// Grey shapes in the place of the real numbers while the first copy loads.
function StatsSkeleton({ t }: { t: Theme }) {
  return (
    <View>
      <Skeleton t={t} width={90} height={11} />
      <Skeleton t={t} width={190} height={44} radius={10} style={{ marginTop: 12 }} />
      <Skeleton t={t} width={150} height={11} style={{ marginTop: 12 }} />
      <View style={{ marginTop: 44 }}>
        {[0.9, 0.55, 0.35].map((w) => (
          <View key={w} style={{ marginBottom: 20 }}>
            <Skeleton t={t} width="40%" height={11} />
            <Skeleton t={t} width={`${w * 100}%`} height={3} style={{ marginTop: 10 }} />
          </View>
        ))}
      </View>
    </View>
  );
}

export default function StatsScreen(props: { t: Theme; settings: Settings; pending: number }) {
  const { t, settings, pending } = props;
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [cur, setCur] = useState('SRD');
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    const r = await fetchMetrics(settings);
    if (r.ok) {
      setMetrics(r.metrics);
      setError('');
      saveCachedMetrics(r.metrics).catch(() => undefined);
    } else {
      setError(r.error);
    }
    busy.current = false;
    setLoading(false);
  }, [settings]);

  // show the saved copy at once, then fetch a fresh one when it is old
  useEffect(() => {
    let alive = true;
    (async () => {
      const cached = await loadCachedMetrics();
      if (!alive) return;
      if (cached) setMetrics(cached);
      setReady(true);
      const age = cached ? Date.now() - new Date(cached.generatedAt).getTime() : Infinity;
      if (!(age < STALE_MS)) refresh();
    })();
    return () => {
      alive = false;
    };
  }, [refresh]);

  const data = metrics?.byCurrency[cur];
  const currencies = metrics?.currencies.length ? metrics.currencies : ['SRD', 'USD'];
  const firstLoad = !metrics && (!ready || loading);
  const notes = [
    pending > 0 ? `${pending} unsynced ${pending === 1 ? 'entry' : 'entries'} not counted yet` : '',
    error && metrics ? `Saved copy. ${error}` : '',
  ].filter(Boolean);

  return (
    <View style={{ flex: 1 }}>
      {/* Pull down to refresh: the thin green line shows the work instead of a spinner. */}
      <ProgressLine t={t} active={loading && !!metrics} style={{ marginHorizontal: 22 }} />
      <ScrollView
        contentContainerStyle={s.pad}
        refreshControl={<RefreshControl refreshing={false} onRefresh={refresh} colors={[t.accent]} tintColor={t.accent} />}
      >
        <View style={s.rowBetween}>
          <Segmented options={currencies} value={cur} onChange={setCur} t={t} style={{ width: 124 }} />
          {metrics ? (
            <Text style={[s.small, { color: loading ? t.accentInk : t.faint }]} onPress={loading ? undefined : refresh}>
              {loading ? 'Refreshing' : ago(metrics.generatedAt)}
            </Text>
          ) : null}
        </View>
        {notes.map((n) => (
          <Text key={n} style={[s.small, { color: t.warn, marginTop: 10 }]}>{n}</Text>
        ))}

        <View style={{ marginTop: 32 }}>
          {firstLoad && <StatsSkeleton t={t} />}

          {!firstLoad && !metrics && (
            <View style={s.empty}>
              <Text style={[s.body, { color: t.text, fontWeight: '500' }]}>No stats yet</Text>
              <Caption text={error || 'Connect the Google Sheet in Settings.'} t={t} style={{ marginTop: 6, textAlign: 'center' }} />
              <Button label="Try again" onPress={refresh} t={t} style={{ marginTop: 18 }} />
            </View>
          )}

          {data && (
            <>
              <Overview t={t} data={data} cur={cur} />
              <Categories key={`${cur}-${metrics?.generatedAt}`} t={t} data={data} />
              <Trend key={`trend-${cur}-${metrics?.generatedAt}`} t={t} data={data} />
              <Lending t={t} data={data} cur={cur} />
            </>
          )}
          {metrics && !data && <Caption text={`No ${cur} entries yet.`} t={t} style={{ color: t.faint }} />}
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  pad: { paddingHorizontal: 22, paddingTop: 10, paddingBottom: 40 },
  section: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: 36, paddingTop: 22 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 28, marginBottom: 10 },
  label: { fontSize: 13, letterSpacing: 0.2 },
  big: { fontSize: 46, fontWeight: '300', letterSpacing: -1.5 },
  unit: { fontSize: 16, fontWeight: '400', letterSpacing: 0 },
  mid: { fontSize: 24, fontWeight: '300', letterSpacing: -0.5, marginBottom: 4 },
  body: { fontSize: 15 },
  small: { fontSize: 13 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  pair: { flexDirection: 'row', gap: 18, marginBottom: 8 },
  picker: { flexDirection: 'row', alignItems: 'center' },
  arrow: { fontSize: 22, paddingHorizontal: 10, lineHeight: 24 },
  catRow: { marginBottom: 14 },
  track: { height: 5, borderRadius: 3, marginTop: 7, overflow: 'hidden' },
  fill: { height: 5, borderRadius: 3 },
  bars: { flexDirection: 'row', height: 120, marginTop: 14, gap: 10 },
  barCol: { flex: 1, alignItems: 'center' },
  barArea: { flex: 1, width: '100%', flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-end', gap: 3 },
  bar: { width: 9, borderRadius: 3 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  key: { width: 8, height: 8, borderRadius: 2 },
  tick: { fontSize: 11, marginTop: 6 },
  empty: { alignItems: 'center', paddingTop: 60, paddingHorizontal: 20 },
});
