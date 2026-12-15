import {
  MONOCHROME_THEME_COLORS,
  THEME_PRESETS,
  applyThemeCssVariables,
  findPreset,
  resolveThemeTokens,
  type ResolvedThemeTokens,
  type ThemeColors,
  type ThemeMode,
  type ThemePreference,
  type ThemePreset,
  type ThemePresetId,
} from '@design-system';
import { create } from 'zustand';

export {
  MONOCHROME_THEME_COLORS,
  THEME_PRESETS,
  findPreset,
  resolveThemeTokens,
  type ResolvedThemeTokens,
  type ThemeColors,
  type ThemeMode,
  type ThemePreference,
  type ThemePreset,
  type ThemePresetId,
};

const STORAGE_KEY = 'voffice:ui-theme:v2';
const LEGACY_STORAGE_KEY = 'voffice:ui-theme:v1';

export const supportsLightMode = (presetId?: ThemePresetId): boolean => {
  void presetId;
  return true;
};

const readSystemMode = (): ThemeMode => {
  if (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function'
  ) {
    return 'dark';
  }
  return window.matchMedia('(prefers-color-scheme: light)').matches
    ? 'light'
    : 'dark';
};

const resolvePreferenceMode = (preference: ThemePreference): ThemeMode =>
  preference === 'system' ? readSystemMode() : preference;

type SavedTheme = {
  presetId: ThemePresetId;
  preference: ThemePreference;
  mode: ThemeMode;
  colors: ThemeColors;
  customized: boolean;
};

const buildThemeState = (preference: ThemePreference): SavedTheme => {
  const mode = resolvePreferenceMode(preference);
  return {
    presetId: 'monochrome',
    preference,
    mode,
    colors: { ...MONOCHROME_THEME_COLORS[mode] },
    customized: false,
  };
};

const loadSavedTheme = (): SavedTheme => {
  if (typeof window === 'undefined') {
    return buildThemeState('dark');
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedTheme>;
      if (
        parsed.preference === 'light' ||
        parsed.preference === 'dark' ||
        parsed.preference === 'system'
      ) {
        return buildThemeState(parsed.preference);
      }
      if (parsed.mode === 'light' || parsed.mode === 'dark') {
        return buildThemeState(parsed.mode);
      }
    }
    const legacyRaw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      const parsed = JSON.parse(legacyRaw) as Partial<SavedTheme>;
      if (parsed.mode === 'light') {
        return buildThemeState('light');
      }
    }
  } catch {
    // storage indisponível
  }
  return buildThemeState('dark');
};

const persistTheme = (state: SavedTheme): void => {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        presetId: 'monochrome',
        preference: state.preference,
        mode: state.mode,
      }),
    );
  } catch {
    // storage indisponível
  }
};

const applyAndSync = (state: SavedTheme): ResolvedThemeTokens => {
  const tokens = resolveThemeTokens(
    'monochrome',
    state.colors,
    false,
    state.mode,
  );
  applyThemeCssVariables(tokens);
  return tokens;
};

type ThemeStore = SavedTheme & {
  tokens: ResolvedThemeTokens;
  selectPreset: (id: ThemePresetId, mode?: ThemeMode) => void;
  setPreference: (preference: ThemePreference) => void;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
  hydrate: (saved: {
    presetId?: ThemePresetId;
    mode?: ThemeMode;
    colors?: ThemeColors;
    customized?: boolean;
  }) => void;
  reset: () => void;
};

const initial = loadSavedTheme();
const initialTokens = applyAndSync(initial);

export const useThemeStore = create<ThemeStore>((set) => ({
  ...initial,
  tokens: initialTokens,
  selectPreset: (_id, mode) => {
    set((state) => {
      const nextPref: ThemePreference = mode ?? state.mode;
      const next = buildThemeState(nextPref);
      const tokens = applyAndSync(next);
      persistTheme(next);
      return { ...next, tokens };
    });
  },
  setPreference: (preference) => {
    set(() => {
      const next = buildThemeState(preference);
      const tokens = applyAndSync(next);
      persistTheme(next);
      return { ...next, tokens };
    });
  },
  setMode: (mode) => {
    set(() => {
      const next = buildThemeState(mode);
      const tokens = applyAndSync(next);
      persistTheme(next);
      return { ...next, tokens };
    });
  },
  toggleMode: () => {
    set((state) => {
      const nextMode: ThemeMode = state.mode === 'dark' ? 'light' : 'dark';
      const next = buildThemeState(nextMode);
      const tokens = applyAndSync(next);
      persistTheme(next);
      return { ...next, tokens };
    });
  },
  hydrate: (saved) => {
    set((state) => {
      if (state.preference === 'system') {
        const next = buildThemeState('system');
        const tokens = applyAndSync(next);
        return { ...next, tokens };
      }
      const nextMode: ThemeMode =
        saved.mode === 'light' || saved.mode === 'dark'
          ? saved.mode
          : state.mode;
      const next = buildThemeState(nextMode);
      const tokens = applyAndSync(next);
      persistTheme(next);
      return { ...next, tokens };
    });
  },
  reset: () => {
    const next = buildThemeState('dark');
    const tokens = applyAndSync(next);
    persistTheme(next);
    set({ ...next, tokens });
  },
}));

// Acompanha alterações do tema do sistema operacional quando em modo "Sistema".
if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  const mql = window.matchMedia('(prefers-color-scheme: light)');
  const onSystemThemeChange = () => {
    const current = useThemeStore.getState();
    if (current.preference !== 'system') return;
    current.setPreference('system');
  };
  if (typeof mql.addEventListener === 'function') {
    mql.addEventListener('change', onSystemThemeChange);
  }
}
