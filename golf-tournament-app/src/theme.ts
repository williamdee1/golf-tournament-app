import { Platform } from 'react-native';

// The "Clubhouse" look: ivory ground, deep fairway green, a touch of brass, serif display type.
// Screens take their colours and fonts from here rather than hard-coding them.

export const colors = {
  ground: '#F5F1E6',
  surface: '#FFFDF8',
  surfaceSunk: '#F8F4EA',
  green: '#0F3B2C',
  greenStripe: '#124331',
  greenSoft: 'rgba(15,59,44,0.07)',
  ink: '#1C211D',
  muted: '#5F655F',
  placeholder: '#8C8F86',
  hairline: '#ECE6D8',
  border: '#E4DDCC',
  borderStrong: '#D9D1BF',
  cream: '#F5F1E6',
  creamMuted: 'rgba(245,241,230,0.8)',
  creamBorder: 'rgba(245,241,230,0.35)',
  brass: '#7D5B26',
  brassLight: '#C9A66B',
  danger: '#9B2C24',
  dangerSoft: '#F7E6E2',
  overlay: 'rgba(15,25,20,0.55)',
};

export const fonts = {
  // Cormorant Garamond for titles and numbers; Inter for everything else (loaded on the web by public/index.html)
  display: Platform.select({ web: '"Cormorant Garamond", Georgia, serif', ios: 'Georgia', default: 'serif' }),
  body: Platform.select({ web: 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', default: undefined }),
};

export const radius = {
  sm: 10,
  md: 14,
  lg: 16,
  pill: 999,
};

// Mown-fairway stripes behind the green headers. A web-only style; elsewhere the header is plain green.
export const stripes: any = Platform.OS === 'web'
  ? { backgroundImage: `repeating-linear-gradient(90deg, ${colors.green} 0px, ${colors.green} 30px, ${colors.greenStripe} 30px, ${colors.greenStripe} 60px)` }
  : {};

export const shadow = {
  shadowColor: colors.green,
  shadowOffset: { width: 0, height: 10 },
  shadowOpacity: 0.12,
  shadowRadius: 24,
  elevation: 4,
};
