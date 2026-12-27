// Single source of truth for colors. Screens import from here instead of
// repeating hex values so a restyle happens in one place.
export const theme = {
  primary: '#8A3E1A',
  accent: '#C85A1C',
  bg: '#FAF7F4',
  card: '#FFFFFF',
  soft: '#F7E6D8',
  text: '#2F2A26',
  muted: '#6B625C',
  border: '#E8DED6',
  profit: '#1B7F4B',
  loss: '#C62828',
  warning: '#B45309',
} as const;

export type ThemeColor = keyof typeof theme;
