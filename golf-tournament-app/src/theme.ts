import { Platform } from 'react-native';

// The "Clubhouse" look: deep fairway green on plain paper, laid out like a printed scorecard. Thin rules,
// square corners, one sturdy typeface for names and figures, and Caslon kept for titles.
// Brass marks one thing at a time: the current hole, or the leader.
// Screens take their colours and fonts from here rather than hard-coding them.

export const colors = {
  ground: '#F1F3EE',
  surface: '#FFFFFF',
  surfaceSunk: '#F6F7F4',
  green: '#0F3B2C',
  greenSoft: '#E7EDE9',
  ink: '#17201B',
  muted: '#59635C',
  placeholder: '#8B948D',
  hairline: '#E6E9E3',
  border: '#D9DED6',
  borderStrong: '#BCC5BC',
  onGreen: '#FFFFFF',
  onGreenMuted: '#CFD9D3',
  onGreenBorder: 'rgba(255,255,255,0.32)',
  brass: '#8A6420',
  brassLight: '#D0AC6B',
  brassSoft: '#F7F1E4',
  danger: '#A3322A',
  dangerSoft: '#F8EAE7',
  overlay: 'rgba(15,25,20,0.5)',
};

export const fonts = {
  // Loaded on the web by public/index.html
  title: Platform.select({ web: '"Libre Caslon Text", Georgia, serif', ios: 'Georgia', default: 'serif' }),
  body: Platform.select({ web: '"Libre Franklin", "Helvetica Neue", Arial, sans-serif', default: undefined }),
};

export const radius = {
  sm: 4,
  control: 6,
  card: 8,
};
