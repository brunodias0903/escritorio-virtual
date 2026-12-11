/**
 * Sistema tipográfico oficial do Design System Liquid Glass Monocromático:
 * - Plus Jakarta Sans: títulos, cabeçalhos e display geométricos limpos
 * - Instrument Sans: corpo, menus, mensagens e rótulos de alta legibilidade
 * - Source Code Pro: contadores, horários, códigos e atalhos (tabular-nums)
 */

export const FONT_FAMILIES = {
  /** Fonte padrão de interface e leitura contínua. */
  sans: "'Instrument Sans', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  /** Fonte para títulos de destaque, cabeçalhos e marca. */
  display:
    "'Plus Jakarta Sans', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  /** Fonte monoespaçada para códigos, horários, contadores e atalhos. */
  mono: "'Source Code Pro', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
  /** Nome da família para consumo em React Native. */
  nativeSans: 'InstrumentSans',
} as const;

export const FONT_SIZES = {
  '2xs': 10,
  xs: 11,
  sm: 12,
  base: 13,
  md: 14,
  lg: 15,
  xl: 18,
  '2xl': 24,
  '3xl': 28,
  '4xl': 40,
} as const;

export const FONT_WEIGHTS = {
  regular: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
  extrabold: 800,
} as const;

export const LINE_HEIGHTS = {
  none: 1,
  tight: 1.15,
  snug: 1.3,
  normal: 1.43,
  relaxed: 1.55,
} as const;

export const LETTER_SPACINGS = {
  tighter: '-0.02em',
  tight: '-0.015em',
  snug: '-0.01em',
  normal: '0em',
  wide: '0.02em',
  wider: '0.06em',
} as const;

export type TextStyleToken = {
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  lineHeight: number;
  letterSpacing: string;
  textTransform?: 'uppercase' | 'none';
};

export const TEXT_STYLES = {
  display: {
    fontFamily: FONT_FAMILIES.display,
    fontSize: FONT_SIZES['4xl'],
    fontWeight: FONT_WEIGHTS.bold,
    lineHeight: 1.15,
    letterSpacing: '-0.75px',
  },
  headingLg: {
    fontFamily: FONT_FAMILIES.display,
    fontSize: FONT_SIZES['2xl'],
    fontWeight: FONT_WEIGHTS.semibold,
    lineHeight: 1.25,
    letterSpacing: '-0.4px',
  },
  headingMd: {
    fontFamily: FONT_FAMILIES.display,
    fontSize: FONT_SIZES.xl,
    fontWeight: FONT_WEIGHTS.semibold,
    lineHeight: 1.33,
    letterSpacing: '-0.2px',
  },
  headingSm: {
    fontFamily: FONT_FAMILIES.display,
    fontSize: FONT_SIZES.lg,
    fontWeight: FONT_WEIGHTS.semibold,
    lineHeight: 1.33,
    letterSpacing: '-0.1px',
  },
  body: {
    fontFamily: FONT_FAMILIES.sans,
    fontSize: FONT_SIZES.md,
    fontWeight: FONT_WEIGHTS.regular,
    lineHeight: 1.43,
    letterSpacing: LETTER_SPACINGS.normal,
  },
  bodyMedium: {
    fontFamily: FONT_FAMILIES.sans,
    fontSize: FONT_SIZES.md,
    fontWeight: FONT_WEIGHTS.medium,
    lineHeight: 1.43,
    letterSpacing: LETTER_SPACINGS.normal,
  },
  bodySm: {
    fontFamily: FONT_FAMILIES.sans,
    fontSize: FONT_SIZES.base,
    fontWeight: FONT_WEIGHTS.regular,
    lineHeight: 1.38,
    letterSpacing: LETTER_SPACINGS.normal,
  },
  label: {
    fontFamily: FONT_FAMILIES.sans,
    fontSize: FONT_SIZES.base,
    fontWeight: FONT_WEIGHTS.semibold,
    lineHeight: 1.23,
    letterSpacing: LETTER_SPACINGS.normal,
  },
  caption: {
    fontFamily: FONT_FAMILIES.sans,
    fontSize: FONT_SIZES.xs,
    fontWeight: FONT_WEIGHTS.medium,
    lineHeight: 1.27,
    letterSpacing: '0.2px',
  },
  overline: {
    fontFamily: FONT_FAMILIES.sans,
    fontSize: FONT_SIZES.xs,
    fontWeight: FONT_WEIGHTS.semibold,
    lineHeight: 1.27,
    letterSpacing: LETTER_SPACINGS.wider,
    textTransform: 'uppercase',
  },
  micro: {
    fontFamily: FONT_FAMILIES.mono,
    fontSize: FONT_SIZES.xs,
    fontWeight: FONT_WEIGHTS.medium,
    lineHeight: 1.27,
    letterSpacing: LETTER_SPACINGS.normal,
  },
} as const satisfies Record<string, TextStyleToken>;

export type TypographyTokens = {
  families: typeof FONT_FAMILIES;
  sizes: typeof FONT_SIZES;
  weights: typeof FONT_WEIGHTS;
  lineHeights: typeof LINE_HEIGHTS;
  letterSpacings: typeof LETTER_SPACINGS;
  styles: typeof TEXT_STYLES;
};

export const TYPOGRAPHY: TypographyTokens = {
  families: FONT_FAMILIES,
  sizes: FONT_SIZES,
  weights: FONT_WEIGHTS,
  lineHeights: LINE_HEIGHTS,
  letterSpacings: LETTER_SPACINGS,
  styles: TEXT_STYLES,
};
