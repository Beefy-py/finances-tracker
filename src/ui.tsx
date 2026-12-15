// Small building blocks shared by the screens, so every screen has the same
// quiet look: plain background, hairlines, and few colors.
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  DimensionValue,
  Easing,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { Theme } from './theme';

// ---------- text ----------

export function Caption({ text, t, style }: { text: string; t: Theme; style?: StyleProp<any> }) {
  return <Text style={[u.caption, { color: t.sub }, style]}>{text}</Text>;
}

export function SectionTitle({ text, t, right }: { text: string; t: Theme; right?: React.ReactNode }) {
  return (
    <View style={u.sectionRow}>
      <Text style={[u.sectionTitle, { color: t.text }]}>{text}</Text>
      {right}
    </View>
  );
}

export function Divider({ t, style }: { t: Theme; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: t.line }, style]} />;
}

// ---------- controls ----------

export function Chip(props: { label: string; selected: boolean; onPress: () => void; t: Theme }) {
  const { label, selected, onPress, t } = props;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        u.chip,
        { backgroundColor: selected ? t.accent : t.surface, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <Text style={{ color: selected ? t.onAccent : t.text, fontSize: 15, fontWeight: selected ? '600' : '400' }}>
        {label}
      </Text>
    </Pressable>
  );
}

// A quiet switch where exactly one option is on, like SRD | USD.
export function Segmented<T extends string>(props: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  t: Theme;
  style?: StyleProp<ViewStyle>;
}) {
  const { options, value, onChange, t, style } = props;
  return (
    <View style={[u.segTrack, { backgroundColor: t.surface }, style]}>
      {options.map((o) => {
        const on = o === value;
        return (
          <Pressable
            key={o}
            onPress={() => onChange(o)}
            style={[u.segItem, on && { backgroundColor: t.dark ? t.line : t.bg }]}
          >
            <Text style={{ color: on ? t.text : t.sub, fontWeight: on ? '600' : '400', fontSize: 14 }}>{o}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Button(props: {
  label: string;
  onPress: () => void;
  t: Theme;
  kind?: 'primary' | 'plain';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { label, onPress, t, kind = 'plain', disabled, style } = props;
  const primary = kind === 'primary';
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        u.button,
        { backgroundColor: primary ? t.accent : t.surface, opacity: disabled ? 0.45 : pressed ? 0.75 : 1 },
        style,
      ]}
    >
      <Text style={{ color: primary ? t.onAccent : t.text, fontWeight: '600', fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}

export function RoundButton(props: { label: string; onPress: () => void; disabled?: boolean; t: Theme }) {
  const { label, onPress, disabled, t } = props;
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={[u.round, { backgroundColor: t.surface, opacity: disabled ? 0.3 : 1 }]}
    >
      <Text style={{ color: t.text, fontSize: 17, fontWeight: '500' }}>{label}</Text>
    </Pressable>
  );
}

// A form row: label on the left, current value on the right. Tapping it
// opens the picker given as children right below it.
export function PickerRow(props: {
  label: string;
  value: string;
  open: boolean;
  onToggle: () => void;
  t: Theme;
  children?: React.ReactNode;
}) {
  const { label, value, open, onToggle, t, children } = props;
  return (
    <View>
      <Pressable onPress={onToggle} style={({ pressed }) => [u.pickerRow, { opacity: pressed ? 0.6 : 1 }]}>
        <Text style={{ color: t.sub, fontSize: 15 }}>{label}</Text>
        <View style={u.pickerValue}>
          <Text style={{ color: t.text, fontSize: 15, fontWeight: '500', flexShrink: 1 }} numberOfLines={1}>
            {value}
          </Text>
          <Text style={{ color: t.faint, fontSize: 16, transform: [{ rotate: open ? '90deg' : '0deg' }] }}>›</Text>
        </View>
      </Pressable>
      {open ? <View style={{ paddingBottom: 14 }}>{children}</View> : null}
      <Divider t={t} />
    </View>
  );
}

// ---------- loading ----------

function useLoop(from: number, to: number, ms: number) {
  const v = useRef(new Animated.Value(from)).current;
  useEffect(() => {
    const a = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: to, duration: ms, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(v, { toValue: from, duration: ms, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    a.start();
    return () => a.stop();
  }, [v, from, to, ms]);
  return v;
}

// A grey placeholder block that gently breathes while content loads.
export function Skeleton(props: {
  t: Theme;
  width?: DimensionValue;
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { t, width = '100%', height = 14, radius = 7, style } = props;
  const opacity = useLoop(0.45, 1, 750);
  return (
    <Animated.View
      style={[{ width, height, borderRadius: radius, backgroundColor: t.surface, opacity }, style]}
    />
  );
}

// A thin line with a green segment sliding across it, for work in the
// background (refreshing, checking). Keeps its height when idle so nothing
// jumps.
export function ProgressLine({ t, active, style }: { t: Theme; active: boolean; style?: StyleProp<ViewStyle> }) {
  const [width, setWidth] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active || width === 0) return;
    x.setValue(0);
    const a = Animated.loop(
      Animated.timing(x, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
    );
    a.start();
    return () => a.stop();
  }, [active, width, x]);
  const seg = width * 0.35;
  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[{ height: 2, borderRadius: 1, overflow: 'hidden', backgroundColor: active ? t.line : 'transparent' }, style]}
    >
      {active && width > 0 ? (
        <Animated.View
          style={{
            width: seg,
            height: 2,
            borderRadius: 1,
            backgroundColor: t.accent,
            transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [-seg, width] }) }],
          }}
        />
      ) : null}
    </View>
  );
}

// A status dot that pulses while busy.
export function StatusDot({ color, busy }: { color: string; busy: boolean }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!busy) {
      v.setValue(0);
      return;
    }
    const a = Animated.loop(
      Animated.timing(v, { toValue: 1, duration: 1000, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    );
    a.start();
    return () => a.stop();
  }, [busy, v]);
  return (
    <View style={u.dotBox}>
      {busy ? (
        <Animated.View
          style={[
            u.dot,
            u.dotRing,
            {
              backgroundColor: color,
              opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }),
              transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 2.6] }) }],
            },
          ]}
        />
      ) : null}
      <View style={[u.dot, { backgroundColor: color }]} />
    </View>
  );
}

export const u = StyleSheet.create({
  caption: { fontSize: 13 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 34, marginBottom: 12 },
  sectionTitle: { fontSize: 17, fontWeight: '600' },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999 },
  segTrack: { flexDirection: 'row', borderRadius: 999, padding: 3 },
  segItem: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 7, paddingHorizontal: 12, borderRadius: 999 },
  button: { paddingHorizontal: 18, paddingVertical: 12, borderRadius: 999, alignItems: 'center' },
  round: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  pickerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 16, gap: 16 },
  pickerValue: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  dotBox: { width: 8, height: 8, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dotRing: { position: 'absolute' },
});
