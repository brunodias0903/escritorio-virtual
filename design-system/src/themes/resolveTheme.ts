import {
  BLUR,
  FONT_SIZES,
  RADII,
  SIZES,
  SPACING,
  Z_INDEX,
} from '../tokens/foundations';
import { MOTION, type MotionTokens } from '../tokens/motion';
import { TYPOGRAPHY, type TypographyTokens } from '../tokens/typography';
import type { ThemeColors, ThemeMode, ThemePresetId } from './presets';

export type ThemePreference = 'dark' | 'light' | 'system';

/**
 * Conjunto completo de tokens semânticos resolvidos para o sistema
 * Liquid Glass Monocromático (Dark Mode padrão e Light Mode).
 */
export type ResolvedThemeTokens = {
  mode: ThemeMode;
  bg: {
    rail: string;
    app: string;
    canvas: string;
    surface: string;
    surfaceElevated: string;
    surfaceSubtle: string;
    surfaceGlass: string;
    bar: string;
    barGlass: string;
    control: string;
    controlHover: string;
    input: string;
    inputHover: string;
    tooltip: string;
    zoom: string;
    pill: string;
    pillDark: string;
    focus: string;
    tile: string;
    avatarFace: string;
    hoverOverlay: string;
    activeOverlay: string;
  };
  glass: {
    bg: string;
    bgSheet: string;
    bgDanger: string;
    border: string;
    borderDanger: string;
    specular: string;
    shadow: string;
    shadowSheet: string;
    blur: string;
    blurSheet: string;
  };
  border: {
    bar: string;
    subtle: string;
    accent: string;
    glass: string;
  };
  text: {
    primary: string;
    body: string;
    secondary: string;
    muted: string;
    subtle: string;
    placeholder: string;
    icon: string;
    iconIdle: string;
    disabled: string;
  };
  accent: {
    main: string;
    onPrimary: string;
    hover: string;
    active: string;
    strong: string;
    chip: string;
    disabled: string;
    link: string;
    mentionBg: string;
    borderSoft: string;
    glow: string;
  };
  presence: {
    available: string;
    meeting: string;
    busy: string;
    break: string;
    away: string;
    soft: string;
    border: string;
    strong: string;
    callOnBg: string;
    callOnIcon: string;
    callOffBg: string;
    callOffIcon: string;
    zonePillBg: string;
    infoText: string;
    glow: string;
  };
  feedback: {
    dangerBg: string;
    dangerBorder: string;
    dangerText: string;
    warningBg: string;
    warningBorder: string;
    warningText: string;
  };
  shadows: {
    xs: string;
    sm: string;
    md: string;
    lg: string;
    xl: string;
    focus: string;
    innerHighlight: string;
  };
  gradient: {
    server: string;
  };
  radii: typeof RADII;
  spacing: typeof SPACING;
  blur: typeof BLUR;
  sizes: typeof SIZES;
  fontSizes: typeof FONT_SIZES;
  typography: TypographyTokens;
  motion: MotionTokens;
  zIndex: typeof Z_INDEX;
};

export const MONOCHROME_THEME_COLORS: Record<ThemeMode, ThemeColors> = {
  dark: {
    rail: '#090A0D',
    surface: '#111318',
    accent: '#FFFFFF',
    presence: '#10B981',
  },
  light: {
    rail: '#F4F5F7',
    surface: '#FFFFFF',
    accent: '#111318',
    presence: '#10B981',
  },
};

/**
 * Resolve todos os tokens semânticos do sistema Liquid Glass Monocromático.
 * Os parâmetros `presetId`, `colors` e `customized` são mantidos por compatibilidade
 * de assinatura com contas legadas, mas toda a interface converge para o sistema
 * monocromático oficial nos modos `dark` (padrão) e `light`.
 */
export const resolveThemeTokens = (
  _presetId: ThemePresetId = 'monochrome',
  _colors?: ThemeColors,
  _customized = false,
  mode: ThemeMode = 'dark',
): ResolvedThemeTokens => {
  const isLight = mode === 'light';

  if (isLight) {
    return {
      mode: 'light',
      bg: {
        rail: '#F4F5F7',
        app: '#F4F5F7',
        canvas: '#F4F5F7',
        surface: '#FFFFFF',
        surfaceElevated: '#F8FAFC',
        surfaceSubtle: '#E2E8F0',
        surfaceGlass: 'rgba(255, 255, 255, 0.76)',
        bar: '#FFFFFF',
        barGlass: 'rgba(255, 255, 255, 0.80)',
        control: '#E2E8F0',
        controlHover: '#CBD5E1',
        input: '#FFFFFF',
        inputHover: '#F8FAFC',
        tooltip: '#111318',
        zoom: 'rgba(255, 255, 255, 0.76)',
        pill: 'rgba(255, 255, 255, 0.82)',
        pillDark: 'rgba(15, 23, 42, 0.08)',
        focus: 'rgba(255, 255, 255, 0.94)',
        tile: '#F8FAFC',
        avatarFace: '#E2E8F0',
        hoverOverlay: 'rgba(15, 23, 42, 0.05)',
        activeOverlay: 'rgba(15, 23, 42, 0.09)',
      },
      glass: {
        bg: 'rgba(255, 255, 255, 0.76)',
        bgSheet: 'rgba(255, 255, 255, 0.90)',
        bgDanger: 'rgba(254, 226, 226, 0.84)',
        border: 'rgba(255, 255, 255, 0.92)',
        borderDanger: 'rgba(239, 68, 68, 0.35)',
        specular: 'inset 0 1px 0 rgba(255, 255, 255, 0.98)',
        shadow: '0 16px 40px -12px rgba(15, 23, 42, 0.14)',
        shadowSheet: '0 24px 60px -16px rgba(15, 23, 42, 0.18)',
        blur: 'blur(28px) saturate(140%)',
        blurSheet: 'blur(32px) saturate(140%)',
      },
      border: {
        bar: '#CBD5E1',
        subtle: '#CBD5E1',
        accent: '#94A3B8',
        glass: 'rgba(15, 23, 42, 0.12)',
      },
      text: {
        primary: '#0F172A',
        body: '#1E293B',
        secondary: '#334155',
        muted: '#475569',
        subtle: '#64748B',
        placeholder: '#64748B',
        icon: '#334155',
        iconIdle: '#64748B',
        disabled: '#94A3B8',
      },
      accent: {
        main: '#111318',
        onPrimary: '#FFFFFF',
        hover: '#1F242E',
        active: '#090A0D',
        strong: '#090A0D',
        chip: '#E2E8F0',
        disabled: '#CBD5E1',
        link: '#0F172A',
        mentionBg: 'rgba(17, 19, 24, 0.08)',
        borderSoft: '#94A3B8',
        glow: 'rgba(17, 19, 24, 0.16)',
      },
      presence: {
        available: '#10B981',
        meeting: '#8B5CF6',
        busy: '#EF4444',
        break: '#F59E0B',
        away: '#64748B',
        soft: 'rgba(16, 185, 129, 0.14)',
        border: 'rgba(16, 185, 129, 0.42)',
        strong: '#059669',
        callOnBg: '#111318',
        callOnIcon: '#FFFFFF',
        callOffBg: '#FEE2E2',
        callOffIcon: '#B91C1C',
        zonePillBg: 'rgba(255, 255, 255, 0.86)',
        infoText: '#047857',
        glow: 'rgba(16, 185, 129, 0.22)',
      },
      feedback: {
        dangerBg: '#FEE2E2',
        dangerBorder: 'rgba(239, 68, 68, 0.35)',
        dangerText: '#B91C1C',
        warningBg: 'rgba(245, 158, 11, 0.14)',
        warningBorder: 'rgba(245, 158, 11, 0.4)',
        warningText: '#B45309',
      },
      shadows: {
        xs: '0 2px 6px rgba(15, 23, 42, 0.06)',
        sm: '0 4px 14px rgba(15, 23, 42, 0.08)',
        md: '0 10px 26px rgba(15, 23, 42, 0.11)',
        lg: '0 16px 40px -12px rgba(15, 23, 42, 0.14)',
        xl: '0 24px 60px -16px rgba(15, 23, 42, 0.18)',
        focus: '0 0 0 3px rgba(15, 23, 42, 0.22)',
        innerHighlight: 'inset 0 1px 0 rgba(255, 255, 255, 0.98)',
      },
      gradient: {
        server: 'linear-gradient(135deg, #111318 0%, #272B36 100%)',
      },
      radii: RADII,
      spacing: SPACING,
      blur: BLUR,
      sizes: SIZES,
      fontSizes: FONT_SIZES,
      typography: TYPOGRAPHY,
      motion: MOTION,
      zIndex: Z_INDEX,
    };
  }

  return {
    mode: 'dark',
    bg: {
      rail: '#090A0D',
      app: '#090A0D',
      canvas: '#090A0D',
      surface: '#111318',
      surfaceElevated: '#181A20',
      surfaceSubtle: '#22252E',
      surfaceGlass: 'rgba(24, 26, 32, 0.74)',
      bar: '#111318',
      barGlass: 'rgba(24, 26, 32, 0.78)',
      control: '#22252E',
      controlHover: '#2B2F3B',
      input: '#111318',
      inputHover: '#181A20',
      tooltip: '#181A20',
      zoom: 'rgba(24, 26, 32, 0.74)',
      pill: 'rgba(24, 26, 32, 0.78)',
      pillDark: 'rgba(9, 10, 13, 0.84)',
      focus: 'rgba(24, 26, 32, 0.94)',
      tile: '#181A20',
      avatarFace: '#22252E',
      hoverOverlay: 'rgba(255, 255, 255, 0.06)',
      activeOverlay: 'rgba(255, 255, 255, 0.11)',
    },
    glass: {
      bg: 'rgba(24, 26, 32, 0.74)',
      bgSheet: 'rgba(24, 26, 32, 0.88)',
      bgDanger: 'rgba(59, 24, 28, 0.78)',
      border: 'rgba(255, 255, 255, 0.16)',
      borderDanger: 'rgba(239, 68, 68, 0.35)',
      specular: 'inset 0 1px 0 rgba(255, 255, 255, 0.22)',
      shadow: '0 18px 44px -12px rgba(0, 0, 0, 0.55)',
      shadowSheet: '0 24px 64px -16px rgba(0, 0, 0, 0.70)',
      blur: 'blur(28px) saturate(140%)',
      blurSheet: 'blur(32px) saturate(140%)',
    },
    border: {
      bar: '#2E323D',
      subtle: '#2E323D',
      accent: 'rgba(255, 255, 255, 0.28)',
      glass: 'rgba(255, 255, 255, 0.16)',
    },
    text: {
      primary: '#F4F4F5',
      body: '#E4E4E7',
      secondary: '#D4D4D8',
      muted: '#A1A1AA',
      subtle: '#A1A1AA',
      placeholder: '#71717A',
      icon: '#E4E4E7',
      iconIdle: '#A1A1AA',
      disabled: '#52525B',
    },
    accent: {
      main: '#FFFFFF',
      onPrimary: '#0B0C10',
      hover: '#E4E4E7',
      active: '#D4D4D8',
      strong: '#FFFFFF',
      chip: '#22252E',
      disabled: '#2E323D',
      link: '#F4F4F5',
      mentionBg: 'rgba(255, 255, 255, 0.10)',
      borderSoft: 'rgba(255, 255, 255, 0.26)',
      glow: 'rgba(255, 255, 255, 0.18)',
    },
    presence: {
      available: '#10B981',
      meeting: '#8B5CF6',
      busy: '#EF4444',
      break: '#F59E0B',
      away: '#A1A1AA',
      soft: 'rgba(16, 185, 129, 0.16)',
      border: 'rgba(16, 185, 129, 0.42)',
      strong: '#059669',
      callOnBg: '#FFFFFF',
      callOnIcon: '#0B0C10',
      callOffBg: '#3B181C',
      callOffIcon: '#FCA5A5',
      zonePillBg: 'rgba(24, 26, 32, 0.84)',
      infoText: '#34D399',
      glow: 'rgba(16, 185, 129, 0.24)',
    },
    feedback: {
      dangerBg: '#3B181C',
      dangerBorder: 'rgba(239, 68, 68, 0.35)',
      dangerText: '#FCA5A5',
      warningBg: 'rgba(245, 158, 11, 0.14)',
      warningBorder: 'rgba(245, 158, 11, 0.36)',
      warningText: '#FCD34D',
    },
    shadows: {
      xs: '0 2px 6px rgba(0, 0, 0, 0.28)',
      sm: '0 6px 16px rgba(0, 0, 0, 0.36)',
      md: '0 12px 28px -8px rgba(0, 0, 0, 0.48)',
      lg: '0 18px 44px -12px rgba(0, 0, 0, 0.55)',
      xl: '0 24px 64px -16px rgba(0, 0, 0, 0.70)',
      focus: '0 0 0 3px rgba(255, 255, 255, 0.24)',
      innerHighlight: 'inset 0 1px 0 rgba(255, 255, 255, 0.22)',
    },
    gradient: {
      server: 'linear-gradient(135deg, #FFFFFF 0%, #D4D4D8 100%)',
    },
    radii: RADII,
    spacing: SPACING,
    blur: BLUR,
    sizes: SIZES,
    fontSizes: FONT_SIZES,
    typography: TYPOGRAPHY,
    motion: MOTION,
    zIndex: Z_INDEX,
  };
};
