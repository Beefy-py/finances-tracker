// Small building blocks shared by the screens, so every screen has the same
// rounded cards, pills and buttons.
import React from 'react';
import { Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Theme, lift } from './theme';

export function Card(props: { t: Theme; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { t, children, style } = props;
  return (
    <View
      style={[
        u.card,
        { backgroundColor: t.card, borderColor: t.dark ? t.line : t.card },
        lift(t),
        style,
      ]}
    >
      {children}
    </View>
  );
}

// The big green card at the top of a screen, with two soft circles in the
// corner as decoration.
export function Hero(props: { t: Theme; children: React.ReactNode }) {
  const { t, children } = props;
  return (
    <View style={[u.hero, { backgroundColor: t.accent }, lift(t, 2)]}>
      <View style={[u.blob, { width: 220, height: 220, top: -90, right: -70, backgroundColor: 'rgba(255,255,255,0.14)' }]} />
      <View style={[u.blob, { width: 150, height: 150, bottom: -70, right: 40, backgroundColor: 'rgba(10,60,0,0.18)' }]} />
      <View style={[u.blob, { width: 90, height: 90, top: 30, right: 120, backgroundColor: 'rgba(255,255,255,0.08)' }]} />
      {children}
    </View>
  );
}

// A small translucent pill for numbers on the hero card.
export function HeroPill({ children }: { children: React.ReactNode }) {
  return (
    <View style={u.heroPill}>
      <Text style={{ color: '#ffffff', fontWeight: '600', fontSize: 13 }}>{children}</Text>
    </View>
  );
}

export function Label({ text, t }: { text: string; t: Theme }) {
  return <Text style={[u.label, { color: t.sub }]}>{text}</Text>;
}

export function Chip(props: { label: string; selected: boolean; onPress: () => void; t: Theme }) {
  const { label, selected, onPress, t } = props;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        u.chip,
        { backgroundColor: selected ? t.accent : t.chip, opacity: pressed ? 0.75 : 1 },
      ]}
    >
      <Text style={{ color: selected ? t.onAccent : t.text, fontSize: 15, fontWeight: selected ? '700' : '500' }}>
        {label}
      </Text>
    </Pressable>
  );
}

// Pill switch where exactly one option is on, like Expenses | Income.
export function Segmented<T extends string>(props: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  t: Theme;
  style?: StyleProp<ViewStyle>;
}) {
  const { options, value, onChange, t, style } = props;
  return (
    <View style={[u.segTrack, { backgroundColor: t.chip }, style]}>
      {options.map((o) => {
        const on = o === value;
        return (
          <Pressable
            key={o}
            onPress={() => onChange(o)}
            style={[u.segItem, on && { backgroundColor: t.dark ? t.raised : t.card }, on && lift(t)]}
          >
            <Text style={{ color: on ? t.text : t.sub, fontWeight: on ? '800' : '600', fontSize: 15 }}>{o}</Text>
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
  kind?: 'primary' | 'soft';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { label, onPress, t, kind = 'soft', disabled, style } = props;
  const primary = kind === 'primary';
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        u.button,
        { backgroundColor: primary ? t.accent : t.accentSoft, opacity: disabled ? 0.4 : pressed ? 0.8 : 1 },
        style,
      ]}
    >
      <Text style={{ color: primary ? t.onAccent : t.accentInk, fontWeight: '700', fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}

// A round "<" or ">" button.
export function RoundButton(props: { label: string; onPress: () => void; disabled?: boolean; t: Theme }) {
  const { label, onPress, disabled, t } = props;
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={[u.round, { backgroundColor: t.chip, opacity: disabled ? 0.35 : 1 }]}
    >
      <Text style={{ color: t.text, fontSize: 18, fontWeight: '800' }}>{label}</Text>
    </Pressable>
  );
}

export const u = StyleSheet.create({
  card: { borderRadius: 24, padding: 18, marginBottom: 14, borderWidth: 1 },
  hero: { borderRadius: 28, padding: 20, marginBottom: 14, overflow: 'hidden' },
  blob: { position: 'absolute', borderRadius: 999 },
  heroPill: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  label: { fontSize: 13, fontWeight: '600', marginTop: 16, marginBottom: 8 },
  chip: { paddingHorizontal: 15, paddingVertical: 10, borderRadius: 999 },
  segTrack: { flexDirection: 'row', borderRadius: 999, padding: 4 },
  segItem: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 9, borderRadius: 999 },
  button: { paddingHorizontal: 18, paddingVertical: 12, borderRadius: 999, alignItems: 'center' },
  round: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
});
