import { describe, expect, it } from 'vitest';

import {
  MONOCHROME_THEME_COLORS,
  THEME_PRESETS,
  findPreset,
  supportsLightMode,
  useThemeStore,
} from './themeStore';

describe('themeStore', () => {
  it('mantém catálogo legado de presets para compatibilidade e libera light mode universalmente', () => {
    expect(THEME_PRESETS.some((p) => p.id === 'monochrome')).toBe(true);
    expect(findPreset('monochrome').name).toBe('Monocromático');
    expect(supportsLightMode('default')).toBe(true);
    expect(supportsLightMode('games')).toBe(true);
    expect(supportsLightMode('monochrome')).toBe(true);
  });

  it('alterna entre claro, escuro e sistema, normaliza presets legados e restaura o padrão dark', () => {
    useThemeStore.getState().reset();
    expect(useThemeStore.getState().presetId).toBe('monochrome');
    expect(useThemeStore.getState().preference).toBe('dark');
    expect(useThemeStore.getState().mode).toBe('dark');
    expect(useThemeStore.getState().customized).toBe(false);
    expect(useThemeStore.getState().colors).toEqual(
      MONOCHROME_THEME_COLORS.dark,
    );

    useThemeStore.getState().toggleMode();
    expect(useThemeStore.getState().mode).toBe('light');
    expect(useThemeStore.getState().preference).toBe('light');
    expect(useThemeStore.getState().colors).toEqual(
      MONOCHROME_THEME_COLORS.light,
    );

    useThemeStore.getState().setMode('dark');
    expect(useThemeStore.getState().mode).toBe('dark');
    expect(useThemeStore.getState().preference).toBe('dark');

    useThemeStore.getState().setPreference('system');
    expect(useThemeStore.getState().preference).toBe('system');
    expect(['dark', 'light']).toContain(useThemeStore.getState().mode);

    // Presets legados (ex.: sapphire ou games) normalizam para monocromático mantendo o modo pedido.
    useThemeStore.getState().selectPreset('sapphire', 'light');
    expect(useThemeStore.getState().presetId).toBe('monochrome');
    expect(useThemeStore.getState().mode).toBe('light');
    expect(useThemeStore.getState().customized).toBe(false);

    useThemeStore.getState().selectPreset('games', 'light');
    expect(useThemeStore.getState().presetId).toBe('monochrome');
    expect(useThemeStore.getState().mode).toBe('light');

    // Hidratação de payload salvo no backend preserva modo claro/escuro e normaliza preset para monocromático.
    useThemeStore.getState().hydrate({
      presetId: 'emerald',
      mode: 'dark',
      colors: findPreset('emerald').colors,
      customized: true,
    });
    expect(useThemeStore.getState().presetId).toBe('monochrome');
    expect(useThemeStore.getState().mode).toBe('dark');
    expect(useThemeStore.getState().customized).toBe(false);

    useThemeStore.getState().hydrate({
      presetId: 'violet',
      mode: 'light',
      colors: findPreset('violet').colors,
      customized: false,
    });
    expect(useThemeStore.getState().presetId).toBe('monochrome');
    expect(useThemeStore.getState().mode).toBe('light');

    useThemeStore.getState().reset();
    expect(useThemeStore.getState().presetId).toBe('monochrome');
    expect(useThemeStore.getState().preference).toBe('dark');
    expect(useThemeStore.getState().mode).toBe('dark');
    expect(useThemeStore.getState().customized).toBe(false);
  });
});
