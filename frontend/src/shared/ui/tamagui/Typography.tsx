import { TEXT_STYLES } from '@design-system';
import type { ComponentProps } from 'react';
import { Text } from 'tamagui';

type TypographyVariant = keyof typeof TEXT_STYLES;
type TypographyTone =
  | 'primary'
  | 'body'
  | 'secondary'
  | 'muted'
  | 'subtle'
  | 'disabled'
  | 'accent'
  | 'danger'
  | 'warning';

type Props = Omit<
  ComponentProps<typeof Text>,
  | 'color'
  | 'fontFamily'
  | 'fontSize'
  | 'fontWeight'
  | 'letterSpacing'
  | 'lineHeight'
  | 'textTransform'
> & {
  variant?: TypographyVariant;
  tone?: TypographyTone;
};

const TEXT_COLORS: Record<TypographyTone, `$${string}`> = {
  primary: '$textPrimary',
  body: '$textBody',
  secondary: '$textSecondary',
  muted: '$textMuted',
  subtle: '$textSubtle',
  disabled: '$textDisabled',
  accent: '$accentLink',
  danger: '$dangerText',
  warning: '$warningText',
};

const FONT_FAMILIES: Record<TypographyVariant, '$body' | '$heading' | '$mono'> =
  {
    display: '$heading',
    headingLg: '$heading',
    headingMd: '$heading',
    headingSm: '$heading',
    body: '$body',
    bodyMedium: '$body',
    bodySm: '$body',
    label: '$body',
    caption: '$body',
    overline: '$body',
    micro: '$mono',
  };

/** Texto tipográfico reutilizável que aplica escala e cores semânticas do tema. */
export function Typography({
  variant = 'body',
  tone = 'body',
  ...props
}: Props) {
  const style = TEXT_STYLES[variant];
  // Os tokens guardam line-height como multiplicador CSS, não como pixels.
  const lineHeight = style.lineHeight;
  return (
    <Text
      {...props}
      fontFamily={FONT_FAMILIES[variant]}
      fontSize={style.fontSize}
      fontWeight={String(style.fontWeight)}
      lineHeight={lineHeight}
      letterSpacing={style.letterSpacing}
      color={TEXT_COLORS[tone]}
      textTransform={'textTransform' in style ? style.textTransform : 'none'}
    />
  );
}
