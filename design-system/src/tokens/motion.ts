/**
 * Tokens de movimento e curvas de animação do Design System Liquid Glass.
 * Valores numéricos em ms para reuso em Web e React Native.
 */

export const MOTION_DURATIONS = {
  /** Feedback imediato de toque/clique. */
  instant: 90,
  /** Hovers, bordas, troca de estado em botões e abas. */
  fast: 120,
  /** Saída limpa de superfícies, popovers e tooltips. */
  normal: 160,
  /** Entrada suave de painéis flutuantes, drawers e modais. */
  smooth: 240,
  /** Transições amplas de layout. */
  slow: 320,
} as const;

export const MOTION_EASINGS = {
  /** Mudanças de estado em botões e abas. */
  standard: 'ease-out',
  /** Entrada responsiva e suave para superfícies flutuantes e modais. */
  emphasized: 'cubic-bezier(0.2, 0, 0, 1)',
  /** Saída limpa e rápida para elementos fechando. */
  exit: 'cubic-bezier(0.3, 0, 1, 1)',
  /** Micro-impulso sutil para pílulas e indicadores ativos. */
  spring: 'cubic-bezier(0.34, 1.32, 0.64, 1)',
} as const;

export type MotionTokens = {
  durations: typeof MOTION_DURATIONS;
  easings: typeof MOTION_EASINGS;
};

export const MOTION: MotionTokens = {
  durations: MOTION_DURATIONS,
  easings: MOTION_EASINGS,
};
