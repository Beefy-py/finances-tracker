import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Settings } from './constants';
import { money } from './logic';
import {
  CurrencyMetrics,
  Metrics,
  ago,
  change,
  fetchMetrics,
  loadCachedMetrics,
  monthLabel,
  saveCachedMetrics,
} from './metrics';

export interface StatsTheme {
  bg: string;
  card: string;
  text: string;
  sub: string;
  line: string;
  accent: string;
  accentText: string;
  chip: string;
  good: string;
  warn: string;
  bad: string;
}

const STALE_MS = 15 * 60 * 1000;
const TREND_MONTHS = 12;

function Card({ t, title, children }: { t: StatsTheme; title: string; children: React.ReactNode }) {
  return (
    <View style={[s.card, { backgroundColor: t.card, borderColor: t.line }]}>
      <Text style={[s.cardTitle, { color: t.text }]}>{title}</Text>
      {children}
    </View>
  );
}

function Pill(props: { label: string; selected: boolean; onPress: () => void; t: StatsTheme }) {
  const { label, selected, onPress, t } = props;
  return (
    <Pressable
      onPress={onPress}
      style={[s.pill, { backgroundColor: selected ? t.accent : t.chip, borderColor: selected ? t.accent : t.line }]}
    >
      <Text style={{ color: selected ? t.accentText : t.text, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}

function CompareRow(props: {
  t: StatsTheme;
  label: string;
  now: number;
  before: number;
  cur: string;
  goodWhenUp: boolean;
  beforeLabel: string;
}) {
  const { t, label, now, before, cur, goodWhenUp, beforeLabel } = props;
  const c = change(now, before);
  const color = c.diff === 0 ? t.sub : c.up === goodWhenUp ? t.good : t.bad;
  return (
    <View style={s.compareRow}>
      <Text style={{ color: t.sub, fontSize: 15 }}>{label}</Text>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={{ color: t.text, fontSize: 20, fontWeight: '800' }}>
          {now < 0 ? '-' : ''}
          {cur} {money(Math.abs(now))}
        </Text>
        <Text style={{ color, fontSize: 13 }}>
          {c.diff === 0 ? `same as ${beforeLabel}` : `${c.up ? '+' : '-'}${money(c.diff)} vs ${beforeLabel}`}
        </Text>
      </View>
    </View>
  );
}

function MonthCard({ t, data, cur }: { t: StatsTheme; data: CurrencyMetrics; cur: string }) {
  const ms = data.months;
  const now = ms[ms.length - 1];
  const prev = ms[ms.length - 2] ?? { income: 0, spent: 0, month: '', categories: [] };
  const prevLabel = prev.month ? monthLabel(prev.month, true) : 'last month';
  return (
    <Card t={t} title={`This month · ${monthLabel(now.month)}`}>
      <CompareRow t={t} label="Income" now={now.income} before={prev.income} cur={cur} goodWhenUp beforeLabel={prevLabel} />
      <CompareRow t={t} label="Spent" now={now.spent} before={prev.spent} cur={cur} goodWhenUp={false} beforeLabel={prevLabel} />
      <View style={[s.divider, { backgroundColor: t.line }]} />
      <CompareRow
        t={t}
        label="Left (income minus spent)"
        now={now.income - now.spent}
        before={prev.income - prev.spent}
        cur={cur}
        goodWhenUp
        beforeLabel={prevLabel}
      />
    </Card>
  );
}

function CategoryCard({ t, data, cur }: { t: StatsTheme; data: CurrencyMetrics; cur: string }) {
  const ms = data.months;
  const [index, setIndex] = useState(ms.length - 1);
  const i = Math.min(index, ms.length - 1);
  const m = ms[i];
  const top = m.categories[0]?.amount ?? 0;
  return (
    <Card t={t} title="Spending by category">
      <View style={s.monthPicker}>
        <Pressable
          disabled={i <= 0}
          onPress={() => setIndex(i - 1)}
          style={[s.arrow, { backgroundColor: t.chip, borderColor: t.line, opacity: i <= 0 ? 0.35 : 1 }]}
        >
          <Text style={{ color: t.text, fontSize: 18, fontWeight: '800' }}>{'<'}</Text>
        </Pressable>
        <Text style={{ color: t.text, fontSize: 17, fontWeight: '700', minWidth: 110, textAlign: 'center' }}>
          {monthLabel(m.month)}
        </Text>
        <Pressable
          disabled={i >= ms.length - 1}
          onPress={() => setIndex(i + 1)}
          style={[s.arrow, { backgroundColor: t.chip, borderColor: t.line, opacity: i >= ms.length - 1 ? 0.35 : 1 }]}
        >
          <Text style={{ color: t.text, fontSize: 18, fontWeight: '800' }}>{'>'}</Text>
        </Pressable>
      </View>
      {m.categories.length === 0 && <Text style={{ color: t.sub }}>No spending in {cur} this month.</Text>}
      {m.categories.map((c) => (
        <View key={c.name} style={{ marginBottom: 10 }}>
          <View style={s.rowBetween}>
            <Text style={{ color: t.text, flexShrink: 1 }}>{c.name}</Text>
            <Text style={{ color: t.text, fontWeight: '700' }}>
              {money(c.amount)}
              <Text style={{ color: t.sub, fontWeight: '400' }}>
                {m.spent > 0 ? `  ${Math.round((c.amount / m.spent) * 100)}%` : ''}
              </Text>
            </Text>
          </View>
          <View style={[s.track, { backgroundColor: t.chip }]}>
            <View style={[s.bar, { backgroundColor: t.accent, width: `${top > 0 ? Math.max(2, (c.amount / top) * 100) : 0}%` }]} />
          </View>
        </View>
      ))}
      {m.categories.length > 0 && (
        <View style={[s.rowBetween, { marginTop: 4 }]}>
          <Text style={{ color: t.sub, fontWeight: '700' }}>Total</Text>
          <Text style={{ color: t.text, fontWeight: '800' }}>
            {cur} {money(m.spent)}
          </Text>
        </View>
      )}
    </Card>
  );
}

function TrendCard({ t, data, cur }: { t: StatsTheme; data: CurrencyMetrics; cur: string }) {
  const ms = data.months.slice(-TREND_MONTHS);
  const max = Math.max(1, ...ms.map((m) => Math.max(m.income, m.spent)));
  const withData = ms.filter((m) => m.income > 0 || m.spent > 0);
  const avgSpent = withData.length ? withData.reduce((a, m) => a + m.spent, 0) / withData.length : 0;
  const avgIncome = withData.length ? withData.reduce((a, m) => a + m.income, 0) / withData.length : 0;
  return (
    <Card t={t} title={`Income vs spending · last ${ms.length} months`}>
      <View style={s.legend}>
        <View style={[s.dot, { backgroundColor: t.good }]} />
        <Text style={{ color: t.sub, marginRight: 14 }}>Income</Text>
        <View style={[s.dot, { backgroundColor: t.bad }]} />
        <Text style={{ color: t.sub }}>Spent</Text>
      </View>
      <View style={s.chart}>
        {ms.map((m) => (
          <View key={m.month} style={s.chartCol}>
            <View style={s.chartBars}>
              <View style={[s.chartBar, { backgroundColor: t.good, height: `${(m.income / max) * 100}%` }]} />
              <View style={[s.chartBar, { backgroundColor: t.bad, height: `${(m.spent / max) * 100}%` }]} />
            </View>
            <Text style={{ color: t.sub, fontSize: 10, marginTop: 4 }}>{monthLabel(m.month, true).slice(0, 3)}</Text>
          </View>
        ))}
      </View>
      {[...ms].reverse().map((m) => {
        const net = m.income - m.spent;
        return (
          <View key={m.month} style={[s.rowBetween, s.trendRow, { borderTopColor: t.line }]}>
            <Text style={{ color: t.text, width: 76 }}>{monthLabel(m.month, true)} {m.month.slice(2, 4)}</Text>
            <Text style={{ color: t.good, flex: 1, textAlign: 'right' }}>{money(m.income)}</Text>
            <Text style={{ color: t.bad, flex: 1, textAlign: 'right' }}>{money(m.spent)}</Text>
            <Text style={{ color: net < 0 ? t.bad : t.text, flex: 1, textAlign: 'right', fontWeight: '700' }}>
              {net < 0 ? '-' : ''}
              {money(Math.abs(net))}
            </Text>
          </View>
        );
      })}
      <Text style={{ color: t.sub, marginTop: 10, fontSize: 13 }}>
        Average over months with entries: income {cur} {money(avgIncome)}, spent {cur} {money(avgSpent)}.
      </Text>
    </Card>
  );
}

function LendingCard({ t, data, cur }: { t: StatsTheme; data: CurrencyMetrics; cur: string }) {
  const l = data.lending;
  const nothing =
    !l.owedToMe && !l.owedToMeToCheck && !l.iOwe && !l.iOweToCheck && !l.fromApp && !l.fromAppIOwe;
  return (
    <Card t={t} title="Money owed">
      {nothing && <Text style={{ color: t.sub }}>Nothing open in {cur}.</Text>}
      {!nothing && (
        <>
          <View style={s.rowBetween}>
            <Text style={{ color: t.sub, fontSize: 15 }}>Owed to me (confirmed)</Text>
            <Text style={{ color: t.text, fontSize: 20, fontWeight: '800' }}>
              {cur} {money(l.owedToMe)}
            </Text>
          </View>
          {l.people.map((p) => (
            <View key={p.name} style={[s.rowBetween, { paddingLeft: 10, marginTop: 4 }]}>
              <Text style={{ color: t.sub }}>{p.name}</Text>
              <Text style={{ color: t.text }}>{money(p.amount)}</Text>
            </View>
          ))}
          {l.owedToMeToCheck !== 0 && (
            <View style={[s.rowBetween, { marginTop: 10 }]}>
              <Text style={{ color: t.sub }}>Maybe owed to me (to check)</Text>
              <Text style={{ color: t.warn, fontWeight: '700' }}>{money(l.owedToMeToCheck)}</Text>
            </View>
          )}
          {l.fromApp !== 0 && (
            <View style={[s.rowBetween, { marginTop: 10 }]}>
              <Text style={{ color: t.sub, flexShrink: 1 }}>Lent in the app, not in Lend & Borrow yet</Text>
              <Text style={{ color: t.text, fontWeight: '700' }}>{money(l.fromApp)}</Text>
            </View>
          )}
          <View style={[s.divider, { backgroundColor: t.line }]} />
          <View style={s.rowBetween}>
            <Text style={{ color: t.sub, fontSize: 15 }}>I owe</Text>
            <Text style={{ color: t.text, fontSize: 17, fontWeight: '700' }}>
              {cur} {money(l.iOwe + l.fromAppIOwe)}
            </Text>
          </View>
          {l.iOweToCheck !== 0 && (
            <View style={[s.rowBetween, { marginTop: 6 }]}>
              <Text style={{ color: t.sub }}>Maybe I owe (to check)</Text>
              <Text style={{ color: t.warn, fontWeight: '700' }}>{money(l.iOweToCheck)}</Text>
            </View>
          )}
        </>
      )}
    </Card>
  );
}

export default function StatsScreen(props: { t: StatsTheme; settings: Settings; pending: number }) {
  const { t, settings, pending } = props;
  const [metrics, setMetrics] = useState<Metrics | null>(null);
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
      const age = cached ? Date.now() - new Date(cached.generatedAt).getTime() : Infinity;
      if (!(age < STALE_MS)) refresh();
    })();
    return () => {
      alive = false;
    };
  }, [refresh]);

  const data = metrics?.byCurrency[cur];
  const currencies = metrics?.currencies.length ? metrics.currencies : ['SRD', 'USD'];

  return (
    <ScrollView
      contentContainerStyle={s.pad}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} />}
    >
      <View style={[s.rowBetween, { marginBottom: 12 }]}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {currencies.map((c) => (
            <Pill key={c} label={c} selected={cur === c} onPress={() => setCur(c)} t={t} />
          ))}
        </View>
        <Pressable onPress={refresh} disabled={loading}>
          <Text style={{ color: t.accent, fontWeight: '700' }}>{loading ? 'Loading...' : 'Refresh'}</Text>
        </Pressable>
      </View>

      <Text style={{ color: t.sub, fontSize: 13, marginBottom: 10 }}>
        {metrics ? `From the Google Sheet, ${ago(metrics.generatedAt)}.` : 'Nothing loaded yet.'}
        {pending > 0 ? ` ${pending} ${pending === 1 ? 'entry' : 'entries'} waiting to sync ${pending === 1 ? 'is' : 'are'} not counted yet.` : ''}
      </Text>
      {error ? (
        <Text style={{ color: metrics ? t.warn : t.bad, marginBottom: 10 }}>
          {metrics ? `Showing the saved copy. ${error}` : error}
        </Text>
      ) : null}

      {data && (
        <>
          <MonthCard t={t} data={data} cur={cur} />
          <CategoryCard key={`${cur}-${metrics?.generatedAt}`} t={t} data={data} cur={cur} />
          <TrendCard t={t} data={data} cur={cur} />
          <LendingCard t={t} data={data} cur={cur} />
          <Text style={{ color: t.sub, fontSize: 12 }}>
            Counts Expense and Income entries from the Transactions and Inbox tabs. Business investments and
            moving money between your own accounts are left out. Money owed comes from the Lend & Borrow tab.
            SRD and USD are never added together.
          </Text>
        </>
      )}
      {metrics && !data && <Text style={{ color: t.sub }}>No {cur} entries in the Sheet.</Text>}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  pad: { padding: 14, paddingBottom: 30 },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, marginBottom: 14 },
  cardTitle: { fontSize: 17, fontWeight: '800', marginBottom: 12 },
  pill: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  compareRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  divider: { height: 1, marginVertical: 10 },
  monthPicker: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14, marginBottom: 14 },
  arrow: { width: 44, height: 40, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  track: { height: 8, borderRadius: 4, marginTop: 4, overflow: 'hidden' },
  bar: { height: 8, borderRadius: 4 },
  legend: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  dot: { width: 10, height: 10, borderRadius: 5, marginRight: 6 },
  chart: { flexDirection: 'row', height: 130, alignItems: 'flex-end', marginBottom: 10 },
  chartCol: { flex: 1, alignItems: 'center' },
  chartBars: { flexDirection: 'row', alignItems: 'flex-end', height: 110, gap: 1 },
  chartBar: { width: 7, borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  trendRow: { borderTopWidth: 1, paddingVertical: 6 },
});
