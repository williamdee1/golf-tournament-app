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
  // Cormorant Garamond for titles and numbers; Inter for everything else (loaded on the web by loadWebFonts)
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

// Adds the Google Fonts stylesheet once (web only)
export const loadWebFonts = () => {
  if (Platform.OS !== 'web' || typeof document === 'undefined' || document.getElementById('caddie-fonts')) return;
  const link = document.createElement('link');
  link.id = 'caddie-fonts';
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap';
  document.head.appendChild(link);
  // Cormorant's default figures vary in height (5 drops below the line); scores read better level and
  // evenly spaced. Specific enough to beat react-native-web's own text class, whose `font` shorthand resets it.
  const style = document.createElement('style');
  style.textContent = 'div[class], span[class], input[class] { font-variant-numeric: lining-nums tabular-nums; }';
  document.head.appendChild(style);
};
