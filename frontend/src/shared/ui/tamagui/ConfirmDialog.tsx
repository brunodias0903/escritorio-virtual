import { AlertTriangle, Info, ShieldAlert } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import {
  AlertDialog,
  Text,
  XStack,
  YStack,
  type TamaguiElement,
} from 'tamagui';

import { ActionButton } from './ActionButton';

type Tone = 'danger' | 'warning' | 'accent';

type Props = {
  open: boolean;
  title: string;
  description: string;
  tone?: Tone;
  icon?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  loading?: boolean;
  confirmDisabled?: boolean;
  /** Permite fechar ao pressionar Esc (desative quando cancelar fizer logout ou outra ação destrutiva). */
  dismissible?: boolean;
  children?: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
  zIndex?: number;
};

/**
 * Diálogo de confirmação construído com `AlertDialog` nativo do Tamagui.
 * Ideal para ações destrutivas, moderação ou confirmações críticas.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  tone = 'danger',
  icon,
  confirmLabel,
  cancelLabel = 'Cancelar',
  loading = false,
  confirmDisabled = false,
  dismissible = true,
  children,
  onConfirm,
  onCancel,
  zIndex = 1400,
}: Props) {
  const cancelButtonRef = useRef<TamaguiElement | null>(null);
  if (!open) return null;

  const badgeBg =
    tone === 'danger'
      ? '$dangerBg'
      : tone === 'warning'
        ? '$warningBg'
        : '$accentChip';
  const badgeBorder =
    tone === 'danger'
      ? '$dangerBorder'
      : tone === 'warning'
        ? '$warningBorder'
        : '$accentBorderSoft';
  const iconColor =
    tone === 'danger'
      ? 'var(--danger-text)'
      : tone === 'warning'
        ? '#f59e0b'
        : 'var(--accent-link)';

  const defaultIcon =
    tone === 'danger' ? (
      <ShieldAlert size={20} color={iconColor} aria-hidden={true} />
    ) : tone === 'warning' ? (
      <AlertTriangle size={20} color={iconColor} aria-hidden={true} />
    ) : (
      <Info size={20} color={iconColor} aria-hidden={true} />
    );

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && dismissible && !loading) onCancel();
      }}
    >
      <AlertDialog.Portal zIndex={zIndex}>
        <AlertDialog.Overlay
          key="alert-overlay"
          position="fixed"
          top={0}
          right={0}
          bottom={0}
          left={0}
          zIndex={zIndex}
          backgroundColor="var(--bg-overlay)"
          style={{
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
          }}
        />
        <YStack
          position="fixed"
          top={0}
          right={0}
          bottom={0}
          left={0}
          zIndex={zIndex + 1}
          alignItems="center"
          justifyContent="center"
          padding="$4"
          pointerEvents="box-none"
        >
          <AlertDialog.Content
            key="alert-content"
            elevate
            bordered
            width="100%"
            maxWidth={440}
            borderWidth={0}
            borderRadius="$sheet"
            padding={0}
            overflow="hidden"
            data-scroll-lock="true"
            onOpenAutoFocus={() => {
              const target = cancelButtonRef.current as {
                focus?: (options?: { preventScroll?: boolean }) => void;
              } | null;
              target?.focus?.({ preventScroll: true });
            }}
            onEscapeKeyDown={(event) => {
              if (!dismissible || loading) event.cancel();
            }}
            style={{
              backgroundColor: 'var(--glass-bg-sheet)',
              backdropFilter: 'var(--glass-blur-sheet)',
              WebkitBackdropFilter: 'var(--glass-blur-sheet)',
              border: '1px solid var(--glass-border)',
              boxShadow: 'var(--glass-specular), var(--glass-shadow-sheet)',
            }}
          >
            <YStack padding="$5" gap="$3.5">
              <XStack alignItems="flex-start" gap="$3">
                <YStack
                  width={40}
                  height={40}
                  borderRadius="$lg"
                  backgroundColor={badgeBg}
                  borderColor={badgeBorder}
                  borderWidth={1}
                  alignItems="center"
                  justifyContent="center"
                  flexShrink={0}
                >
                  {icon ?? defaultIcon}
                </YStack>
                <YStack flex={1} gap="$1">
                  <AlertDialog.Title asChild>
                    <Text
                      fontFamily="$heading"
                      fontSize="$6"
                      fontWeight="700"
                      color="$textPrimary"
                      lineHeight="22px"
                    >
                      {title}
                    </Text>
                  </AlertDialog.Title>
                  <AlertDialog.Description asChild>
                    <Text
                      fontFamily="$body"
                      fontSize="$3"
                      color="$textSecondary"
                      lineHeight="19px"
                    >
                      {description}
                    </Text>
                  </AlertDialog.Description>
                </YStack>
              </XStack>

              {children ? <YStack gap="$3">{children}</YStack> : null}
            </YStack>

            <XStack
              paddingHorizontal="$5"
              paddingVertical="$3.5"
              backgroundColor="$bgSurface"
              borderTopWidth={1}
              borderTopColor="$borderSubtle"
              justifyContent="flex-end"
              flexWrap="wrap"
              gap="$2.5"
            >
              <ActionButton
                ref={cancelButtonRef}
                variant="secondary"
                size="sm"
                disabled={loading}
                onPress={() => {
                  if (!loading) onCancel();
                }}
              >
                {cancelLabel}
              </ActionButton>
              <ActionButton
                variant={
                  tone === 'danger'
                    ? 'danger'
                    : tone === 'warning'
                      ? 'warning'
                      : 'primary'
                }
                size="sm"
                loading={loading}
                disabled={confirmDisabled}
                onPress={() => {
                  if (!loading && !confirmDisabled) onConfirm();
                }}
              >
                {confirmLabel}
              </ActionButton>
            </XStack>
          </AlertDialog.Content>
        </YStack>
      </AlertDialog.Portal>
    </AlertDialog>
  );
}
