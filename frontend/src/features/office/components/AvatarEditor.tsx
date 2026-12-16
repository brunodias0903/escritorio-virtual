import { Check, Dices, Save, Trash2, Upload, UserRound } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { Button, Text, XStack, YStack, useMedia } from 'tamagui';

import {
  AVATAR_ACCESSORY_LABELS,
  AVATAR_BEARDS,
  AVATAR_BEARD_LABELS,
  AVATAR_BODY_SHAPES,
  AVATAR_BODY_SHAPE_LABELS,
  AVATAR_BODY_STYLE_LABELS,
  AVATAR_BOTTOM_LABELS,
  AVATAR_FACE_LABELS,
  AVATAR_HAIR_LENGTHS,
  AVATAR_HAIR_LENGTH_LABELS,
  AVATAR_TOP_LABELS,
  HAIR_COLORS,
  HAIR_STYLE_COUNT,
  HAIR_STYLE_LABELS,
  PANTS_COLORS,
  SHIRT_COLORS,
  SHOE_COLORS,
  SKIN_TONES,
  type Appearance,
  type AvatarAccessory,
  type AvatarBodyStyle,
  type AvatarBottom,
  type AvatarFace,
  type AvatarHeight,
  type AvatarShoe,
  type AvatarTop,
} from '@/shared/domain';
import {
  compressProfilePhoto,
  makeNotificationPhoto,
} from '@/shared/lib/photo';
import { ActionButton, ModalFrame, SurfaceCard } from '@/shared/ui/tamagui';

import type { Facing } from '../model/officeWorld';
import { buildSprite, SPRITE_H, SPRITE_W } from '../model/sprite';
import { FaceAvatar } from './FaceAvatar';

const PREVIEW_SCALE = 5;

/**
 * Apenas opções que produzem diferença visual real no pixel art (`sprite.ts`).
 * Valores legados (`neutral`, `tall`, `chill`, `smirk`, `beard`, `sweater`,
 * `cargo_shorts`, `skirt`, `running`, `loafers`, `slides`, `high_tops`) seguem
 * aceitos pelo schema para retrocompatibilidade e são normalizados ao editar.
 */
const DISTINCT_BODY_STYLES: readonly AvatarBodyStyle[] = [
  'masculine',
  'feminine',
];

const DISTINCT_HEIGHTS: ReadonlyArray<{ value: AvatarHeight; label: string }> =
  [
    { value: 'short', label: 'Baixo' },
    { value: 'average', label: 'Padrão' },
  ];

const DISTINCT_FACES: readonly AvatarFace[] = [
  'happy',
  'calm',
  'focused',
  'wink',
];

const DISTINCT_ACCESSORIES: readonly AvatarAccessory[] = [
  'none',
  'glasses',
  'sunglasses',
  'headphones',
  'cap',
  'beanie',
];

const DISTINCT_TOPS: readonly AvatarTop[] = [
  'tshirt',
  'polo',
  'hoodie',
  'jacket',
  'shirt_tie',
  'overalls',
  'striped',
];

const DISTINCT_BOTTOMS: readonly AvatarBottom[] = ['pants', 'shorts'];

const DISTINCT_SHOES: ReadonlyArray<{ value: AvatarShoe; label: string }> = [
  { value: 'sneakers', label: 'Tênis' },
  { value: 'boots', label: 'Bota / Cano alto' },
];

const normalizeBodyStyle = (
  value: AvatarBodyStyle | undefined,
): AvatarBodyStyle => (value === 'feminine' ? 'feminine' : 'masculine');

const normalizeHeight = (value: AvatarHeight | undefined): AvatarHeight =>
  value === 'short' ? 'short' : 'average';

const normalizeFace = (value: AvatarFace | undefined): AvatarFace => {
  if (!value) return 'happy';
  if (value === 'chill' || value === 'smirk') return 'calm';
  return DISTINCT_FACES.includes(value) ? value : 'happy';
};

const normalizeAccessory = (
  value: AvatarAccessory | undefined,
): AvatarAccessory =>
  value && DISTINCT_ACCESSORIES.includes(value) ? value : 'none';

const normalizeTop = (value: AvatarTop | undefined): AvatarTop =>
  value && DISTINCT_TOPS.includes(value) ? value : 'tshirt';

const normalizeBottom = (value: AvatarBottom | undefined): AvatarBottom =>
  value === 'pants' ? 'pants' : value ? 'shorts' : 'pants';

const normalizeShoe = (value: AvatarShoe | undefined): AvatarShoe =>
  value === 'boots' || value === 'high_tops' ? 'boots' : 'sneakers';

type AvatarSectionTab = 'body' | 'hair' | 'outfit';

const SECTION_TABS: Array<{ id: AvatarSectionTab; label: string }> = [
  { id: 'body', label: 'Corpo e rosto' },
  { id: 'hair', label: 'Cabelo e estilo' },
  { id: 'outfit', label: 'Roupas e calçados' },
];

const DIRECTIONS: Array<{ value: Facing; label: string }> = [
  { value: 'down', label: 'Frente' },
  { value: 'left', label: 'Lado' },
  { value: 'up', label: 'Costas' },
];

type Props = {
  initial: Appearance;
  onSave: (appearance: Appearance) => void;
  onClose: () => void;
};

/** Grupo visual com título para diferenciar claramente blocos de características. */
function TraitGroupCard({
  title,
  children,
}: {
  title: string;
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
      {children}
    </YStack>
  );
}

/** Campo com rótulo claro para cada característica individual. */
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

/** Controle segmentado exclusivo para atributos de 2–3 valores (ex.: Altura, Porte, Silhueta). */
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
            minHeight={30}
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
  onSelect,
}: {
  label: string;
  colors: readonly string[];
  selected: number;
  onSelect: (index: number) => void;
}) {
  return (
    <TraitField label={label}>
      <XStack flexWrap="wrap" gap="$2">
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

function StyleChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Button
      aria-pressed={active}
      paddingHorizontal="$3"
      paddingVertical="$1.5"
      minHeight={32}
      borderRadius="$md"
      backgroundColor={active ? '$accent' : '$bgControl'}
      borderColor={active ? '$accent' : '$borderSubtle'}
      borderWidth={1}
      cursor="pointer"
      onPress={onPress}
    >
      <Text
        fontFamily="$body"
        fontSize="$2"
        fontWeight={active ? '600' : '500'}
        color={active ? '$onPrimary' : '$textBody'}
      >
        {label}
      </Text>
    </Button>
  );
}

/** Escolha de aparência em pixel art + foto personalizada de perfil em Tamagui. */
export function AvatarEditor({ initial, onSave, onClose }: Props) {
  const media = useMedia();
  const isMobile = Boolean((media as Record<string, boolean>).mobile);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<AvatarSectionTab>('body');
  const [draft, setDraft] = useState<Appearance>({
    ...initial,
    pants: initial.pants ?? 0,
    shoes: initial.shoes ?? 0,
    accessory: normalizeAccessory(initial.accessory),
    bodyStyle: normalizeBodyStyle(initial.bodyStyle),
    bodyShape: initial.bodyShape ?? 'regular',
    height: normalizeHeight(initial.height),
    hairLength: initial.hairLength ?? (initial.style === 1 ? 'long' : 'short'),
    face: normalizeFace(initial.face),
    beard:
      initial.beard ?? (initial.accessory === 'beard' ? 'full_beard' : 'none'),
    topStyle: normalizeTop(initial.topStyle),
    bottomStyle: normalizeBottom(initial.bottomStyle),
    shoeStyle: normalizeShoe(initial.shoeStyle),
    photo: initial.photo ?? null,
    notificationPhoto: initial.notificationPhoto ?? null,
  });
  const [facing, setFacing] = useState<Facing>('down');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState('');

  const rects = buildSprite(draft, facing, 0);

  const randomize = () => {
    const pick = <T,>(list: readonly T[]): T =>
      list[Math.floor(Math.random() * list.length)]!;
    setDraft((current) => ({
      ...current,
      skin: Math.floor(Math.random() * SKIN_TONES.length),
      hair: Math.floor(Math.random() * HAIR_COLORS.length),
      style: Math.floor(Math.random() * HAIR_STYLE_COUNT),
      shirt: Math.floor(Math.random() * SHIRT_COLORS.length),
      pants: Math.floor(Math.random() * PANTS_COLORS.length),
      shoes: Math.floor(Math.random() * SHOE_COLORS.length),
      accessory: pick(DISTINCT_ACCESSORIES),
      bodyStyle: pick(DISTINCT_BODY_STYLES),
      bodyShape: pick(AVATAR_BODY_SHAPES),
      height: pick(DISTINCT_HEIGHTS).value,
      hairLength: pick(AVATAR_HAIR_LENGTHS),
      face: pick(DISTINCT_FACES),
      beard: Math.random() < 0.55 ? 'none' : pick(AVATAR_BEARDS),
      topStyle: pick(DISTINCT_TOPS),
      bottomStyle: pick(DISTINCT_BOTTOMS),
      shoeStyle: pick(DISTINCT_SHOES).value,
    }));
  };

  const handlePhotoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setPhotoError('');
    setPhotoBusy(true);
    try {
      const dataUrl = await compressProfilePhoto(file);
      const notificationPhoto = await makeNotificationPhoto(dataUrl);
      setDraft((current) => ({
        ...current,
        photo: dataUrl,
        notificationPhoto,
      }));
    } catch (err) {
      setPhotoError(
        err instanceof Error ? err.message : 'Erro ao processar a imagem.',
      );
    } finally {
      setPhotoBusy(false);
    }
  };

  const previewScale = isMobile ? 3.5 : PREVIEW_SCALE;

  return (
    <ModalFrame
      title="Seu avatar e foto"
      subtitle="Personalize seu personagem no mapa e a foto exibida no chat."
      icon={
        <UserRound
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
        <XStack
          flexDirection={isMobile ? 'row' : 'column'}
          width={isMobile ? '100%' : 256}
          flexGrow={0}
          flexShrink={0}
          minHeight={0}
          padding={isMobile ? '$2.5' : '$3.5'}
          borderRadius="$lg"
          backgroundColor="$bgSurface"
          borderWidth={1}
          borderColor="$borderSubtle"
          gap={isMobile ? '$2.5' : '$3'}
          alignItems="stretch"
          style={
            isMobile ? undefined : { overflowY: 'auto', overflowX: 'hidden' }
          }
        >
          <SurfaceCard
            flex={isMobile ? 1 : undefined}
            flexShrink={0}
            alignItems="center"
            justifyContent="center"
            padding={isMobile ? '$2.5' : '$3.5'}
            gap={isMobile ? '$2' : '$3'}
          >
            <svg
              width={SPRITE_W * previewScale}
              height={(SPRITE_H + 1) * previewScale}
              shapeRendering="crispEdges"
              aria-hidden="true"
              style={{ display: 'block' }}
            >
              {rects.map((r, index) => (
                <rect
                  key={index}
                  x={r.x * previewScale}
                  y={(r.y + 1) * previewScale}
                  width={r.w * previewScale}
                  height={r.h * previewScale}
                  fill={r.fill}
                />
              ))}
            </svg>
            <SegmentedControl
              ariaLabel="Ângulo"
              options={DIRECTIONS}
              value={facing}
              onChange={setFacing}
            />
          </SurfaceCard>

          <SurfaceCard
            flex={isMobile ? 1 : undefined}
            flexShrink={0}
            alignItems="center"
            justifyContent="center"
            padding={isMobile ? '$2.5' : '$3.5'}
            gap="$2"
          >
            <FaceAvatar appearance={draft} size={isMobile ? 52 : 64} />
            {!isMobile ? (
              <Text
                fontFamily="$body"
                fontSize="$2"
                color="$textMuted"
                textAlign="center"
              >
                {draft.photo
                  ? 'Passe o mouse na foto para girar e ver o pixel art'
                  : 'Adicione uma foto para usar no perfil'}
              </Text>
            ) : null}
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              onChange={(e) => void handlePhotoChange(e)}
            />
            <XStack gap="$1.5" flexWrap="wrap" justifyContent="center">
              <ActionButton
                variant="secondary"
                size="sm"
                loading={photoBusy}
                icon={<Upload size={13} strokeWidth={1.5} aria-hidden={true} />}
                onPress={() => fileRef.current?.click()}
              >
                {photoBusy
                  ? 'Processando…'
                  : draft.photo
                    ? 'Trocar foto'
                    : 'Escolher foto'}
              </ActionButton>
              {draft.photo ? (
                <ActionButton
                  variant="danger"
                  size="sm"
                  icon={
                    <Trash2 size={13} strokeWidth={1.5} aria-hidden={true} />
                  }
                  onPress={() =>
                    setDraft((current) => ({
                      ...current,
                      photo: null,
                      notificationPhoto: null,
                    }))
                  }
                >
                  Remover
                </ActionButton>
              ) : null}
            </XStack>
            {photoError ? (
              <Text
                fontFamily="$body"
                fontSize="$2"
                color="$dangerText"
                role="alert"
              >
                {photoError}
              </Text>
            ) : null}
          </SurfaceCard>
        </XStack>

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
          {/* Seletor segmentado em cápsula monocromática (Stitch 10) */}
          <YStack
            flexShrink={0}
            padding={isMobile ? '$3' : '$3.5'}
            paddingBottom="$2.5"
            borderBottomWidth={1}
            borderBottomColor="$borderSubtle"
          >
            <XStack
              role="tablist"
              aria-label="Categorias do avatar"
              padding={4}
              borderRadius="$pill"
              backgroundColor="$bgSurfaceSubtle"
              borderWidth={1}
              borderColor="$borderSubtle"
              gap="$1"
              style={{ overflowX: 'auto', overflowY: 'hidden' }}
            >
              {SECTION_TABS.map((tab) => {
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
                    <Text
                      fontFamily="$body"
                      fontSize="$3"
                      fontWeight="600"
                      color={active ? '$onPrimary' : '$textMuted'}
                      whiteSpace="nowrap"
                    >
                      {tab.label}
                    </Text>
                  </Button>
                );
              })}
            </XStack>
          </YStack>

          {/* Conteúdo rolável exclusivo da categoria selecionada */}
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
            {activeTab === 'body' ? (
              <>
                <TraitGroupCard title="Estrutura corporal">
                  <TraitField label="Silhueta / Gênero">
                    <SegmentedControl
                      ariaLabel="Silhueta ou gênero"
                      options={DISTINCT_BODY_STYLES.map((bodyStyle) => ({
                        value: bodyStyle,
                        label: AVATAR_BODY_STYLE_LABELS[bodyStyle],
                      }))}
                      value={normalizeBodyStyle(draft.bodyStyle)}
                      onChange={(bodyStyle) =>
                        setDraft({ ...draft, bodyStyle })
                      }
                    />
                  </TraitField>

                  <TraitField label="Porte físico">
                    <SegmentedControl
                      ariaLabel="Porte físico"
                      options={AVATAR_BODY_SHAPES.map((shape) => ({
                        value: shape,
                        label: AVATAR_BODY_SHAPE_LABELS[shape],
                      }))}
                      value={draft.bodyShape ?? 'regular'}
                      onChange={(bodyShape) =>
                        setDraft({ ...draft, bodyShape })
                      }
                    />
                  </TraitField>

                  <TraitField label="Altura">
                    <SegmentedControl
                      ariaLabel="Altura"
                      options={DISTINCT_HEIGHTS}
                      value={normalizeHeight(draft.height)}
                      onChange={(height) => setDraft({ ...draft, height })}
                    />
                  </TraitField>
                </TraitGroupCard>

                <TraitGroupCard title="Pele e expressão">
                  <Swatches
                    label="Tom de pele"
                    colors={SKIN_TONES}
                    selected={draft.skin}
                    onSelect={(skin) => setDraft({ ...draft, skin })}
                  />

                  <TraitField label="Expressão do rosto">
                    <XStack flexWrap="wrap" gap="$1.5">
                      {DISTINCT_FACES.map((face) => (
                        <StyleChip
                          key={face}
                          label={AVATAR_FACE_LABELS[face]}
                          active={normalizeFace(draft.face) === face}
                          onPress={() => setDraft({ ...draft, face })}
                        />
                      ))}
                    </XStack>
                  </TraitField>
                </TraitGroupCard>
              </>
            ) : null}

            {activeTab === 'hair' ? (
              <>
                <TraitGroupCard title="Cabelo">
                  <TraitField label="Estilo do corte">
                    <XStack flexWrap="wrap" gap="$1.5">
                      {Array.from({ length: HAIR_STYLE_COUNT }, (_, style) => (
                        <StyleChip
                          key={style}
                          label={HAIR_STYLE_LABELS[style]!}
                          active={style === draft.style}
                          onPress={() => setDraft({ ...draft, style })}
                        />
                      ))}
                    </XStack>
                  </TraitField>

                  <TraitField
                    label="Comprimento"
                    hint={
                      draft.style === 3 ||
                      draft.style === 4 ||
                      draft.style === 7
                        ? 'Sem efeito em Careca, Moicano ou Coque'
                        : undefined
                    }
                  >
                    <SegmentedControl
                      ariaLabel="Comprimento do cabelo"
                      options={AVATAR_HAIR_LENGTHS.map((hairLength) => ({
                        value: hairLength,
                        label: AVATAR_HAIR_LENGTH_LABELS[hairLength],
                      }))}
                      value={draft.hairLength ?? 'short'}
                      onChange={(hairLength) =>
                        setDraft({ ...draft, hairLength })
                      }
                    />
                  </TraitField>

                  <Swatches
                    label="Cor do cabelo e barba"
                    colors={HAIR_COLORS}
                    selected={draft.hair}
                    onSelect={(hair) => setDraft({ ...draft, hair })}
                  />
                </TraitGroupCard>

                <TraitGroupCard title="Barba e acessórios">
                  <TraitField label="Barba e bigode">
                    <XStack flexWrap="wrap" gap="$1.5">
                      {AVATAR_BEARDS.map((beard) => (
                        <StyleChip
                          key={beard}
                          label={AVATAR_BEARD_LABELS[beard]}
                          active={(draft.beard ?? 'none') === beard}
                          onPress={() => setDraft({ ...draft, beard })}
                        />
                      ))}
                    </XStack>
                  </TraitField>

                  <TraitField label="Acessório">
                    <XStack flexWrap="wrap" gap="$1.5">
                      {DISTINCT_ACCESSORIES.map((accessory) => (
                        <StyleChip
                          key={accessory}
                          label={AVATAR_ACCESSORY_LABELS[accessory]}
                          active={
                            normalizeAccessory(draft.accessory) === accessory
                          }
                          onPress={() => setDraft({ ...draft, accessory })}
                        />
                      ))}
                    </XStack>
                  </TraitField>
                </TraitGroupCard>
              </>
            ) : null}

            {activeTab === 'outfit' ? (
              <>
                <TraitGroupCard title="Parte superior">
                  <TraitField label="Modelo">
                    <XStack flexWrap="wrap" gap="$1.5">
                      {DISTINCT_TOPS.map((topStyle) => (
                        <StyleChip
                          key={topStyle}
                          label={AVATAR_TOP_LABELS[topStyle]}
                          active={normalizeTop(draft.topStyle) === topStyle}
                          onPress={() => setDraft({ ...draft, topStyle })}
                        />
                      ))}
                    </XStack>
                  </TraitField>

                  <Swatches
                    label="Cor da roupa superior"
                    colors={SHIRT_COLORS}
                    selected={draft.shirt}
                    onSelect={(shirt) => setDraft({ ...draft, shirt })}
                  />
                </TraitGroupCard>

                <TraitGroupCard title="Parte inferior">
                  <TraitField label="Modelo">
                    <SegmentedControl
                      ariaLabel="Modelo da parte inferior"
                      options={DISTINCT_BOTTOMS.map((bottomStyle) => ({
                        value: bottomStyle,
                        label: AVATAR_BOTTOM_LABELS[bottomStyle],
                      }))}
                      value={normalizeBottom(draft.bottomStyle)}
                      onChange={(bottomStyle) =>
                        setDraft({ ...draft, bottomStyle })
                      }
                    />
                  </TraitField>

                  <Swatches
                    label="Cor da parte inferior"
                    colors={PANTS_COLORS}
                    selected={draft.pants ?? 0}
                    onSelect={(pants) => setDraft({ ...draft, pants })}
                  />
                </TraitGroupCard>

                <TraitGroupCard title="Calçado">
                  <TraitField label="Modelo">
                    <SegmentedControl
                      ariaLabel="Modelo do calçado"
                      options={DISTINCT_SHOES}
                      value={normalizeShoe(draft.shoeStyle)}
                      onChange={(shoeStyle) =>
                        setDraft({ ...draft, shoeStyle })
                      }
                    />
                  </TraitField>

                  <Swatches
                    label="Cor do calçado"
                    colors={SHOE_COLORS}
                    selected={draft.shoes ?? 0}
                    onSelect={(shoes) => setDraft({ ...draft, shoes })}
                  />
                </TraitGroupCard>
              </>
            ) : null}
          </YStack>
        </YStack>
      </XStack>
    </ModalFrame>
  );
}
