import {
  BLUR,
  FONT_FAMILIES,
  FONT_SIZES,
  FONT_WEIGHTS,
  LETTER_SPACINGS,
  LINE_HEIGHTS,
  MONOCHROME_THEME_COLORS,
  MOTION,
  RADII,
  SIZES,
  SPACING,
  TEXT_STYLES,
  THEME_PRESETS,
  TYPOGRAPHY,
  Z_INDEX,
  applyThemeCssVariables,
  contrastRatio,
  findPreset,
  resolveThemeTokens,
} from '@design-system';
import { describe, expect, it } from 'vitest';

describe('Design System (@voffice/design-system)', () => {
  it('define Instrument Sans, Plus Jakarta Sans e Source Code Pro na escala tipográfica', () => {
    expect(FONT_FAMILIES.sans).toContain('Instrument Sans');
    expect(FONT_FAMILIES.display).toContain('Plus Jakarta Sans');
    expect(FONT_FAMILIES.mono).toContain('Source Code Pro');
    expect(FONT_FAMILIES.nativeSans).toBe('InstrumentSans');

    expect(TYPOGRAPHY.sizes).toEqual(FONT_SIZES);
    expect(TYPOGRAPHY.weights).toEqual(FONT_WEIGHTS);
    expect(TYPOGRAPHY.lineHeights).toEqual(LINE_HEIGHTS);
    expect(TYPOGRAPHY.letterSpacings).toEqual(LETTER_SPACINGS);
    expect(TEXT_STYLES.display.fontSize).toBeGreaterThan(
      TEXT_STYLES.headingLg.fontSize,
    );
    expect(TEXT_STYLES.headingMd.fontSize).toBeGreaterThan(
      TEXT_STYLES.body.fontSize,
    );
    expect(TEXT_STYLES.overline.textTransform).toBe('uppercase');
  });

  it('expõe tokens de movimento, raios concêntricos Liquid Glass, blur, espaçamento e dimensões', () => {
    expect(MOTION.durations.smooth).toBeGreaterThan(MOTION.durations.fast);
    expect(MOTION.easings.emphasized).toContain('cubic-bezier');
    expect(RADII.popover).toBe(22);
    expect(RADII.panel).toBe(26);
    expect(RADII.sheet).toBe(28);
    expect(RADII.mobileSheet).toBe(32);
    expect(RADII.pill).toBe(9999);
    expect(BLUR.lg).toBe(28);
    expect(BLUR.xl).toBe(32);
    expect(SIZES.edgeFloat).toBe(16);
    expect(SIZES.railWidth).toBe(56);
    expect(SIZES.sidebarDefault).toBe(340);
    expect(SPACING[4]).toBe(16);
    expect(Z_INDEX.modal).toBeGreaterThan(Z_INDEX.panelOverlay);
  });

  it('resolve tokens monocromáticos Liquid Glass para qualquer preset legado nos modos dark e light', () => {
    for (const preset of THEME_PRESETS) {
      for (const mode of ['dark', 'light'] as const) {
        const tokens = resolveThemeTokens(
          preset.id,
          preset.colors,
          false,
          mode,
        );
        expect(tokens.mode).toBe(mode);
        expect(tokens.typography.families.sans).toContain('Instrument Sans');
        expect(tokens.typography.families.display).toContain(
          'Plus Jakarta Sans',
        );
        expect(tokens.motion.durations.smooth).toBe(MOTION.durations.smooth);
        expect(tokens.glass.bg).toContain('rgba');
        expect(tokens.glass.blur).toContain('blur(');
        expect(tokens.glass.specular).toContain('inset');
        expect(tokens.shadows.xl).toContain('rgba');
        expect(tokens.shadows.focus).toContain('0 0 0 3px');
        expect(tokens.feedback.dangerBg.length).toBeGreaterThan(0);
        expect(tokens.accent.main).toBe(MONOCHROME_THEME_COLORS[mode].accent);
      }
    }
  });

  it('garante contraste WCAG AA (>= 4.5:1) nos modos claro e escuro', () => {
    const base = findPreset('monochrome');
    for (const mode of ['light', 'dark'] as const) {
      const tokens = resolveThemeTokens('monochrome', base.colors, false, mode);
      expect(
        contrastRatio(tokens.text.primary, tokens.bg.surface),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(tokens.text.primary, tokens.bg.control),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(tokens.text.primary, tokens.bg.input),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(tokens.text.muted, tokens.bg.surfaceElevated),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(tokens.accent.onPrimary, tokens.accent.main),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(tokens.accent.link, tokens.bg.surfaceElevated),
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('aplica variáveis CSS Liquid Glass, cores monocromáticas, tipografia e dataset.theme em :root', () => {
    const applied: Record<string, string> = {};
    const dataset: Record<string, string> = {};
    const prevDocument = globalThis.document;
    globalThis.document = {
      documentElement: {
        dataset,
        style: {
          setProperty: (name: string, value: string) => {
            applied[name] = value;
          },
        },
      },
      querySelector: () => null,
    } as unknown as Document;

    try {
      const tokens = resolveThemeTokens(
        'monochrome',
        MONOCHROME_THEME_COLORS.dark,
        false,
        'dark',
      );
      applyThemeCssVariables(tokens);

      expect(dataset.theme).toBe('dark');
      expect(applied['--font-sans']).toContain('Instrument Sans');
      expect(applied['--font-display']).toContain('Plus Jakarta Sans');
      expect(applied['--font-mono']).toContain('Source Code Pro');
      expect(applied['--text-md']).toBe('14px');
      expect(applied['--motion-smooth']).toBe(`${MOTION.durations.smooth}ms`);
      expect(applied['--ease-emphasized']).toBe(MOTION.easings.emphasized);
      expect(applied['--glass-bg']).toBe(tokens.glass.bg);
      expect(applied['--glass-blur']).toBe(tokens.glass.blur);
      expect(applied['--on-primary']).toBe(tokens.accent.onPrimary);
      expect(applied['--primary']).toBe(tokens.accent.main);
      expect(applied['--primary-hover']).toBe(tokens.accent.hover);
      expect(applied['--primary-active']).toBe(tokens.accent.active);
      expect(applied['--radius-panel']).toBe('26px');
      expect(applied['--radius-sheet']).toBe('28px');
      expect(applied['--edge-float']).toBe('16px');
      expect(applied['--rail-width']).toBe('56px');

      const lightTokens = resolveThemeTokens(
        'monochrome',
        MONOCHROME_THEME_COLORS.light,
        false,
        'light',
      );
      applyThemeCssVariables(lightTokens);
      expect(dataset.theme).toBe('light');
      expect(applied['--primary']).toBe(lightTokens.accent.main);
      expect(applied['--on-primary']).toBe(lightTokens.accent.onPrimary);
      expect(
        contrastRatio(applied['--on-primary']!, applied['--primary']!),
      ).toBeGreaterThanOrEqual(4.5);
    } finally {
      globalThis.document = prevDocument;
    }
  });
});
