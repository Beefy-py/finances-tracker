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
  change,
  fetchMetrics,
  loadCachedMetrics,
  monthLabel,
  saveCachedMetrics,
} from './metrics';

const STALE_MS = 15 * 60 * 1000;
const TREND_MONTHS = 12;

function changeText(now: number, before: number, beforeLabel: string): { text: string; up: boolean; same: boolean } {
  const c = change(now, before);
  if (c.diff === 0) return { text: `same as ${beforeLabel}`, up: false, same: true };
  return { text: `${c.up ? '+' : '−'}${money(c.diff)} vs ${beforeLabel}`, up: c.up, same: false };
}

function signed(n: number): string {
  return `${n < 0 ? '−' : ''}${money(Math.abs(n))}`;
}

function Overview({ t, data, cur }: { t: Theme; data: CurrencyMetrics; cur: string }) {
  const ms = data.months;
  const now = ms[ms.length - 1];
  const prev = ms[ms.length - 2] ?? { income: 0, spent: 0, month: '', categories: [] };
  const prevLabel = prev.month ? monthLabel(prev.month, true) : 'last month';
  const left = now.income - now.spent;
  const lc = changeText(left, prev.income - prev.spent, prevLabel);
  const ic = changeText(now.income, prev.income, prevLabel);
  const sc = changeText(now.spent, prev.spent, prevLabel);
  const tone = (c: typeof lc, goodWhenUp: boolean) => (c.same ? t.sub : c.up === goodWhenUp ? t.good : t.bad);
  return (
    <View>
      <Caption text={`Left in ${monthLabel(now.month)}`} t={t} />
      <Text style={[s.big, { color: left < 0 ? t.bad : t.text }]} numberOfLines={1} adjustsFontSizeToFit>
        {signed(left)}
        <Text style={{ color: t.sub, fontSize: 18, fontWeight: '400' }}> {cur}</Text>
      </Text>
      <Caption text={lc.text} t={t} style={{ color: tone(lc, true) }} />

      <View style={s.pair}>
        <View style={{ flex: 1 }}>
          <Caption text="Income" t={t} />
          <Text style={[s.mid, { color: t.text }]} numberOfLines={1} adjustsFontSizeToFit>
            {money(now.income)}
          </Text>
          <Caption text={ic.text} t={t} style={{ color: tone(ic, true), fontSize: 12 }} />
        </View>
        <View style={[s.vline, { backgroundColor: t.line }]} />
        <View style={{ flex: 1 }}>
          <Caption text="Spent" t={t} />
          <Text style={[s.mid, { color: t.text }]} numberOfLines={1} adjustsFontSizeToFit>
            {money(now.spent)}
          </Text>
          <Caption text={sc.text} t={t} style={{ color: tone(sc, false), fontSize: 12 }} />
        </View>
      </View>
    </View>
  );
}

function Categories({ t, data, cur }: { t: Theme; data: CurrencyMetrics; cur: string }) {
  const ms = data.months;
  const [index, setIndex] = useState(ms.length - 1);
  const i = Math.min(index, ms.length - 1);
  const m = ms[i];
  const top = m.categories[0]?.amount ?? 0;
  return (
    <View>
      <SectionTitle
        text="Where it went"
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
      {m.categories.length === 0 && <Caption text={`No spending in ${cur} this month.`} t={t} />}
      {m.categories.map((c, n) => {
        const pct = m.spent > 0 ? Math.round((c.amount / m.spent) * 100) : 0;
        return (
          <View key={c.name} style={{ marginBottom: 16 }}>
            <View style={s.rowBetween}>
              <Text style={{ color: t.text, flexShrink: 1, fontSize: 15 }}>{c.name}</Text>
              <Text style={{ color: t.text, fontSize: 15 }}>
                {money(c.amount)}
                <Text style={{ color: t.faint }}>  {pct}%</Text>
              </Text>
            </View>
            <View style={[s.track, { backgroundColor: t.surface }]}>
              <View
                style={[
                  s.bar,
                  {
                    backgroundColor: n === 0 ? t.accent : t.dark ? '#3c463b' : '#c9cfc7',
                    width: `${top > 0 ? Math.max(2, (c.amount / top) * 100) : 0}%`,
                  },
                ]}
              />
            </View>
          </View>
        );
      })}
      {m.categories.length > 0 && (
        <View style={[s.rowBetween, { marginTop: 2 }]}>
          <Caption text="Total" t={t} />
          <Text style={{ color: t.text, fontWeight: '600' }}>
            {money(m.spent)} {cur}
          </Text>
        </View>
      )}
    </View>
  );
}

function Trend({ t, data, cur }: { t: Theme; data: CurrencyMetrics; cur: string }) {
  const ms = data.months.slice(-TREND_MONTHS);
  const max = Math.max(1, ...ms.map((m) => Math.max(m.income, m.spent)));
  const withData = ms.filter((m) => m.income > 0 || m.spent > 0);
  const avgSpent = withData.length ? withData.reduce((a, m) => a + m.spent, 0) / withData.length : 0;
  const avgIncome = withData.length ? withData.reduce((a, m) => a + m.income, 0) / withData.length : 0;
  const last = ms.length - 1;
  const [showTable, setShowTable] = useState(false);
  return (
    <View>
      <SectionTitle
        text="Month by month"
        t={t}
        right={
          <View style={s.legend}>
            <View style={[s.dot, { backgroundColor: t.accent }]} />
            <Caption text="In" t={t} style={{ marginRight: 12 }} />
            <View style={[s.dot, { backgroundColor: t.bad }]} />
            <Caption text="Out" t={t} />
          </View>
        }
      />
      {/* Income grows up from the middle line, spending grows down. */}
      <View style={s.chart}>
        {ms.map((m, n) => (
          <View key={m.month} style={[s.chartCol, { opacity: n === last ? 1 : 0.45 }]}>
            <View style={s.half}>
              <View style={[s.upBar, { backgroundColor: t.accent, height: `${(m.income / max) * 100}%` }]} />
            </View>
            <View style={[s.axis, { backgroundColor: t.line }]} />
            <View style={[s.half, { justifyContent: 'flex-start' }]}>
              <View style={[s.downBar, { backgroundColor: t.bad, height: `${(m.spent / max) * 100}%` }]} />
            </View>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row' }}>
        {ms.map((m, n) => (
          <Text
            key={m.month}
            style={{ flex: 1, textAlign: 'center', fontSize: 10, color: n === last ? t.text : t.faint, fontWeight: n === last ? '600' : '400' }}
          >
            {monthLabel(m.month, true).slice(0, 3)}
          </Text>
        ))}
      </View>
      <Caption
        text={`On average ${money(avgIncome)} in and ${money(avgSpent)} out per month (${cur}).`}
        t={t}
        style={{ marginTop: 14 }}
      />
      <Pressable onPress={() => setShowTable(!showTable)} hitSlop={8} style={{ marginTop: 12 }}>
        <Text style={{ color: t.accentInk, fontWeight: '600', fontSize: 14 }}>
          {showTable ? 'Hide the numbers' : 'Show the numbers'}
        </Text>
      </Pressable>
      {showTable && (
        <View style={{ marginTop: 10 }}>
          <View style={[s.rowBetween, { paddingBottom: 6 }]}>
            <Text style={{ color: t.faint, fontSize: 12, width: 70 }}>Month</Text>
            <Text style={{ color: t.faint, fontSize: 12, flex: 1, textAlign: 'right' }}>In</Text>
            <Text style={{ color: t.faint, fontSize: 12, flex: 1, textAlign: 'right' }}>Out</Text>
            <Text style={{ color: t.faint, fontSize: 12, flex: 1, textAlign: 'right' }}>Left</Text>
          </View>
          {[...ms].reverse().map((m) => {
            const net = m.income - m.spent;
            return (
              <View key={m.month} style={[s.rowBetween, s.trendRow, { borderTopColor: t.line }]}>
                <Text style={{ color: t.sub, width: 70 }}>
                  {monthLabel(m.month, true)} {m.month.slice(2, 4)}
                </Text>
                <Text style={{ color: t.text, flex: 1, textAlign: 'right' }}>{money(m.income)}</Text>
                <Text style={{ color: t.text, flex: 1, textAlign: 'right' }}>{money(m.spent)}</Text>
                <Text style={{ color: net < 0 ? t.bad : t.text, flex: 1, textAlign: 'right', fontWeight: '600' }}>
                  {signed(net)}
                </Text>
              </View>
            );
          })}
        </View>
      )}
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
  pair: { flexDirection: 'row', gap: 18, marginTop: 26 },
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
