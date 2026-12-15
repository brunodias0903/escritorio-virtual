import { Armchair, Check, Dices, Filter, Save, X } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Button, Text, XStack, YStack, useMedia } from 'tamagui';

import {
  CHAIR_COLORS,
  DESK_COLORS,
  DESK_DECOR_TAG,
  DESK_HEIGHT,
  DESK_ITEMS,
  DESK_ITEM_LABELS,
  DESK_ITEM_LIMIT,
  DESK_ITEM_TAGS,
  DESK_LABEL_MAX_LENGTH,
  DESK_MACHINES,
  DESK_MACHINE_LABELS,
  DESK_MONITORS,
  DESK_MONITOR_LABELS,
  DESK_WIDTH,
  RUG_COLORS,
  RUG_PATTERNS,
  RUG_PATTERN_LABELS,
  resolveDeskSetup,
  type DeskComputer,
  type DeskConfig,
  type DeskDef,
  type DeskItem,
  type DeskMachine,
  type DeskMonitor,
} from '@/shared/domain';
import {
  ActionButton,
  ModalFrame,
  SurfaceCard,
  TextField,
} from '@/shared/ui/tamagui';

import { DeskArt } from './DeskArt';

const PREVIEW_SCALE = 2;
const PREVIEW_PADDING = 24;

type DeskSectionTab = 'colors' | 'setup' | 'decor';

const ITEM_FILTER_TABS: Array<{ tag: string; label: string }> = [
  { tag: DESK_DECOR_TAG, label: 'Todos' },
  { tag: 'core-14', label: 'Clássicos' },
  { tag: 'extra', label: 'Novos' },
  { tag: 'geek', label: 'Geek' },
  { tag: 'nature', label: 'Plantas' },
  { tag: 'food-drink', label: 'Café & Chá' },
];

type Props = {
  initial: DeskConfig;
  onSave: (config: DeskConfig) => void;
  onClose: () => void;
};

/** Grupo visual com título para separar claramente os blocos de personalização da mesa. */
function TraitGroupCard({
  title,
  trailing,
  children,
}: {
  title: string;
  trailing?: ReactNode;
  children: ReactNode;
}) {
  return (
    <YStack
      padding="$3.5"
      borderRadius="$md"
      backgroundColor="$bgSurfaceElevated"
      borderWidth={1}
      borderColor="$borderSubtle"
      gap="$3.5"
    >
      <XStack alignItems="center" justifyContent="space-between" gap="$2">
        <Text
          fontFamily="$heading"
          fontSize="$2"
          fontWeight="700"
          color="$textMuted"
          textTransform="uppercase"
          letterSpacing={0.6}
        >
          {title}
        </Text>
        {trailing ?? null}
      </XStack>
      {children}
    </YStack>
  );
}

function TraitField({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <YStack gap="$1.5">
      <XStack alignItems="baseline" justifyContent="space-between" gap="$2">
        <Text
          fontFamily="$body"
          fontSize="$3"
          fontWeight="600"
          color="$textPrimary"
        >
          {label}
        </Text>
        {hint ? (
          <Text fontFamily="$body" fontSize="$1" color="$textMuted">
            {hint}
          </Text>
        ) : null}
      </XStack>
      {children}
    </YStack>
  );
}

/** Controle segmentado exclusivo para escolhas únicas de 2–3 opções (ex.: Máquina, Estilo do tapete). */
function SegmentedControl<T extends string>({
  ariaLabel,
  options,
  value,
  onChange,
}: {
  ariaLabel: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <XStack
      role="group"
      aria-label={ariaLabel}
      padding={3}
      borderRadius="$pill"
      backgroundColor="$bgApp"
      borderWidth={1}
      borderColor="$borderSubtle"
      gap="$1"
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Button
            key={opt.value}
            flex={1}
            minHeight={32}
            paddingHorizontal="$2.5"
            paddingVertical="$1"
            borderRadius="$pill"
            borderWidth={0}
            aria-pressed={active}
            backgroundColor={active ? '$accent' : 'transparent'}
            cursor="pointer"
            onPress={() => onChange(opt.value)}
          >
            <Text
              fontFamily="$body"
              fontSize="$2"
              fontWeight={active ? '600' : '500'}
              color={active ? '$onPrimary' : '$textSecondary'}
            >
              {opt.label}
            </Text>
          </Button>
        );
      })}
    </XStack>
  );
}

function Swatches({
  label,
  colors,
  selected,
  allowNone,
  onSelect,
}: {
  label: string;
  colors: readonly string[];
  selected: number | null;
  allowNone?: boolean;
  onSelect: (index: number | null) => void;
}) {
  return (
    <TraitField label={label}>
      <XStack flexWrap="wrap" gap="$2">
        {allowNone ? (
          <Button
            width={28}
            height={28}
            padding={0}
            borderRadius="$pill"
            aria-label={`${label}: nenhum`}
            aria-pressed={selected === null}
            backgroundColor="$bgControl"
            borderWidth={selected === null ? 2 : 1}
            borderColor={selected === null ? '$accent' : '$borderSubtle'}
            alignItems="center"
            justifyContent="center"
            cursor="pointer"
            style={
              selected === null
                ? {
                    boxShadow:
                      '0 0 0 2px var(--bg-surface-elevated), 0 0 0 3.5px var(--accent)',
                  }
                : undefined
            }
            onPress={() => onSelect(null)}
          >
            <X size={13} color="var(--text-secondary)" aria-hidden={true} />
          </Button>
        ) : null}
        {colors.map((color, index) => {
          const isSelected = index === selected;
          return (
            <Button
              key={color}
              width={28}
              height={28}
              padding={0}
              borderRadius="$pill"
              aria-label={`${label} ${index + 1}`}
              aria-pressed={isSelected}
              backgroundColor={color}
              borderWidth={isSelected ? 2 : 1}
              borderColor={isSelected ? '$accent' : '$borderSubtle'}
              alignItems="center"
              justifyContent="center"
              cursor="pointer"
              style={
                isSelected
                  ? {
                      boxShadow:
                        '0 0 0 2px var(--bg-surface-elevated), 0 0 0 3.5px var(--accent)',
                    }
                  : undefined
              }
              onPress={() => onSelect(index)}
            >
              {isSelected ? (
                <Check
                  size={13}
                  color="#ffffff"
                  strokeWidth={2.5}
                  style={{ filter: 'drop-shadow(0 1px 1px rgba(0,0,0,0.65))' }}
                  aria-hidden={true}
                />
              ) : null}
            </Button>
          );
        })}
      </XStack>
    </TraitField>
  );
}

function OptionChip({
  label,
  active,
  disabled = false,
  showCheck = false,
  dataTag,
  onPress,
}: {
  label: string;
  active: boolean;
  disabled?: boolean;
  showCheck?: boolean;
  dataTag?: string;
  onPress: () => void;
}) {
  return (
    <Button
      disabled={disabled}
      aria-pressed={active}
      data-tag={dataTag}
      paddingHorizontal="$3"
      paddingVertical="$1.5"
      minHeight={34}
      borderRadius="$md"
      backgroundColor={active ? '$accent' : '$bgControl'}
      borderColor={active ? '$accent' : '$borderSubtle'}
      borderWidth={1}
      opacity={disabled ? 0.42 : 1}
      cursor={disabled ? 'not-allowed' : 'pointer'}
      onPress={onPress}
    >
      <XStack alignItems="center" gap="$1.5">
        {showCheck && active ? (
          <Check
            size={13}
            strokeWidth={2.4}
            color="var(--on-primary)"
            aria-hidden={true}
          />
        ) : null}
        <Text
          fontFamily="$body"
          fontSize="$2"
          fontWeight={active ? '600' : '500'}
          color={active ? '$onPrimary' : '$textBody'}
        >
          {label}
        </Text>
      </XStack>
    </Button>
  );
}

/** Mapeia máquina + monitor para o campo legado `computer` (mantém compatibilidade). */
const toLegacyComputer = (
  machine: DeskMachine,
  monitor: DeskMonitor,
): DeskComputer => {
  if (machine === 'laptop') {
    return monitor === 'none' ? 'laptop' : 'laptopMonitor';
  }
  if (monitor === 'dual') return 'dualMonitor';
  if (monitor === 'ultrawide') return 'ultrawide';
  if (monitor === 'triple') return 'tripleMonitor';
  return 'desktop';
};

/** Personalização da mesinha em Tamagui com prévia em pixel art ao vivo. */
export function DeskEditor({ initial, onSave, onClose }: Props) {
  const media = useMedia();
  const isMobile = Boolean((media as Record<string, boolean>).mobile);
  const labelInputId = useId();
  const initialSetup = resolveDeskSetup(initial);
  const [activeTab, setActiveTab] = useState<DeskSectionTab>('colors');
  const [draft, setDraft] = useState<DeskConfig>({
    ...initial,
    chair: initial.chair ?? 0,
    rugPattern: initial.rugPattern ?? 'bordered',
    machine: initialSetup.machine,
    monitor: initialSetup.monitor,
  });

  const [itemFilter, setItemFilter] = useState<string>(DESK_DECOR_TAG);
  const setup = resolveDeskSetup(draft);

  const sectionTabs: Array<{
    id: DeskSectionTab;
    label: string;
    badge?: string;
  }> = [
    { id: 'colors', label: 'Cores e tapete' },
    { id: 'setup', label: 'Equipamentos' },
    {
      id: 'decor',
      label: 'Enfeites',
      badge: `${draft.items.length}/${DESK_ITEM_LIMIT}`,
    },
  ];

  const visibleItems = DESK_ITEMS.filter((item) =>
    DESK_ITEM_TAGS[item]?.includes(itemFilter),
  );

  const selectMachine = (machine: DeskMachine) => {
    const nextMonitor: DeskMonitor =
      machine === 'desktop' && setup.monitor === 'none'
        ? 'single'
        : setup.monitor;
    setDraft((current) => ({
      ...current,
      machine,
      monitor: nextMonitor,
      computer: toLegacyComputer(machine, nextMonitor),
    }));
  };

  const selectMonitor = (monitor: DeskMonitor) => {
    setDraft((current) => ({
      ...current,
      machine: setup.machine,
      monitor,
      computer: toLegacyComputer(setup.machine, monitor),
    }));
  };

  const desk: DeskDef = {
    id: 'previa',
    name: 'Prévia',
    x: 0,
    y: 0,
    w: DESK_WIDTH,
    h: DESK_HEIGHT,
  };
  const viewW = DESK_WIDTH + PREVIEW_PADDING * 2;
  const viewH = DESK_HEIGHT + 70;

  const toggleItem = (item: DeskItem) =>
    setDraft((current) => {
      const has = current.items.includes(item);
      if (has)
        return { ...current, items: current.items.filter((i) => i !== item) };
      if (current.items.length >= DESK_ITEM_LIMIT) return current;
      return { ...current, items: [...current.items, item] };
    });

  const randomize = () => {
    const pick = <T,>(list: readonly T[]): T =>
      list[Math.floor(Math.random() * list.length)]!;
    const shuffled = [...DESK_ITEMS].sort(() => Math.random() - 0.5);
    const count = 2 + Math.floor(Math.random() * (DESK_ITEM_LIMIT - 1));
    const machine = pick(DESK_MACHINES);
    const monitorChoices =
      machine === 'desktop'
        ? DESK_MONITORS.filter((m) => m !== 'none')
        : DESK_MONITORS;
    const monitor = pick(monitorChoices);
    setDraft((current) => ({
      ...current,
      color: Math.floor(Math.random() * DESK_COLORS.length),
      chair: Math.floor(Math.random() * CHAIR_COLORS.length),
      rug:
        Math.random() < 0.15
          ? null
          : Math.floor(Math.random() * RUG_COLORS.length),
      rugPattern: pick(RUG_PATTERNS),
      machine,
      monitor,
      computer: toLegacyComputer(machine, monitor),
      items: shuffled.slice(0, count),
    }));
  };

  return (
    <ModalFrame
      title="Personalizar sua mesa"
      subtitle="Escolha cores, computador, tapete e enfeites da sua estação."
      icon={
        <Armchair
          size={18}
          strokeWidth={1.5}
          color="var(--text-primary)"
          aria-hidden={true}
        />
      }
      maxWidth={920}
      height="min(700px, 88dvh)"
      noPadding
      bodyScroll={false}
      onClose={onClose}
      headerActions={
        <ActionButton
          variant="secondary"
          size="sm"
          icon={<Dices size={14} strokeWidth={1.5} aria-hidden={true} />}
          onPress={randomize}
        >
          Aleatório
        </ActionButton>
      }
      footer={
        <>
          <ActionButton variant="secondary" size="sm" onPress={onClose}>
            Cancelar
          </ActionButton>
          <ActionButton
            size="sm"
            icon={<Save size={14} strokeWidth={1.5} aria-hidden={true} />}
            onPress={() => onSave(draft)}
          >
            Salvar
          </ActionButton>
        </>
      }
    >
      <XStack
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
          width={isMobile ? '100%' : 276}
          flexGrow={0}
          flexShrink={0}
          minHeight={0}
          padding={isMobile ? '$2.5' : '$3.5'}
          borderRadius="$lg"
          backgroundColor="$bgSurface"
          borderWidth={1}
          borderColor="$borderSubtle"
          gap={isMobile ? '$2.5' : '$3.5'}
          justifyContent="space-between"
          style={
            isMobile ? undefined : { overflowY: 'auto', overflowX: 'hidden' }
          }
        >
          <YStack gap={isMobile ? '$2.5' : '$3.5'}>
            <SurfaceCard
              flexShrink={0}
              alignItems="center"
              justifyContent="center"
              padding={isMobile ? '$2.5' : '$4'}
              style={{ backgroundColor: 'var(--bg-desk-preview)' }}
            >
              <svg
                width={viewW * PREVIEW_SCALE}
                height={viewH * PREVIEW_SCALE}
                viewBox={`${-PREVIEW_PADDING} -34 ${viewW} ${viewH}`}
                shapeRendering="crispEdges"
                aria-hidden="true"
                style={{
                  display: 'block',
                  maxWidth: '100%',
                  maxHeight: isMobile ? 104 : undefined,
                  width: isMobile ? 'auto' : '100%',
                  height: 'auto',
                }}
              >
                <DeskArt desk={desk} config={draft} freeHint={false} />
              </svg>
            </SurfaceCard>

            <TextField
              id={labelInputId}
              compact
              label="Plaquinha (aparece no balão da mesa)"
              value={draft.label}
              onChangeText={(label) => setDraft({ ...draft, label })}
              maxLength={DESK_LABEL_MAX_LENGTH}
              placeholder="Ex.: Mesa do time de produto"
            />
          </YStack>

          {!isMobile ? (
            <YStack
              padding="$2.5"
              borderRadius="$md"
              backgroundColor="$bgSurfaceElevated"
              borderWidth={1}
              borderColor="$borderSubtle"
            >
              <Text fontFamily="$body" fontSize="$2" color="$textMuted">
                {activeTab === 'setup'
                  ? `${DESK_MACHINE_LABELS[setup.machine]} · ${DESK_MONITOR_LABELS[setup.monitor]}.`
                  : activeTab === 'decor'
                    ? `Até ${DESK_ITEM_LIMIT} enfeites visíveis sobre a sua mesa.`
                    : 'As alterações aparecem ao vivo para todo o escritório.'}
              </Text>
            </YStack>
          ) : null}
        </YStack>

        <YStack
          flex={1}
          minWidth={0}
          minHeight={0}
          backgroundColor="$bgSurface"
          borderRadius="$lg"
          borderWidth={1}
          borderColor="$borderSubtle"
          overflow="hidden"
        >
          {/* Seletor segmentado em cápsula monocromática (Stitch 9A/9B/9C) */}
          <YStack
            flexShrink={0}
            padding={isMobile ? '$3' : '$3.5'}
            paddingBottom="$2.5"
            borderBottomWidth={1}
            borderBottomColor="$borderSubtle"
          >
            <XStack
              role="tablist"
              aria-label="Categorias da mesa"
              padding={4}
              borderRadius="$pill"
              backgroundColor="$bgSurfaceSubtle"
              borderWidth={1}
              borderColor="$borderSubtle"
              gap="$1"
              style={{ overflowX: 'auto', overflowY: 'hidden' }}
            >
              {sectionTabs.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <Button
                    key={tab.id}
                    role="tab"
                    aria-selected={active}
                    flex={1}
                    flexShrink={0}
                    minHeight={34}
                    backgroundColor={active ? '$accent' : 'transparent'}
                    borderWidth={0}
                    borderRadius="$pill"
                    paddingHorizontal="$3"
                    paddingVertical="$1.5"
                    cursor="pointer"
                    onPress={() => setActiveTab(tab.id)}
                  >
                    <XStack
                      alignItems="center"
                      justifyContent="center"
                      gap="$1.5"
                    >
                      <Text
                        fontFamily="$body"
                        fontSize="$3"
                        fontWeight="600"
                        color={active ? '$onPrimary' : '$textMuted'}
                        whiteSpace="nowrap"
                      >
                        {tab.label}
                      </Text>
                      {tab.badge ? (
                        <YStack
                          paddingHorizontal="$1.5"
                          paddingVertical={1}
                          borderRadius="$pill"
                          backgroundColor={active ? '$onPrimary' : '$bgSurface'}
                          borderWidth={active ? 0 : 1}
                          borderColor="$borderSubtle"
                        >
                          <Text
                            fontFamily="$mono"
                            fontSize="$1"
                            fontWeight="600"
                            color={active ? '$accent' : '$textPrimary'}
                          >
                            {tab.badge}
                          </Text>
                        </YStack>
                      ) : null}
                    </XStack>
                  </Button>
                );
              })}
            </XStack>
          </YStack>

          {/* Área rolável das opções da categoria selecionada */}
          <YStack
            flex={1}
            minHeight={0}
            padding={isMobile ? '$3' : '$4'}
            gap="$3.5"
            style={{
              overflowY: 'auto',
              overflowX: 'hidden',
              overscrollBehavior: 'contain',
            }}
          >
            {activeTab === 'colors' ? (
              <>
                <TraitGroupCard title="Móveis">
                  <Swatches
                    label="Cor da mesa"
                    colors={DESK_COLORS}
                    selected={draft.color}
                    onSelect={(color) =>
                      setDraft({ ...draft, color: color ?? 0 })
                    }
                  />
                  <Swatches
                    label="Cor da cadeira"
                    colors={CHAIR_COLORS}
                    selected={draft.chair ?? 0}
                    onSelect={(chair) =>
                      setDraft({ ...draft, chair: chair ?? 0 })
                    }
                  />
                </TraitGroupCard>

                <TraitGroupCard title="Tapete">
                  <Swatches
                    label="Cor do tapete"
                    colors={RUG_COLORS}
                    selected={draft.rug}
                    allowNone
                    onSelect={(rug) => setDraft({ ...draft, rug })}
                  />

                  {draft.rug !== null ? (
                    <TraitField label="Estilo do tapete">
                      <SegmentedControl
                        ariaLabel="Estilo do tapete"
                        options={RUG_PATTERNS.map((pattern) => ({
                          value: pattern,
                          label: RUG_PATTERN_LABELS[pattern],
                        }))}
                        value={draft.rugPattern ?? 'bordered'}
                        onChange={(rugPattern) =>
                          setDraft({ ...draft, rugPattern })
                        }
                      />
                    </TraitField>
                  ) : null}
                </TraitGroupCard>
              </>
            ) : null}

            {activeTab === 'setup' ? (
              <>
                <TraitGroupCard title="Computador">
                  <TraitField label="Tipo de máquina">
                    <SegmentedControl
                      ariaLabel="Tipo de computador"
                      options={DESK_MACHINES.map((machine) => ({
                        value: machine,
                        label: DESK_MACHINE_LABELS[machine],
                      }))}
                      value={setup.machine}
                      onChange={selectMachine}
                    />
                  </TraitField>
                </TraitGroupCard>

                <TraitGroupCard title="Telas">
                  <TraitField
                    label="Monitor(es)"
                    hint={
                      setup.machine === 'desktop'
                        ? 'Desktop exige ao menos 1 monitor'
                        : 'Opcional com notebook'
                    }
                  >
                    <XStack flexWrap="wrap" gap="$1.5">
                      {DESK_MONITORS.filter(
                        (m) => setup.machine === 'laptop' || m !== 'none',
                      ).map((monitor) => (
                        <OptionChip
                          key={monitor}
                          label={DESK_MONITOR_LABELS[monitor]}
                          active={setup.monitor === monitor}
                          onPress={() => selectMonitor(monitor)}
                        />
                      ))}
                    </XStack>
                  </TraitField>
                </TraitGroupCard>
              </>
            ) : null}

            {activeTab === 'decor' ? (
              <>
                {/* Resumo dos enfeites atualmente selecionados (com remoção rápida) */}
                <YStack
                  padding="$3"
                  borderRadius="$md"
                  backgroundColor="$bgApp"
                  borderWidth={1}
                  borderColor="$borderSubtle"
                  gap="$2"
                >
                  <XStack
                    alignItems="center"
                    justifyContent="space-between"
                    gap="$2"
                  >
                    <Text
                      fontFamily="$body"
                      fontSize="$2"
                      fontWeight="600"
                      color="$textSecondary"
                    >
                      Na sua mesa ({draft.items.length} de {DESK_ITEM_LIMIT})
                    </Text>
                    {draft.items.length > 0 ? (
                      <Button
                        paddingHorizontal="$2"
                        paddingVertical="$1"
                        borderRadius="$pill"
                        backgroundColor="transparent"
                        borderWidth={0}
                        cursor="pointer"
                        onPress={() => setDraft({ ...draft, items: [] })}
                      >
                        <Text
                          fontFamily="$body"
                          fontSize="$2"
                          fontWeight="600"
                          color="$dangerText"
                        >
                          Limpar tudo
                        </Text>
                      </Button>
                    ) : null}
                  </XStack>

                  {draft.items.length === 0 ? (
                    <Text fontFamily="$body" fontSize="$2" color="$textMuted">
                      Nenhum enfeite selecionado. Escolha até {DESK_ITEM_LIMIT}{' '}
                      itens abaixo.
                    </Text>
                  ) : (
                    <XStack flexWrap="wrap" gap="$1.5">
                      {draft.items.map((item) => (
                        <Button
                          key={item}
                          paddingHorizontal="$2.5"
                          paddingVertical="$1"
                          minHeight={28}
                          borderRadius="$pill"
                          backgroundColor="$bgControl"
                          borderWidth={1}
                          borderColor="$borderAccent"
                          cursor="pointer"
                          aria-label={`Remover ${DESK_ITEM_LABELS[item]}`}
                          onPress={() => toggleItem(item)}
                        >
                          <XStack alignItems="center" gap="$1.5">
                            <Text
                              fontFamily="$body"
                              fontSize="$2"
                              fontWeight="500"
                              color="$textPrimary"
                            >
                              {DESK_ITEM_LABELS[item]}
                            </Text>
                            <X
                              size={12}
                              strokeWidth={2}
                              color="var(--text-muted)"
                              aria-hidden={true}
                            />
                          </XStack>
                        </Button>
                      ))}
                    </XStack>
                  )}
                </YStack>

                {/* Catálogo de enfeites com barra de filtro claramente separada das opções */}
                <TraitGroupCard
                  title="Catálogo de enfeites"
                  trailing={
                    <Text fontFamily="$mono" fontSize="$1" color="$textMuted">
                      {visibleItems.length} itens
                    </Text>
                  }
                >
                  {/* Barra de filtro (track distinto em --bg-app com ícone de filtro) */}
                  <YStack gap="$1.5">
                    <XStack alignItems="center" gap="$1.5">
                      <Filter
                        size={12}
                        strokeWidth={1.75}
                        color="var(--text-muted)"
                        aria-hidden={true}
                      />
                      <Text
                        fontFamily="$body"
                        fontSize="$1"
                        fontWeight="600"
                        color="$textMuted"
                        textTransform="uppercase"
                        letterSpacing={0.5}
                      >
                        Filtrar por coleção
                      </Text>
                    </XStack>
                    <XStack
                      role="group"
                      aria-label="Filtrar enfeites por coleção"
                      padding={3}
                      borderRadius="$md"
                      backgroundColor="$bgApp"
                      borderWidth={1}
                      borderColor="$borderSubtle"
                      flexWrap="wrap"
                      gap="$1"
                    >
                      {ITEM_FILTER_TABS.map((tab) => {
                        const active = itemFilter === tab.tag;
                        return (
                          <Button
                            key={tab.tag}
                            aria-pressed={active}
                            paddingHorizontal="$2.5"
                            paddingVertical="$1"
                            minHeight={28}
                            borderRadius="$sm"
                            borderWidth={0}
                            backgroundColor={
                              active ? '$bgSurfaceElevated' : 'transparent'
                            }
                            cursor="pointer"
                            onPress={() => setItemFilter(tab.tag)}
                          >
                            <Text
                              fontFamily="$body"
                              fontSize="$2"
                              fontWeight={active ? '700' : '500'}
                              color={active ? '$textPrimary' : '$textMuted'}
                            >
                              {tab.label}
                            </Text>
                          </Button>
                        );
                      })}
                    </XStack>
                  </YStack>

                  {/* Opções selecionáveis com indicador explícito de seleção (✓) */}
                  <YStack
                    paddingTop="$2.5"
                    borderTopWidth={1}
                    borderTopColor="$borderSubtle"
                    gap="$2"
                  >
                    <Text fontFamily="$body" fontSize="$2" color="$textMuted">
                      Clique para adicionar ou remover da mesa:
                    </Text>
                    <XStack flexWrap="wrap" gap="$2">
                      {visibleItems.map((item) => {
                        const on = draft.items.includes(item);
                        const full =
                          !on && draft.items.length >= DESK_ITEM_LIMIT;
                        return (
                          <OptionChip
                            key={item}
                            label={DESK_ITEM_LABELS[item]}
                            active={on}
                            disabled={full}
                            showCheck
                            dataTag={DESK_DECOR_TAG}
                            onPress={() => toggleItem(item)}
                          />
                        );
                      })}
                    </XStack>
                  </YStack>
                </TraitGroupCard>
              </>
            ) : null}
          </YStack>
        </YStack>
      </XStack>
    </ModalFrame>
  );
}
