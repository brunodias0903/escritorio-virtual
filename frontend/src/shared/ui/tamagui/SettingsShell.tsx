import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button, Tabs, Text, XStack, YStack, useMedia } from 'tamagui';

export type SettingsNavItem<T extends string = string> = {
  id: T;
  label: string;
  icon?: ReactNode;
  badge?: string | number;
};

type Props<T extends string> = {
  activeTab: T;
  onTabChange: (tab: T) => void;
  items: readonly SettingsNavItem<T>[];
  title?: string;
  subtitle?: string;
  sectionTitle?: string;
  onClose?: () => void;
  sidebarHeader?: ReactNode;
  sidebarFooter?: ReactNode;
  banner?: ReactNode;
  children: ReactNode;
};

/**
 * Folha concêntrica de configurações em 2 colunas (padrão Stitch 5A / 5B):
 * - Esquerda: navegação translúcida em vidro com pílulas monocromáticas limpas;
 * - Direita: painel interno concêntrico (`16px`) em `--bg-surface` para legibilidade máxima.
 */
export function SettingsShell<T extends string>({
  activeTab,
  onTabChange,
  items,
  title,
  subtitle,
  sectionTitle,
  onClose,
  sidebarHeader,
  sidebarFooter,
  banner,
  children,
}: Props<T>) {
  const media = useMedia();
  const isMobile = Boolean((media as Record<string, boolean>).mobile);

  return (
    <Tabs
      value={activeTab}
      onValueChange={(value) => onTabChange(value as T)}
      orientation={isMobile ? 'horizontal' : 'vertical'}
      flexDirection={isMobile ? 'column' : 'row'}
      flex={1}
      width="100%"
      height="100%"
      minHeight={0}
      padding={isMobile ? '$3' : '$4'}
      gap={isMobile ? '$3' : '$4'}
      overflow="hidden"
    >
      <YStack
        width={isMobile ? '100%' : 244}
        flexShrink={0}
        backgroundColor="transparent"
        padding={isMobile ? 0 : '$2'}
        gap="$3"
        justifyContent="space-between"
      >
        <YStack
          gap="$2"
          flex={isMobile ? undefined : 1}
          flexShrink={isMobile ? 0 : 1}
          minHeight={isMobile ? undefined : 0}
        >
          {title ? (
            <XStack
              alignItems="flex-start"
              justifyContent="space-between"
              paddingHorizontal={isMobile ? '$1' : '$2'}
              paddingBottom="$1.5"
              gap="$2"
            >
              <YStack flex={1} minWidth={0} gap="$0.5">
                <Text
                  fontFamily="$heading"
                  fontSize="$6"
                  fontWeight="600"
                  color="$textPrimary"
                  lineHeight="24px"
                >
                  {title}
                </Text>
                {subtitle ? (
                  <Text
                    fontFamily="$body"
                    fontSize="$3"
                    color="$textMuted"
                    numberOfLines={1}
                  >
                    {subtitle}
                  </Text>
                ) : null}
              </YStack>
              {isMobile && onClose ? (
                <Button
                  width={34}
                  height={34}
                  padding={0}
                  borderRadius="$pill"
                  backgroundColor="$bgSurfaceSubtle"
                  borderColor="$borderSubtle"
                  borderWidth={1}
                  aria-label="Fechar"
                  onPress={onClose}
                  alignItems="center"
                  justifyContent="center"
                  cursor="pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X size={16} strokeWidth={1.5} aria-hidden={true} />
                </Button>
              ) : null}
            </XStack>
          ) : sidebarHeader && !isMobile ? (
            <YStack paddingBottom="$2">{sidebarHeader}</YStack>
          ) : null}

          <Tabs.List
            flexDirection={isMobile ? 'row' : 'column'}
            gap="$1"
            flexGrow={isMobile ? 0 : 1}
            flexShrink={1}
            flexBasis="auto"
            backgroundColor="transparent"
            style={{
              overflowX: isMobile ? 'auto' : 'visible',
              overflowY: isMobile ? 'hidden' : 'auto',
            }}
          >
            {items.map((item) => {
              const active = item.id === activeTab;
              return (
                <Tabs.Tab
                  key={item.id}
                  value={item.id}
                  flexShrink={0}
                  width={isMobile ? 'auto' : '100%'}
                  paddingHorizontal="$4"
                  paddingVertical="$2"
                  borderRadius="$pill"
                  backgroundColor={active ? '$accent' : 'transparent'}
                  borderWidth={1}
                  borderColor={active ? '$accent' : 'transparent'}
                  justifyContent="space-between"
                  alignItems="center"
                  cursor="pointer"
                >
                  <XStack
                    alignItems="center"
                    justifyContent="space-between"
                    width="100%"
                    gap="$2"
                  >
                    <Text
                      fontFamily="$body"
                      fontSize="$3"
                      fontWeight={active ? '600' : '400'}
                      color={active ? '$onPrimary' : '$textMuted'}
                      whiteSpace="nowrap"
                    >
                      {item.label}
                    </Text>
                    {item.badge !== undefined && item.badge !== '' ? (
                      <YStack
                        paddingHorizontal="$1.5"
                        paddingVertical={2}
                        borderRadius="$pill"
                        backgroundColor={active ? '$onPrimary' : '$bgControl'}
                        minWidth={20}
                        alignItems="center"
                      >
                        <Text
                          fontFamily="$mono"
                          fontSize="$1"
                          fontWeight="600"
                          color={active ? '$accent' : '$textMuted'}
                        >
                          {item.badge}
                        </Text>
                      </YStack>
                    ) : null}
                  </XStack>
                </Tabs.Tab>
              );
            })}
          </Tabs.List>
        </YStack>

        {sidebarFooter && !isMobile ? (
          <YStack
            paddingTop="$3"
            borderTopWidth={1}
            borderTopColor="$borderSubtle"
          >
            {sidebarFooter}
          </YStack>
        ) : null}
      </YStack>

      <YStack
        flex={1}
        minHeight={0}
        minWidth={0}
        backgroundColor="$bgSurface"
        borderRadius="$lg"
        borderWidth={1}
        borderColor="$borderSubtle"
        padding={isMobile ? '$4' : '$5'}
        gap="$4"
        style={{
          overflowY: 'auto',
          overflowX: 'hidden',
        }}
      >
        {(sectionTitle || (!isMobile && onClose)) && (
          <XStack
            alignItems="center"
            justifyContent="space-between"
            gap="$3"
            flexShrink={0}
          >
            {sectionTitle ? (
              <Text
                fontFamily="$heading"
                fontSize="$5"
                fontWeight="600"
                color="$textPrimary"
              >
                {sectionTitle}
              </Text>
            ) : (
              <YStack />
            )}
            {!isMobile && onClose ? (
              <Button
                width={32}
                height={32}
                padding={0}
                borderRadius="$pill"
                backgroundColor="$bgSurfaceSubtle"
                borderColor="$borderSubtle"
                borderWidth={1}
                aria-label="Fechar"
                onPress={onClose}
                alignItems="center"
                justifyContent="center"
                cursor="pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                <X size={15} strokeWidth={1.5} aria-hidden={true} />
              </Button>
            ) : null}
          </XStack>
        )}
        {banner ? <YStack flexShrink={0}>{banner}</YStack> : null}
        {children}
      </YStack>
    </Tabs>
  );
}
