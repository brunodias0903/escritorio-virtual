import type { ReactNode, Ref } from 'react';
import {
  Button,
  Spinner,
  Text,
  XStack,
  type ButtonProps,
  type TamaguiElement,
} from 'tamagui';

export type ActionButtonVariant =
  'primary' | 'secondary' | 'ghost' | 'danger' | 'warning' | 'oauth';

export type ActionButtonSize = 'sm' | 'md' | 'lg';

type Props = Omit<ButtonProps, 'variant' | 'size'> & {
  ref?: Ref<TamaguiElement>;
  variant?: ActionButtonVariant;
  size?: ActionButtonSize;
  loading?: boolean;
  icon?: ReactNode;
  iconAfter?: ReactNode;
  fullWidth?: boolean;
  children: ReactNode;
};

const VARIANT_STYLES: Record<
  ActionButtonVariant,
  {
    bg: string;
    hoverBg: string;
    borderColor: string;
    hoverBorder: string;
    textColor: string;
    cssColor: string;
  }
> = {
  primary: {
    bg: '$accent',
    hoverBg: '$accentHover',
    borderColor: '$accent',
    hoverBorder: '$accentHover',
    textColor: '$onPrimary',
    cssColor: 'var(--on-primary)',
  },
  secondary: {
    bg: '$bgControl',
    hoverBg: '$bgControlHover',
    borderColor: '$borderSubtle',
    hoverBorder: '$borderAccent',
    textColor: '$textPrimary',
    cssColor: 'var(--text-primary)',
  },
  ghost: {
    bg: 'transparent',
    hoverBg: '$bgHoverOverlay',
    borderColor: 'transparent',
    hoverBorder: 'transparent',
    textColor: '$textSecondary',
    cssColor: 'var(--text-secondary)',
  },
  danger: {
    bg: '$dangerBg',
    hoverBg: '$dangerBorder',
    borderColor: '$dangerBorder',
    hoverBorder: '$dangerBorder',
    textColor: '$dangerText',
    cssColor: 'var(--danger-text)',
  },
  warning: {
    bg: '$warningBg',
    hoverBg: '$warningBorder',
    borderColor: '$warningBorder',
    hoverBorder: '$warningBorder',
    textColor: '$warningText',
    cssColor: 'var(--warning-text)',
  },
  oauth: {
    bg: '$bgControl',
    hoverBg: '$bgControlHover',
    borderColor: '$borderSubtle',
    hoverBorder: '$borderAccent',
    textColor: '$textPrimary',
    cssColor: 'var(--text-primary)',
  },
};

const SIZE_STYLES: Record<
  ActionButtonSize,
  { minHeight: number; px: '$3' | '$4' | '$5'; fontSize: '$3' | '$4' }
> = {
  sm: { minHeight: 34, px: '$3', fontSize: '$3' },
  md: { minHeight: 40, px: '$4', fontSize: '$4' },
  lg: { minHeight: 46, px: '$5', fontSize: '$4' },
};

/**
 * Botão padronizado construído sobre `Button` e `Spinner` originais do Tamagui.
 */
export function ActionButton({
  ref,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  icon,
  iconAfter,
  fullWidth = false,
  children,
  ...rest
}: Props) {
  const palette = VARIANT_STYLES[variant];
  const dims = SIZE_STYLES[size];
  const isDisabled = disabled || loading;
  const backgroundColor = isDisabled ? '$bgControl' : palette.bg;
  const borderColor = isDisabled ? '$borderSubtle' : palette.borderColor;
  const foregroundColor = isDisabled ? '$textPrimary' : palette.textColor;

  return (
    <Button
      ref={ref}
      disabled={isDisabled}
      backgroundColor={backgroundColor}
      color={foregroundColor}
      borderColor={borderColor}
      borderWidth={1}
      borderRadius="$pill"
      minHeight={dims.minHeight}
      paddingHorizontal={dims.px}
      paddingVertical={0}
      width={fullWidth ? '100%' : undefined}
      opacity={1}
      cursor={isDisabled ? 'not-allowed' : 'pointer'}
      style={{
        transition:
          'background-color 120ms ease-out, border-color 120ms ease-out, opacity 120ms ease-out',
      }}
      {...rest}
    >
      <XStack
        alignItems="center"
        justifyContent="center"
        gap="$2"
        style={{ color: isDisabled ? 'var(--text-primary)' : palette.cssColor }}
      >
        {loading ? (
          <Spinner size="small" color={foregroundColor} />
        ) : (
          (icon ?? null)
        )}
        <Text
          fontFamily="$body"
          fontSize={dims.fontSize}
          fontWeight="600"
          color={foregroundColor}
          whiteSpace="nowrap"
        >
          {children}
        </Text>
        {!loading && iconAfter ? iconAfter : null}
      </XStack>
    </Button>
  );
}
