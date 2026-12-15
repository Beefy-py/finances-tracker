// Colors for the light and dark look. The app follows the phone's setting,
// so both must work: light by day, dark at night.
//
// accent       the green fill (buttons, hero card, active pills)
// accentInk    green for text and thin marks; darker in light mode and
//              brighter in dark mode so it stays readable on the background
// accentSoft   a pale green wash behind green text
// onAccent     text on top of the green fill

export const ACCENT = '#3FA428';

export function makeTheme(dark: boolean) {
  return dark
    ? {
        dark: true,
        bg: '#0d100e',
        card: '#171b18',
        raised: '#1f2420',
        text: '#f1f4f0',
        sub: '#97a196',
        line: '#262c27',
        accent: ACCENT,
        accentInk: '#6fcf55',
        accentSoft: '#1d2e19',
        onAccent: '#ffffff',
        chip: '#222823',
        good: '#6fcf55',
        warn: '#f2b23e',
        bad: '#ff7a70',
        shadow: '#000000',
      }
    : {
        dark: false,
        bg: '#f2f4f0',
        card: '#ffffff',
        raised: '#f7f8f6',
        text: '#141a15',
        sub: '#6a7469',
        line: '#e5e9e3',
        accent: ACCENT,
        accentInk: '#2c7d1a',
        accentSoft: '#e5f3df',
        onAccent: '#ffffff',
        chip: '#eef1ec',
        good: '#2c7d1a',
        warn: '#b45f06',
        bad: '#d63a30',
        shadow: '#1b2a17',
      };
}

export type Theme = ReturnType<typeof makeTheme>;

// A soft drop shadow for cards. Android uses elevation, iOS the shadow props.
export function lift(t: Theme, level: 1 | 2 = 1) {
  if (t.dark) return {};
  return {
    shadowColor: t.shadow,
    shadowOpacity: level === 1 ? 0.06 : 0.12,
    shadowRadius: level === 1 ? 12 : 20,
    shadowOffset: { width: 0, height: level === 1 ? 4 : 8 },
    elevation: level === 1 ? 2 : 6,
  };
}
