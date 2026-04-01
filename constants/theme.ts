export const Palette = {
  background: '#000000',
  surface: '#1C1C1E',
  surfaceElevated: '#232326',
  surfaceMuted: '#2C2C2F',
  accent: '#FF453A',
  accentStrong: '#FF6B5E',
  gold: '#F0A318',
  goldSurface: '#2D210B',
  text: '#FFFFFF',
  textMuted: '#8E8E93',
  line: '#2A2A2E',
  shadow: 'rgba(0,0,0,0.36)',
  success: '#30D158',
  purple: '#7C5CFF',
  aqua: '#20E4C7',
  yellow: '#F8C341',
} as const;

export const Colors = {
  light: {
    text: Palette.text,
    background: Palette.background,
    tint: Palette.accent,
    icon: Palette.textMuted,
    tabIconDefault: 'rgba(157,176,194,0.7)',
    tabIconSelected: Palette.accent,
    card: Palette.surface,
    border: Palette.line,
    notification: Palette.accentStrong,
  },
  dark: {
    text: Palette.text,
    background: Palette.background,
    tint: Palette.accent,
    icon: Palette.textMuted,
    tabIconDefault: 'rgba(157,176,194,0.7)',
    tabIconSelected: Palette.accent,
    card: Palette.surface,
    border: Palette.line,
    notification: Palette.accentStrong,
  },
};

export const FontFamilies = {
  light: 'TalentFS-Light',
  regular: 'TalentFS-Regular',
} as const;

export const Fonts = {
  sans: FontFamilies.light,
  display: FontFamilies.regular,
  mono: FontFamilies.regular,
  light: FontFamilies.light,
  regular: FontFamilies.regular,
} as const;
