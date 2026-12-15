// Colors for the light and dark look. The app follows the phone's setting,
// so both must work: light by day, dark at night.
//
// The look is minimal: a plain background, hairlines instead of boxes, and
// green only where something can be tapped or something is good news.
//
// accent       the green fill (Save, selected chips)
// accentInk    green for text; darker in light mode and brighter in dark mode
//              so it stays readable on the background
// accentSoft   a pale green wash
// surface      a faint fill for inputs, chips and skeletons

export const ACCENT = '#3FA428';

export function makeTheme(dark: boolean) {
  return dark
    ? {
        dark: true,
        bg: '#0b0d0b',
        surface: '#171a17',
        text: '#eef1ed',
        sub: '#8e968d',
        faint: '#5b625a',
        line: '#222622',
        accent: ACCENT,
        accentInk: '#6fcf55',
        accentSoft: '#162313',
        onAccent: '#ffffff',
        good: '#6fcf55',
        warn: '#f2b23e',
        bad: '#ff7a70',
      }
    : {
        dark: false,
        bg: '#ffffff',
        surface: '#f3f4f2',
        text: '#111511',
        sub: '#6f766e',
        faint: '#a7ada6',
        line: '#ebedea',
        accent: ACCENT,
        accentInk: '#2c7d1a',
        accentSoft: '#eaf5e5',
        onAccent: '#ffffff',
        good: '#2c7d1a',
        warn: '#b45f06',
        bad: '#d63a30',
      };
}

export type Theme = ReturnType<typeof makeTheme>;
