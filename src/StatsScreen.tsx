import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Settings } from './constants';
import { Theme } from './theme';
import { Button, Card as UiCard, Hero, HeroPill, RoundButton, Segmented } from './ui';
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

const STALE_MS = 15 * 60 * 1000;
const TREND_MONTHS = 12;

function Card({ t, title, children }: { t: Theme; title: string; children: React.ReactNode }) {
  return (
    <UiCard t={t}>
      <Text style={[s.cardTitle, { color: t.text }]}>{title}</Text>
      {children}
    </UiCard>
  );
}

function changeText(now: number, before: number, beforeLabel: string): { text: string; up: boolean; same: boolean } {
  const c = change(now, before);
  if (c.diff === 0) return { text: `same as ${beforeLabel}`, up: false, same: true };
  return { text: `${c.up ? '+' : '-'}${money(c.diff)} vs ${beforeLabel}`, up: c.up, same: false };
}

function Tile(props: {
  t: Theme;
  label: string;
  value: number;
  before: number;
  cur: string;
  goodWhenUp: boolean;
  beforeLabel: string;
}) {
  const { t, label, value, before, cur, goodWhenUp, beforeLabel } = props;
  const c = changeText(value, before, beforeLabel);
  const color = c.same ? t.sub : c.up === goodWhenUp ? t.good : t.bad;
  return (
    <UiCard t={t} style={s.tile}>
      <Text style={{ color: t.sub, fontSize: 13, fontWeight: '600' }}>{label}</Text>
      <Text style={{ color: t.text, fontSize: 22, fontWeight: '800', marginTop: 8 }} numberOfLines={1} adjustsFontSizeToFit>
        {cur} {money(value)}
      </Text>
      <Text style={{ color, fontSize: 12, marginTop: 4 }}>{c.text}</Text>
    </UiCard>
  );
}

function MonthCard({ t, data, cur }: { t: Theme; data: CurrencyMetrics; cur: string }) {
  const ms = data.months;
  const now = ms[ms.length - 1];
  const prev = ms[ms.length - 2] ?? { income: 0, spent: 0, month: '', categories: [] };
  const prevLabel = prev.month ? monthLabel(prev.month, true) : 'last month';
  const left = now.income - now.spent;
  const c = changeText(left, prev.income - prev.spent, prevLabel);
  return (
    <>
      <Hero t={t}>
        <Text style={s.heroLabel}>Left this month · {monthLabel(now.month)}</Text>
        <Text style={s.heroAmount} numberOfLines={1} adjustsFontSizeToFit>
          {left < 0 ? '-' : ''}
          {cur} {money(Math.abs(left))}
        </Text>
        <View style={{ flexDirection: 'row', marginTop: 12 }}>
          <HeroPill>{c.text}</HeroPill>
        </View>
      </Hero>
      <View style={s.tiles}>
        <Tile t={t} label="Income" value={now.income} before={prev.income} cur={cur} goodWhenUp beforeLabel={prevLabel} />
        <Tile t={t} label="Spent" value={now.spent} before={prev.spent} cur={cur} goodWhenUp={false} beforeLabel={prevLabel} />
      </View>
    </>
  );
}

function CategoryCard({ t, data, cur }: { t: Theme; data: CurrencyMetrics; cur: string }) {
  const ms = data.months;
  const [index, setIndex] = useState(ms.length - 1);
  const i = Math.min(index, ms.length - 1);
  const m = ms[i];
  const top = m.categories[0]?.amount ?? 0;
  return (
    <Card t={t} title="Spending by category">
      <View style={s.monthPicker}>
        <RoundButton label="<" disabled={i <= 0} onPress={() => setIndex(i - 1)} t={t} />
        <Text style={{ color: t.text, fontSize: 17, fontWeight: '700', minWidth: 120, textAlign: 'center' }}>
          {monthLabel(m.month)}
        </Text>
        <RoundButton label=">" disabled={i >= ms.length - 1} onPress={() => setIndex(i + 1)} t={t} />
      </View>
      {m.categories.length === 0 && <Text style={{ color: t.sub }}>No spending in {cur} this month.</Text>}
      {m.categories.map((c, n) => {
        const pct = m.spent > 0 ? Math.round((c.amount / m.spent) * 100) : 0;
        return (
          <View key={c.name} style={{ marginBottom: 14 }}>
            <View style={s.rowBetween}>
              <Text style={{ color: t.text, flexShrink: 1, fontWeight: '600' }}>{c.name}</Text>
              <Text style={{ color: t.text, fontWeight: '800' }}>{money(c.amount)}</Text>
            </View>
            <View style={[s.rowBetween, { marginTop: 6 }]}>
              <View style={[s.track, { backgroundColor: t.chip }]}>
                <View
                  style={[
                    s.bar,
                    {
                      backgroundColor: t.accent,
                      opacity: n === 0 ? 1 : 0.55,
                      width: `${top > 0 ? Math.max(3, (c.amount / top) * 100) : 0}%`,
                    },
                  ]}
                />
              </View>
              <Text style={{ color: t.sub, fontSize: 12, width: 36, textAlign: 'right' }}>{pct}%</Text>
            </View>
          </View>
        );
      })}
      {m.categories.length > 0 && (
        <View style={[s.totalRow, { backgroundColor: t.raised }]}>
          <Text style={{ color: t.sub, fontWeight: '700' }}>Total</Text>
          <Text style={{ color: t.text, fontWeight: '800', fontSize: 16 }}>
            {cur} {money(m.spent)}
          </Text>
        </View>
      )}
    </Card>
  );
}

function TrendCard({ t, data, cur }: { t: Theme; data: CurrencyMetrics; cur: string }) {
  const ms = data.months.slice(-TREND_MONTHS);
  const max = Math.max(1, ...ms.map((m) => Math.max(m.income, m.spent)));
  const withData = ms.filter((m) => m.income > 0 || m.spent > 0);
  const avgSpent = withData.length ? withData.reduce((a, m) => a + m.spent, 0) / withData.length : 0;
  const avgIncome = withData.length ? withData.reduce((a, m) => a + m.income, 0) / withData.length : 0;
  const last = ms.length - 1;
  return (
    <Card t={t} title={`Income vs spending · ${ms.length} months`}>
      <View style={s.legend}>
        <View style={[s.dot, { backgroundColor: t.accent }]} />
        <Text style={{ color: t.sub, marginRight: 14 }}>Income</Text>
        <View style={[s.dot, { backgroundColor: t.bad }]} />
        <Text style={{ color: t.sub }}>Spent</Text>
      </View>
      {/* Income grows up from the middle line, spending grows down. */}
      <View style={s.chart}>
        {ms.map((m, n) => (
          <View key={m.month} style={[s.chartCol, { opacity: n === last ? 1 : 0.5 }]}>
            <View style={s.half}>
              <View style={[s.upBar, { backgroundColor: t.accent, height: `${(m.income / max) * 100}%` }]} />
            </View>
            <View style={[s.axis, { backgroundColor: t.line }]} />
            <View style={[s.half, { justifyContent: 'flex-start' }]}>
              <View style={[s.downBar, { backgroundColor: t.bad, height: `${(m.spent / max) * 100}%` }]} />
            </View>
            <Text style={{ color: n === last ? t.text : t.sub, fontSize: 10, marginTop: 4, fontWeight: n === last ? '800' : '400' }}>
              {monthLabel(m.month, true).slice(0, 3)}
            </Text>
          </View>
        ))}
      </View>
      <View style={[s.rowBetween, s.tableHead]}>
        <Text style={{ color: t.sub, fontSize: 12, width: 76 }}>Month</Text>
        <Text style={{ color: t.sub, fontSize: 12, flex: 1, textAlign: 'right' }}>In</Text>
        <Text style={{ color: t.sub, fontSize: 12, flex: 1, textAlign: 'right' }}>Out</Text>
        <Text style={{ color: t.sub, fontSize: 12, flex: 1, textAlign: 'right' }}>Left</Text>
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
      <Text style={{ color: t.sub, marginTop: 12, fontSize: 13 }}>
        Average over months with entries: income {cur} {money(avgIncome)}, spent {cur} {money(avgSpent)}.
      </Text>
    </Card>
  );
}

function LendingCard({ t, data, cur }: { t: Theme; data: CurrencyMetrics; cur: string }) {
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

export default function StatsScreen(props: { t: Theme; settings: Settings; pending: number }) {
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
      refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} colors={[t.accent]} tintColor={t.accent} />}
    >
      <View style={[s.rowBetween, { marginBottom: 12 }]}>
        <Segmented options={currencies} value={cur} onChange={setCur} t={t} style={{ flex: 1 }} />
        <Button label={loading ? 'Loading...' : 'Refresh'} disabled={loading} onPress={refresh} t={t} />
      </View>

      <Text style={{ color: t.sub, fontSize: 13, marginBottom: 12, marginHorizontal: 4 }}>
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
          <Text style={{ color: t.sub, fontSize: 12, marginHorizontal: 4 }}>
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
  pad: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 24 },
  cardTitle: { fontSize: 18, fontWeight: '800', marginBottom: 14 },
  heroLabel: { color: 'rgba(255,255,255,0.85)', fontSize: 14, fontWeight: '600' },
  heroAmount: { color: '#ffffff', fontSize: 36, fontWeight: '800', letterSpacing: -1, marginTop: 4 },
  tiles: { flexDirection: 'row', gap: 12 },
  tile: { flex: 1, padding: 16 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  divider: { height: 1, marginVertical: 12 },
  monthPicker: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14, marginBottom: 16 },
  track: { flex: 1, height: 10, borderRadius: 5, overflow: 'hidden' },
  bar: { height: 10, borderRadius: 5 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderRadius: 14, padding: 12, marginTop: 2 },
  legend: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  dot: { width: 10, height: 10, borderRadius: 5, marginRight: 6 },
  chart: { flexDirection: 'row', height: 170, marginBottom: 12 },
  chartCol: { flex: 1, alignItems: 'center' },
  half: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'flex-end' },
  upBar: { width: 12, borderTopLeftRadius: 6, borderTopRightRadius: 6, minHeight: 2 },
  downBar: { width: 12, borderBottomLeftRadius: 6, borderBottomRightRadius: 6, minHeight: 2 },
  axis: { height: 1, width: '100%' },
  tableHead: { paddingBottom: 6 },
  trendRow: { borderTopWidth: 1, paddingVertical: 8 },
});
