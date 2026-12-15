import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Settings } from './constants';
import { Theme } from './theme';
import { Button, Caption, Divider, ProgressLine, RoundButton, Segmented, SectionTitle, Skeleton } from './ui';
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
const TREND_MONTHS = 12;

function signed(n: number): string {
  return `${n < 0 ? '−' : ''}${money(Math.abs(n))}`;
}

function Explain({ text, t }: { text: string; t: Theme }) {
  return <Caption text={text} t={t} style={{ color: t.faint, fontSize: 13, marginTop: -6, marginBottom: 16 }} />;
}

// One plain sentence about the balance of a month.
function balanceSentence(income: number, spent: number, cur: string): string {
  const left = income - spent;
  if (income === 0 && spent === 0) return 'Nothing logged yet.';
  if (left > 0) return `You kept ${money(left)} ${cur} of what came in.`;
  if (left < 0) return `You spent ${money(-left)} ${cur} more than came in.`;
  return 'You spent exactly what came in.';
}

function Overview({ t, data, cur }: { t: Theme; data: CurrencyMetrics; cur: string }) {
  const ms = data.months;
  const now = ms[ms.length - 1];
  const prev = ms[ms.length - 2] ?? { income: 0, spent: 0, month: '', categories: [] };
  const left = now.income - now.spent;
  const prevLeft = prev.income - prev.spent;
  return (
    <View>
      <Caption text={`${monthLabel(now.month)} so far`} t={t} />
      <View style={s.pair}>
        <View style={{ flex: 1 }}>
          <Caption text="Came in" t={t} />
          <Text style={[s.mid, { color: t.text }]} numberOfLines={1} adjustsFontSizeToFit>
            {money(now.income)}
          </Text>
        </View>
        <View style={[s.vline, { backgroundColor: t.line }]} />
        <View style={{ flex: 1 }}>
          <Caption text="Went out" t={t} />
          <Text style={[s.mid, { color: t.text }]} numberOfLines={1} adjustsFontSizeToFit>
            {money(now.spent)}
          </Text>
        </View>
      </View>
      <Text style={[s.sentence, { color: left < 0 ? t.bad : left > 0 ? t.good : t.text }]}>
        {balanceSentence(now.income, now.spent, cur)}
      </Text>
      {prev.month ? (
        <Caption
          text={`${monthLabel(prev.month)}: ${money(prev.income)} in, ${money(prev.spent)} out, ${
            prevLeft >= 0 ? `kept ${money(prevLeft)}` : `${money(-prevLeft)} short`
          }.`}
          t={t}
          style={{ color: t.faint, marginTop: 4 }}
        />
      ) : null}
    </View>
  );
}

// Colors for the split bar: green first, then calm tones that read in light and dark.
const SLICE_COLORS = ['#3FA428', '#3d8bd4', '#e0a030', '#d0644f', '#9b7bd0'];

function Categories({ t, data, cur }: { t: Theme; data: CurrencyMetrics; cur: string }) {
  const ms = data.months;
  const [index, setIndex] = useState(ms.length - 1);
  const [showAll, setShowAll] = useState(false);
  const i = Math.min(index, ms.length - 1);
  const m = ms[i];
  const cats = m.categories;
  const main = cats.slice(0, SLICE_COLORS.length);
  const restTotal = cats.slice(SLICE_COLORS.length).reduce((a, c) => a + c.amount, 0);
  const slices = restTotal > 0 ? [...main, { name: 'Everything else', amount: restTotal }] : main;
  const color = (n: number) => SLICE_COLORS[n] ?? (t.dark ? '#4a524a' : '#c9cfc7');
  const listed = showAll ? cats : slices;
  return (
    <View>
      <SectionTitle
        text="Spending by category"
        t={t}
        right={
          <View style={s.monthPicker}>
            <RoundButton label="‹" disabled={i <= 0} onPress={() => setIndex(i - 1)} t={t} />
            <Text style={{ color: t.text, fontSize: 14, fontWeight: '500', minWidth: 76, textAlign: 'center' }}>
              {monthLabel(m.month, true)} {m.month.slice(0, 4)}
            </Text>
            <RoundButton label="›" disabled={i >= ms.length - 1} onPress={() => setIndex(i + 1)} t={t} />
          </View>
        }
      />
      <Explain text={`What your ${money(m.spent)} ${cur} of spending in ${monthLabel(m.month)} was for.`} t={t} />
      {cats.length === 0 && <Caption text={`No spending in ${cur} this month.`} t={t} />}
      {cats.length > 0 && (
        <View style={s.split}>
          {slices.map((c, n) => (
            <View
              key={c.name}
              style={{ flex: c.amount, backgroundColor: color(n), marginRight: n < slices.length - 1 ? 2 : 0 }}
            />
          ))}
        </View>
      )}
      {listed.map((c, n) => {
        const pct = m.spent > 0 ? Math.round((c.amount / m.spent) * 100) : 0;
        return (
          <View key={c.name} style={[s.rowBetween, { paddingVertical: 7 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 1 }}>
              <View style={[s.dot, { backgroundColor: showAll && n >= SLICE_COLORS.length ? color(99) : color(n) }]} />
              <Text style={{ color: t.text, fontSize: 15, flexShrink: 1 }}>{c.name}</Text>
            </View>
            <Text style={{ color: t.text, fontSize: 15 }}>
              {money(c.amount)}
              <Text style={{ color: t.faint }}>  {pct}%</Text>
            </Text>
          </View>
        );
      })}
      {restTotal > 0 && (
        <Pressable onPress={() => setShowAll(!showAll)} hitSlop={8} style={{ marginTop: 6 }}>
          <Text style={{ color: t.accentInk, fontWeight: '600', fontSize: 14 }}>
            {showAll ? 'Show fewer' : `Show all ${cats.length} categories`}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

// A simple bar chart; tap a bar to see that month's number.
function BarChart(props: {
  t: Theme;
  months: string[];
  values: number[];
  selected: number;
  onSelect: (n: number) => void;
  colorFor: (v: number) => string;
}) {
  const { t, months, values, selected, onSelect, colorFor } = props;
  const hasNegative = values.some((v) => v < 0);
  const maxUp = Math.max(0, ...values);
  const maxDown = Math.max(0, ...values.map((v) => -v));
  const span = Math.max(1, maxUp + maxDown);
  const upShare = hasNegative ? maxUp / span : 1;
  return (
    <View>
      <View style={[s.chart, { height: 130 }]}>
        {values.map((v, n) => {
          const on = n === selected;
          return (
            <Pressable key={months[n]} onPress={() => onSelect(n)} style={s.chartCol} hitSlop={4}>
              <View style={{ flex: upShare, width: '100%', alignItems: 'center', justifyContent: 'flex-end' }}>
                {v > 0 && (
                  <View
                    style={[s.upBar, { backgroundColor: colorFor(v), opacity: on ? 1 : 0.35, height: `${(v / (maxUp || 1)) * 100}%` }]}
                  />
                )}
              </View>
              {hasNegative && <View style={[s.axis, { backgroundColor: t.line }]} />}
              {hasNegative && (
                <View style={{ flex: 1 - upShare, width: '100%', alignItems: 'center', justifyContent: 'flex-start' }}>
                  {v < 0 && (
                    <View
                      style={[s.downBar, { backgroundColor: colorFor(v), opacity: on ? 1 : 0.35, height: `${(-v / (maxDown || 1)) * 100}%` }]}
                    />
                  )}
                </View>
              )}
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', marginTop: 6 }}>
        {months.map((m, n) => (
          <Text
            key={m}
            onPress={() => onSelect(n)}
            style={{
              flex: 1,
              textAlign: 'center',
              fontSize: 10,
              color: n === selected ? t.text : t.faint,
              fontWeight: n === selected ? '700' : '400',
            }}
          >
            {monthLabel(m, true).slice(0, 1)}
          </Text>
        ))}
      </View>
    </View>
  );
}

function Trend({ t, data, cur }: { t: Theme; data: CurrencyMetrics; cur: string }) {
  const ms = data.months.slice(-TREND_MONTHS);
  const months = ms.map((m) => m.month);
  const [spendSel, setSpendSel] = useState(ms.length - 1);
  const [netSel, setNetSel] = useState(ms.length - 1);
  const withData = ms.filter((m) => m.income > 0 || m.spent > 0);
  const avgSpent = withData.length ? withData.reduce((a, m) => a + m.spent, 0) / withData.length : 0;
  const nets = ms.map((m) => Math.round((m.income - m.spent) * 100) / 100);
  const sp = ms[spendSel];
  const nt = ms[netSel];
  const net = nets[netSel];
  return (
    <View>
      <View>
        <SectionTitle text="Spending per month" t={t} />
        <Explain text={`Everything that went out, per month. Tap a bar for its number.`} t={t} />
        <Text style={[s.chartValue, { color: t.text }]}>
          {money(sp.spent)} <Text style={{ color: t.sub, fontSize: 14 }}>{cur} in {monthLabel(sp.month)}</Text>
        </Text>
        <BarChart
          t={t}
          months={months}
          values={ms.map((m) => m.spent)}
          selected={spendSel}
          onSelect={setSpendSel}
          colorFor={() => t.accent}
        />
        <Caption text={`Average month: ${money(avgSpent)} ${cur}.`} t={t} style={{ color: t.faint, marginTop: 10 }} />
      </View>

      <View>
        <SectionTitle text="Kept or short" t={t} />
        <Explain text="Income minus spending. Green: you kept money. Red: you spent more than came in." t={t} />
        <Text style={[s.chartValue, { color: net < 0 ? t.bad : net > 0 ? t.good : t.text }]}>
          {net >= 0 ? `Kept ${money(net)}` : `${money(-net)} short`}{' '}
          <Text style={{ color: t.sub, fontSize: 14 }}>
            {cur} in {monthLabel(nt.month)}
          </Text>
        </Text>
        <Caption
          text={`${money(nt.income)} came in, ${money(nt.spent)} went out.`}
          t={t}
          style={{ color: t.faint, marginBottom: 10 }}
        />
        <BarChart
          t={t}
          months={months}
          values={nets}
          selected={netSel}
          onSelect={setNetSel}
          colorFor={(v) => (v < 0 ? t.bad : t.good)}
        />
        <Caption
          text={`${nets.filter((v) => v > 0).length} of ${nets.length} months you kept money.`}
          t={t}
          style={{ color: t.faint, marginTop: 10 }}
        />
      </View>
    </View>
  );
}

function Lending({ t, data, cur }: { t: Theme; data: CurrencyMetrics; cur: string }) {
  const l = data.lending;
  const nothing =
    !l.owedToMe && !l.owedToMeToCheck && !l.iOwe && !l.iOweToCheck && !l.fromApp && !l.fromAppIOwe;
  const line = (label: string, value: string, color = t.text, strong = false) => (
    <View style={[s.rowBetween, { paddingVertical: 6 }]}>
      <Text style={{ color: t.sub, fontSize: 15, flexShrink: 1 }}>{label}</Text>
      <Text style={{ color, fontSize: strong ? 17 : 15, fontWeight: strong ? '600' : '400' }}>{value}</Text>
    </View>
  );
  return (
    <View>
      <SectionTitle text="Money owed" t={t} />
      <Explain text="Open loans from the Lend & Borrow tab." t={t} />
      {nothing && <Caption text={`Nothing open in ${cur}.`} t={t} />}
      {!nothing && (
        <>
          {line('Owed to me', `${money(l.owedToMe)} ${cur}`, t.text, true)}
          {l.people.map((p) => (
            <View key={p.name} style={[s.rowBetween, { paddingLeft: 12, paddingVertical: 3 }]}>
              <Caption text={p.name} t={t} />
              <Caption text={money(p.amount)} t={t} style={{ color: t.text }} />
            </View>
          ))}
          {l.owedToMeToCheck !== 0 && line('Maybe owed to me (to check)', money(l.owedToMeToCheck), t.warn)}
          {l.fromApp !== 0 && line('Lent in the app, not in Lend & Borrow yet', money(l.fromApp))}
          <Divider t={t} style={{ marginVertical: 8 }} />
          {line('I owe', `${money(l.iOwe + l.fromAppIOwe)} ${cur}`, t.text, true)}
          {l.iOweToCheck !== 0 && line('Maybe I owe (to check)', money(l.iOweToCheck), t.warn)}
        </>
      )}
    </View>
  );
}

// Grey shapes in the place of the real numbers while the first copy loads.
function StatsSkeleton({ t }: { t: Theme }) {
  const heights = [40, 62, 35, 80, 55, 70, 45, 90, 60, 50, 75, 66];
  return (
    <View>
      <Skeleton t={t} width={110} height={12} />
      <Skeleton t={t} width={210} height={40} radius={10} style={{ marginTop: 10 }} />
      <Skeleton t={t} width={130} height={12} style={{ marginTop: 10 }} />
      <View style={[s.pair, { gap: 24 }]}>
        <View style={{ flex: 1 }}>
          <Skeleton t={t} width={60} height={12} />
          <Skeleton t={t} width="80%" height={24} style={{ marginTop: 8 }} />
        </View>
        <View style={{ flex: 1 }}>
          <Skeleton t={t} width={60} height={12} />
          <Skeleton t={t} width="80%" height={24} style={{ marginTop: 8 }} />
        </View>
      </View>
      <Skeleton t={t} width={120} height={16} style={{ marginTop: 40, marginBottom: 18 }} />
      {[0.9, 0.6, 0.4, 0.25].map((w) => (
        <View key={w} style={{ marginBottom: 18 }}>
          <Skeleton t={t} width="45%" height={12} />
          <Skeleton t={t} width={`${w * 100}%`} height={6} style={{ marginTop: 8 }} />
        </View>
      ))}
      <Skeleton t={t} width={140} height={16} style={{ marginTop: 24, marginBottom: 18 }} />
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 90, gap: 10 }}>
        {heights.map((h, n) => (
          <Skeleton key={n} t={t} width={10} height={h} radius={5} />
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

  return (
    <View style={{ flex: 1 }}>
      {/* Pull down to refresh: the thin green line shows the work instead of a spinner. */}
      <ProgressLine t={t} active={loading && !!metrics} style={{ marginHorizontal: 22 }} />
      <ScrollView
        contentContainerStyle={s.pad}
        refreshControl={<RefreshControl refreshing={false} onRefresh={refresh} colors={[t.accent]} tintColor={t.accent} />}
      >
        <View style={[s.rowBetween, { marginBottom: 10 }]}>
          <Segmented options={currencies} value={cur} onChange={setCur} t={t} style={{ width: 124 }} />
          <Pressable onPress={refresh} disabled={loading} hitSlop={10}>
            <Caption
              text={
                loading && metrics
                  ? 'Refreshing'
                  : metrics
                    ? `Updated ${ago(metrics.generatedAt)}`
                    : ''
              }
              t={t}
              style={{ color: loading ? t.accentInk : t.faint }}
            />
          </Pressable>
        </View>
        {pending > 0 ? (
          <Caption
            text={`${pending} ${pending === 1 ? 'entry' : 'entries'} waiting to sync ${pending === 1 ? 'is' : 'are'} not counted yet.`}
            t={t}
            style={{ color: t.warn, marginBottom: 6 }}
          />
        ) : null}
        {error && metrics ? <Caption text={`Showing the saved copy. ${error}`} t={t} style={{ color: t.warn, marginBottom: 6 }} /> : null}

        <View style={{ marginTop: 18 }}>
          {firstLoad && <StatsSkeleton t={t} />}

          {!firstLoad && !metrics && (
            <View style={s.empty}>
              <Text style={{ color: t.text, fontSize: 17, fontWeight: '600' }}>No stats yet</Text>
              <Caption text={error || 'Connect the Google Sheet in Settings.'} t={t} style={{ marginTop: 6, textAlign: 'center' }} />
              <Button label="Try again" onPress={refresh} t={t} style={{ marginTop: 18 }} />
            </View>
          )}

          {data && (
            <>
              <Overview t={t} data={data} cur={cur} />
              <Categories key={`${cur}-${metrics?.generatedAt}`} t={t} data={data} cur={cur} />
              <Trend t={t} data={data} cur={cur} />
              <Lending t={t} data={data} cur={cur} />
              <Caption
                text="Counts Expense and Income entries from the Transactions and Inbox tabs. Business investments and moving money between your own accounts are left out. Money owed comes from the Lend & Borrow tab. SRD and USD are never added together."
                t={t}
                style={{ color: t.faint, fontSize: 12, marginTop: 34 }}
              />
            </>
          )}
          {metrics && !data && <Caption text={`No ${cur} entries in the Sheet.`} t={t} />}
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  pad: { paddingHorizontal: 22, paddingTop: 10, paddingBottom: 28 },
  big: { fontSize: 44, fontWeight: '300', letterSpacing: -1.5, marginTop: 4, marginBottom: 2 },
  mid: { fontSize: 22, fontWeight: '400', letterSpacing: -0.5, marginTop: 4, marginBottom: 2 },
  pair: { flexDirection: 'row', gap: 18, marginTop: 12 },
  sentence: { fontSize: 17, fontWeight: '500', marginTop: 18 },
  split: { flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden', marginBottom: 14 },
  chartValue: { fontSize: 22, fontWeight: '400', letterSpacing: -0.5, marginBottom: 6 },
  vline: { width: StyleSheet.hairlineWidth },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  monthPicker: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  track: { height: 6, borderRadius: 3, marginTop: 8, overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3 },
  legend: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  chart: { flexDirection: 'row', height: 150, marginBottom: 6 },
  chartCol: { flex: 1, alignItems: 'center' },
  half: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'flex-end' },
  upBar: { width: 10, borderTopLeftRadius: 5, borderTopRightRadius: 5, minHeight: 2 },
  downBar: { width: 10, borderBottomLeftRadius: 5, borderBottomRightRadius: 5, minHeight: 2 },
  axis: { height: StyleSheet.hairlineWidth, width: '100%' },
  trendRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 8 },
  empty: { alignItems: 'center', paddingTop: 60, paddingHorizontal: 20 },
});
