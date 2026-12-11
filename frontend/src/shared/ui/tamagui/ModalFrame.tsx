import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button, Dialog, Text, XStack, YStack, useMedia } from 'tamagui';

type Props = {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  headerActions?: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  maxWidth?: number;
  maxHeight?: string;
  /** Altura explícita opcional (ex.: modais com barra lateral e rolagem interna). */
  height?: string;
  closeDisabled?: boolean;
  /** Remove o padding padrão do corpo (útil para layouts com barra lateral interna). */
  noPadding?: boolean;
  /** Quando true, o corpo do modal rola verticalmente; quando false, delega rolagem aos filhos. */
  bodyScroll?: boolean;
  /** Quando true, oculta o cabeçalho padrão (usado em folhas 2 colunas como SettingsShell). */
  hideHeader?: boolean;
  zIndex?: number;
};

/**
 * Moldura de modal responsiva construída com `Dialog` nativo do Tamagui
 * (foco acessível, fechamento por Esc/backdrop, portal temático e ícone Lucide).
 */
export function ModalFrame({
  title,
  subtitle,
  icon,
  headerActions,
  footer,
  onClose,
  children,
  maxWidth = 520,
  maxHeight = '88dvh',
  height,
  closeDisabled = false,
  noPadding = false,
  bodyScroll = true,
  hideHeader = false,
  zIndex = 1200,
}: Props) {
  const media = useMedia();
  const isMobile = Boolean((media as Record<string, boolean>).mobile);

  return (
    <Dialog
      modal
      open
      onOpenChange={(open) => {
        if (!open && !closeDisabled) onClose();
      }}
    >
      <Dialog.Portal zIndex={zIndex}>
        <Dialog.Overlay
          key="overlay"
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
            animation: 'dsBackdropIn 160ms ease-out',
          }}
          onPress={() => {
            if (!closeDisabled) onClose();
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
          justifyContent={isMobile ? 'flex-end' : 'center'}
          padding={isMobile ? '$2' : '$4'}
          pointerEvents="box-none"
        >
          <Dialog.Content
            key="content"
            aria-label={title}
            elevate
            bordered
            width="100%"
            maxWidth={maxWidth}
            maxHeight={maxHeight}
            borderWidth={0}
            borderRadius={isMobile ? '$panel' : '$sheet'}
            padding={0}
            overflow="hidden"
            display="flex"
            flexDirection="column"
            data-scroll-lock="true"
            style={{
              height: height ?? undefined,
              backgroundColor: 'var(--glass-bg-sheet)',
              backdropFilter: 'var(--glass-blur-sheet)',
              WebkitBackdropFilter: 'var(--glass-blur-sheet)',
              border: '1px solid var(--glass-border)',
              boxShadow: 'var(--glass-specular), var(--glass-shadow-sheet)',
              animation: 'dsDialogIn 240ms cubic-bezier(0.2, 0, 0, 1)',
            }}
            onEscapeKeyDown={(event) => {
              if (closeDisabled) event.cancel();
            }}
            onPointerDownOutside={(event) => {
              if (closeDisabled) event.cancel();
            }}
          >
            {hideHeader ? null : (
              <XStack
                alignItems="center"
                justifyContent="space-between"
                paddingHorizontal={isMobile ? '$4' : '$5'}
                paddingVertical="$3.5"
                gap="$3"
                flexShrink={0}
                borderBottomWidth={1}
                borderBottomColor="$borderSubtle"
              >
                <XStack alignItems="center" gap="$3" flex={1} minWidth={0}>
                  {icon ? (
                    <YStack
                      width={36}
                      height={36}
                      borderRadius="$lg"
                      backgroundColor="$bgControl"
                      borderWidth={1}
                      borderColor="$borderSubtle"
                      alignItems="center"
                      justifyContent="center"
                      flexShrink={0}
                    >
                      {icon}
                    </YStack>
                  ) : null}
                  <YStack flex={1} gap="$0.5" minWidth={0}>
                    <Dialog.Title asChild>
                      <Text
                        fontFamily="$heading"
                        fontSize="$6"
                        fontWeight="700"
                        color="$textPrimary"
                        lineHeight="22px"
                        numberOfLines={1}
                      >
                        {title}
                      </Text>
                    </Dialog.Title>
                    {subtitle ? (
                      <Dialog.Description asChild>
                        <Text
                          fontFamily="$body"
                          fontSize="$3"
                          color="$textMuted"
                          lineHeight="18px"
                        >
                          {subtitle}
                        </Text>
                      </Dialog.Description>
                    ) : null}
                  </YStack>
                </XStack>

                <XStack alignItems="center" gap="$2" flexShrink={0}>
                  {headerActions ?? null}
                  <Dialog.Close asChild>
                    <Button
                      width={34}
                      height={34}
                      padding={0}
                      borderRadius="$pill"
                      disabled={closeDisabled}
                      backgroundColor="$bgControl"
                      borderColor="$borderSubtle"
                      borderWidth={1}
                      color="$textSecondary"
                      aria-label="Fechar"
                      onPress={onClose}
                      alignItems="center"
                      justifyContent="center"
                      cursor="pointer"
                    >
                      <X size={16} strokeWidth={1.5} aria-hidden={true} />
                    </Button>
                  </Dialog.Close>
                </XStack>
              </XStack>
            )}

            <YStack
              flexGrow={height ? 1 : 0}
              flexShrink={1}
              flexBasis={height ? 0 : 'auto'}
              minHeight={0}
              padding={noPadding ? 0 : isMobile ? '$4' : '$5'}
              gap={noPadding ? 0 : '$4'}
              style={{
                overflowY: bodyScroll ? 'auto' : 'hidden',
                overflowX: 'hidden',
              }}
            >
              {children}
            </YStack>

            {footer ? (
              <XStack
                alignItems="center"
                justifyContent="flex-end"
                paddingHorizontal={isMobile ? '$4' : '$5'}
                paddingVertical="$3.5"
                backgroundColor="transparent"
                borderTopWidth={1}
                borderTopColor="$borderSubtle"
                gap="$2.5"
                flexShrink={0}
              >
                {footer}
              </XStack>
            ) : null}
          </Dialog.Content>
        </YStack>
      </Dialog.Portal>
    </Dialog>
  );
}
