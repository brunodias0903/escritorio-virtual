import { Check, Dices, Save, Trash2, Upload, UserRound } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { Button, Text, XStack, YStack, useMedia } from 'tamagui';

import {
  AVATAR_ACCESSORIES,
  AVATAR_ACCESSORY_LABELS,
  AVATAR_BEARDS,
  AVATAR_BEARD_LABELS,
  AVATAR_BODY_SHAPES,
  AVATAR_BODY_SHAPE_LABELS,
  AVATAR_BODY_STYLES,
  AVATAR_BODY_STYLE_LABELS,
  AVATAR_BOTTOMS,
  AVATAR_BOTTOM_LABELS,
  AVATAR_FACES,
  AVATAR_FACE_LABELS,
  AVATAR_HAIR_LENGTHS,
  AVATAR_HAIR_LENGTH_LABELS,
  AVATAR_HEIGHTS,
  AVATAR_HEIGHT_LABELS,
  AVATAR_SHOES,
  AVATAR_SHOE_LABELS,
  AVATAR_TOPS,
  AVATAR_TOP_LABELS,
  HAIR_COLORS,
  HAIR_STYLE_COUNT,
  HAIR_STYLE_LABELS,
  PANTS_COLORS,
  SHIRT_COLORS,
  SHOE_COLORS,
  SKIN_TONES,
  type Appearance,
} from '@/shared/domain';
import { compressProfilePhoto } from '@/shared/lib/photo';
import { ActionButton, ModalFrame, SurfaceCard } from '@/shared/ui/tamagui';

import type { Facing } from '../model/officeWorld';
import { buildSprite, SPRITE_H, SPRITE_W } from '../model/sprite';
import { FaceAvatar } from './FaceAvatar';

const PREVIEW_SCALE = 5;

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
    accessory: initial.accessory ?? 'none',
    bodyStyle: initial.bodyStyle ?? 'masculine',
    bodyShape: initial.bodyShape ?? 'regular',
    height: initial.height ?? 'average',
    hairLength: initial.hairLength ?? (initial.style === 1 ? 'long' : 'short'),
    face: initial.face ?? 'happy',
    beard:
      initial.beard ?? (initial.accessory === 'beard' ? 'full_beard' : 'none'),
    topStyle: initial.topStyle ?? 'tshirt',
    bottomStyle: initial.bottomStyle ?? 'pants',
    shoeStyle: initial.shoeStyle ?? 'sneakers',
    photo: initial.photo ?? null,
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
      accessory: pick(AVATAR_ACCESSORIES),
      bodyShape: pick(AVATAR_BODY_SHAPES),
      height: pick(AVATAR_HEIGHTS),
      hairLength: pick(AVATAR_HAIR_LENGTHS),
      face: pick(AVATAR_FACES),
      beard: Math.random() < 0.55 ? 'none' : pick(AVATAR_BEARDS),
      topStyle: pick(AVATAR_TOPS),
      bottomStyle: pick(AVATAR_BOTTOMS),
      shoeStyle: pick(AVATAR_SHOES),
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
      setDraft((current) => ({ ...current, photo: dataUrl }));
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
          width={isMobile ? '100%' : 240}
          flexGrow={0}
          flexShrink={0}
          minHeight={0}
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
                    setDraft((current) => ({ ...current, photo: null }))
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
          {/* Barra fixa de categorias (visualmente distinta das opções internas) */}
          <XStack
            role="tablist"
            aria-label="Categorias do avatar"
            flexShrink={0}
            paddingHorizontal={isMobile ? '$3' : '$4'}
            paddingTop="$2.5"
            borderBottomWidth={1}
            borderBottomColor="$borderSubtle"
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
                  flexShrink={0}
                  backgroundColor="transparent"
                  borderWidth={0}
                  borderBottomWidth={2}
                  borderBottomColor={active ? '$accent' : 'transparent'}
                  borderRadius={0}
                  paddingHorizontal="$3"
                  paddingVertical="$2"
                  cursor="pointer"
                  onPress={() => setActiveTab(tab.id)}
                >
                  <Text
                    fontFamily="$heading"
                    fontSize="$3"
                    fontWeight={active ? '700' : '500'}
                    color={active ? '$textPrimary' : '$textMuted'}
                    whiteSpace="nowrap"
                  >
                    {tab.label}
                  </Text>
                </Button>
              );
            })}
          </XStack>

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
                      options={AVATAR_BODY_STYLES.map((bodyStyle) => ({
                        value: bodyStyle,
                        label: AVATAR_BODY_STYLE_LABELS[bodyStyle],
                      }))}
                      value={draft.bodyStyle ?? 'masculine'}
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
                      options={AVATAR_HEIGHTS.map((height) => ({
                        value: height,
                        label: AVATAR_HEIGHT_LABELS[height],
                      }))}
                      value={draft.height ?? 'average'}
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
                      {AVATAR_FACES.map((face) => (
                        <StyleChip
                          key={face}
                          label={AVATAR_FACE_LABELS[face]}
                          active={(draft.face ?? 'happy') === face}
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
                      draft.style === 3 ? 'Sem efeito em Careca' : undefined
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
                      {AVATAR_ACCESSORIES.map((accessory) => (
                        <StyleChip
                          key={accessory}
                          label={AVATAR_ACCESSORY_LABELS[accessory]}
                          active={(draft.accessory ?? 'none') === accessory}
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
                      {AVATAR_TOPS.map((topStyle) => (
                        <StyleChip
                          key={topStyle}
                          label={AVATAR_TOP_LABELS[topStyle]}
                          active={(draft.topStyle ?? 'tshirt') === topStyle}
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
                  <TraitField label="Calça, bermuda ou saia">
                    <XStack flexWrap="wrap" gap="$1.5">
                      {AVATAR_BOTTOMS.map((bottomStyle) => (
                        <StyleChip
                          key={bottomStyle}
                          label={AVATAR_BOTTOM_LABELS[bottomStyle]}
                          active={
                            (draft.bottomStyle ?? 'pants') === bottomStyle
                          }
                          onPress={() => setDraft({ ...draft, bottomStyle })}
                        />
                      ))}
                    </XStack>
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
                    <XStack flexWrap="wrap" gap="$1.5">
                      {AVATAR_SHOES.map((shoeStyle) => (
                        <StyleChip
                          key={shoeStyle}
                          label={AVATAR_SHOE_LABELS[shoeStyle]}
                          active={(draft.shoeStyle ?? 'sneakers') === shoeStyle}
                          onPress={() => setDraft({ ...draft, shoeStyle })}
                        />
                      ))}
                    </XStack>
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
