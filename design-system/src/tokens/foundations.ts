/**
 * Fundações numéricas e de superfície compartilhadas entre Web (px) e React Native (dp).
 * Baseado no sistema Liquid Glass Monocromático (concentricidade rigorosa).
 */

export { FONT_SIZES } from './typography';

export const RADII = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 16,
  '2xl': 22,
  '3xl': 28,
  popover: 22,
  panel: 26,
  sheet: 28,
  mobileSheet: 32,
  pill: 9999,
} as const;

export const SPACING = {
  0.5: 2,
  1: 4,
  1.5: 6,
  2: 8,
  2.5: 10,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  7: 28,
  8: 32,
  10: 40,
  12: 48,
} as const;

export const BLUR = {
  sm: 12,
  md: 24,
  lg: 28,
  xl: 32,
} as const;

export const SIZES = {
  edgeFloat: 16,
  railWidth: 56,
  railBtn: 40,
  controlSm: 32,
  controlMd: 36,
  controlLg: 44,
  sidebarMin: 300,
  sidebarDefault: 340,
  sidebarMax: 460,
} as const;

export const Z_INDEX = {
  hud: 10,
  tiles: 15,
  bar: 20,
  popup: 30,
  tooltip: 40,
  panelOverlay: 50,
  modal: 60,
} as const;
