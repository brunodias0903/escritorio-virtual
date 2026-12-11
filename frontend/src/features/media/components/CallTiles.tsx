import { useEffect, useRef, useState } from 'react';

import { useWindowSize } from '@/shared/hooks/useWindowSize';
import { Icon } from '@/shared/ui/Icon';

import { useCallReactionStore } from '../model/callReactionStore';
import type { CallTile } from '../model/callTypes';
import {
  MOBILE_CHIP_HEIGHT,
  MOBILE_CHIP_WIDTH,
  SCREEN_RATIO,
  TILE_GAP,
  TILE_RATIO,
  mapBarTileWidth,
} from '../model/tileLayout';
import { Tile, TileButton } from './CallTileCard';
import styles from './CallTiles.module.css';
import {
  MeetCallView,
  type ActiveCallMeeting,
  type MeetControlsProps,
} from './MeetCallView';

export type { ActiveCallMeeting, MeetControlsProps } from './MeetCallView';

export type CallTilesProps = {
  tiles: CallTile[];
  /** Largura da área do mapa, para repartir os quadros. */
  width: number;
  /** Tela pequena: quadros menores e tira compacta no topo. */
  compact: boolean;
  /** Chave do quadro de câmera ampliado em destaque centralizado (ex.: 'self' ou tile.key). */
  spotlightKey?: string | null;
  onSpotlightChange?: (key: string | null) => void;
  /** Modo expandido estilo Google Meet. */
  meetExpanded?: boolean;
  onMeetExpandedChange?: (expanded: boolean) => void;
  /** Título exibido no cabeçalho do modo Meet. */
  callTitle?: string | null;
  /** Controles da barra inferior dentro do modo Meet. */
  meetControls?: MeetControlsProps;
  /** Mensagens não lidas para o atalho de chat no mobile. */
  unreadCount?: number;
  onOpenChat?: () => void;
  /** Envia uma reação flutuante estilo Google Meet para todos na chamada. */
  onSendReaction?: (emoji: string) => void;
  /** Reunião agendada ativa na sala atual (habilita chat persistido da reunião na chamada). */
  activeMeeting?: ActiveCallMeeting | null;
  onNotify?: (text: string) => void;
};

/** Ordena participantes priorizando tela compartilhada, câmera ligada e quem está falando. */
function tilePriority(tile: CallTile): number {
  let score = 0;
  if (tile.kind === 'screen') score += 100;
  if (tile.track !== null) score += 40;
  if (tile.speaking) score += 20;
  if (!tile.self) score += 10;
  return score;
}

function sortTilesForMobile(tiles: CallTile[]): CallTile[] {
  return [...tiles].sort((a, b) => tilePriority(b) - tilePriority(a));
}

/**
 * Quadros da chamada:
 * - No mapa: todos os quadros (próprio à direita e demais no topo) usam o mesmo tamanho compacto;
 * - Botão dedicado em Web e Mobile para expandir a chamada para o modo estilo Google Meet;
 * - Telas compartilhadas podem ser recolhidas ou ampliadas diretamente no palco Meet.
 */
export function CallTiles({
  tiles,
  width,
  compact,
  spotlightKey = null,
  onSpotlightChange,
  meetExpanded: controlledMeetExpanded,
  onMeetExpandedChange,
  callTitle,
  meetControls,
  unreadCount = 0,
  onOpenChat,
  onSendReaction,
  activeMeeting,
  onNotify,
}: CallTilesProps) {
  const { height: windowHeight } = useWindowSize();
  const floatingReactions = useCallReactionStore((s) => s.items);
  const [internalMeetExpanded, setInternalMeetExpanded] = useState(false);
  const [pinnedKey, setPinnedKey] = useState<string | null>(null);
  const [collapsedScreens, setCollapsedScreens] = useState<
    Record<string, boolean>
  >({});
  const carouselRef = useRef<HTMLDivElement>(null);

  const isMeetExpanded = controlledMeetExpanded ?? internalMeetExpanded;
  const setMeetExpanded = (next: boolean) => {
    setInternalMeetExpanded(next);
    onMeetExpandedChange?.(next);
  };

  const toggleScreenCollapsed = (key: string) => {
    setCollapsedScreens((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const scrollCarousel = (delta: number) => {
    carouselRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const mine = tiles.filter((t) => t.self && t.kind === 'camera');
  const myShare = tiles.filter((t) => t.self && t.kind === 'screen');
  const shares = tiles.filter((t) => !t.self && t.kind === 'screen');
  const others = tiles.filter((t) => !t.self && t.kind === 'camera');

  const spotlightTile =
    spotlightKey === 'self'
      ? (mine[0] ?? null)
      : spotlightKey
        ? (tiles.find((t) => t.key === spotlightKey) ?? null)
        : null;

  const rowOthers =
    spotlightTile && !spotlightTile.self
      ? others.filter((t) => t.key !== spotlightTile.key)
      : others;

  useEffect(() => {
    if (!spotlightTile && !isMeetExpanded) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (isMeetExpanded) {
        if (pinnedKey && tiles.some((t) => t.key === pinnedKey)) {
          setPinnedKey(null);
        } else {
          setPinnedKey(null);
          setInternalMeetExpanded(false);
          onMeetExpandedChange?.(false);
        }
        return;
      }
      if (spotlightTile && onSpotlightChange) onSpotlightChange(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    spotlightTile,
    isMeetExpanded,
    pinnedKey,
    tiles,
    onSpotlightChange,
    onMeetExpandedChange,
  ]);

  if (tiles.length === 0) return null;

  if (isMeetExpanded) {
    return (
      <MeetCallView
        tiles={tiles}
        compact={compact}
        callTitle={callTitle}
        pinnedKey={pinnedKey}
        onPinChange={setPinnedKey}
        onMinimize={() => {
          setPinnedKey(null);
          setMeetExpanded(false);
        }}
        meetControls={meetControls}
        unreadCount={unreadCount}
        onOpenChat={onOpenChat}
        onSendReaction={onSendReaction}
        activeMeeting={activeMeeting}
        onNotify={onNotify}
      />
    );
  }

  const reactionOverlay =
    floatingReactions.length > 0 ? (
      <div
        className={styles.reactionStageOverlay}
        aria-live="polite"
        aria-atomic="false"
      >
        {floatingReactions.map((r) => (
          <div
            key={r.id}
            className={styles.floatingReaction}
            style={{ left: `${r.xPct}%` }}
          >
            <span className={styles.floatingReactionEmoji}>{r.emoji}</span>
            <span className={styles.floatingReactionAuthor}>
              {r.author.split(' ')[0]}
            </span>
          </div>
        ))}
      </div>
    ) : null;

  const openMeetPinned = (key: string) => {
    onSpotlightChange?.(null);
    setPinnedKey(key);
    setMeetExpanded(true);
  };

  // --- Experiência compacta Mobile (tira uniforme + botão Expandir para modo Meet) ---
  if (compact) {
    const sorted = sortTilesForMobile(tiles);
    if (spotlightTile) {
      const spotW = Math.min(480, Math.max(240, width - 24));
      const spotH = Math.min(
        Math.round(
          spotW * (spotlightTile.kind === 'screen' ? SCREEN_RATIO : TILE_RATIO),
        ),
        Math.max(180, windowHeight - 280),
      );
      return (
        <div className={styles.layer}>
          <div className={styles.mobileSpotWrap}>
            <Tile tile={spotlightTile} width={spotW} height={spotH}>
              <div className={styles.tileActions}>
                <TileButton
                  big
                  icon="grid"
                  label="Modo Meet"
                  onClick={() => openMeetPinned(spotlightTile.key)}
                />
                <TileButton
                  big
                  icon="shrink"
                  label="Reduzir"
                  onClick={() => onSpotlightChange?.(null)}
                />
              </div>
            </Tile>
          </div>
        </div>
      );
    }

    return (
      <div className={styles.layer}>
        {reactionOverlay}
        <div className={styles.mobileCallDock}>
          <div className={styles.mobileStrip}>
            {sorted.map((tile) => (
              <button
                key={tile.key}
                type="button"
                className={styles.mobileChipBtn}
                aria-label={`Ampliar ${tile.label}`}
                onClick={() =>
                  onSpotlightChange
                    ? onSpotlightChange(tile.self ? 'self' : tile.key)
                    : openMeetPinned(tile.key)
                }
              >
                <Tile
                  tile={tile}
                  width={MOBILE_CHIP_WIDTH}
                  height={MOBILE_CHIP_HEIGHT}
                />
              </button>
            ))}
          </div>
          <button
            type="button"
            className={styles.mobileExpandBtn}
            aria-label={`Expandir chamada (${sorted.length})`}
            onClick={() => {
              setPinnedKey(null);
              setMeetExpanded(true);
            }}
          >
            <Icon name="grid" size={16} color="currentColor" />
            <span>Meet</span>
          </button>
        </div>
      </div>
    );
  }

  // --- Experiência Web / Desktop / Tablet: tamanho uniforme com o quadro próprio à direita ---
  const barTileWidth = mapBarTileWidth(width);
  const barTileHeight = Math.round(barTileWidth * TILE_RATIO);
  const orphanScreenWidth = Math.round(barTileHeight / SCREEN_RATIO);

  const isLandscapeMobile = compact && windowHeight < 540;
  const maxSpotW = isLandscapeMobile
    ? Math.max(200, Math.min(360, width - 456))
    : Math.min(540, Math.max(260, width - 336));
  const maxSpotH = Math.max(
    180,
    windowHeight - (rowOthers.length + shares.length > 0 ? 300 : 180),
  );
  const spotWidth = Math.round(Math.min(maxSpotW, maxSpotH / TILE_RATIO));
  const spotHeight = Math.round(spotWidth * TILE_RATIO);
  const canTrueCenter = width >= spotWidth + 620;

  const hasRightSelfTiles =
    (mine.length > 0 && !spotlightTile?.self) || myShare.length > 0;
  const rightDockWidth = barTileWidth;

  const pairedOthers = rowOthers.map((cam) => ({
    cam,
    screen: shares.find((s) => s.key === `${cam.key}-screen`) ?? null,
  }));
  const orphanShares = shares.filter(
    (s) => !rowOthers.some((cam) => s.key === `${cam.key}-screen`),
  );
  const topCarouselCount = pairedOthers.length + orphanShares.length;
  const estimatedCarouselContentW =
    pairedOthers.length * (barTileWidth + TILE_GAP) +
    orphanShares.length * (orphanScreenWidth + TILE_GAP);
  const availableCarouselW = Math.max(0, width - rightDockWidth - 48);
  const needsCarouselArrows =
    topCarouselCount > 1 && estimatedCarouselContentW > availableCarouselW;

  const renderScreenSlot = (screen: CallTile, w: number) => {
    const isCollapsed = Boolean(collapsedScreens[screen.key]);
    if (isCollapsed) {
      return (
        <div key={screen.key} className={styles.screenCollapsedRow}>
          <button
            type="button"
            className={styles.screenCollapsedBtn}
            onClick={() => toggleScreenCollapsed(screen.key)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Icon name="screen" size={14} color="currentColor" />
            <span>Mostrar tela</span>
          </button>
          <TileButton
            icon="expand"
            label="Ampliar a tela"
            onClick={() => openMeetPinned(screen.key)}
          />
        </div>
      );
    }
    return (
      <Tile
        key={screen.key}
        tile={screen}
        width={w}
        height={Math.round(w * SCREEN_RATIO)}
      >
        <div className={styles.tileActions}>
          <TileButton
            icon="chevronUp"
            label="Recolher tela"
            onClick={() => toggleScreenCollapsed(screen.key)}
          />
          <TileButton
            icon="expand"
            label="Ampliar a tela"
            onClick={() => openMeetPinned(screen.key)}
          />
        </div>
      </Tile>
    );
  };

  return (
    <div className={styles.layer}>
      {reactionOverlay}
      {topCarouselCount > 0 ? (
        <div
          className={styles.carouselWrap}
          style={{ right: rightDockWidth + 32 }}
        >
          {needsCarouselArrows ? (
            <button
              type="button"
              className={styles.carouselBtn}
              aria-label="Câmeras anteriores"
              onClick={() => scrollCarousel(-(barTileWidth + TILE_GAP))}
            >
              <Icon name="chevronLeft" size={16} color="currentColor" />
            </button>
          ) : null}
          <div ref={carouselRef} className={styles.carouselTrack}>
            {pairedOthers.map(({ cam, screen }) => (
              <div key={cam.key} className={styles.participantCol}>
                <Tile tile={cam} width={barTileWidth} height={barTileHeight}>
                  {onSpotlightChange ? (
                    <div className={styles.tileActions}>
                      <TileButton
                        icon="expand"
                        label={`Ampliar câmera de ${cam.label}`}
                        onClick={() => onSpotlightChange(cam.key)}
                      />
                    </div>
                  ) : null}
                </Tile>
                {screen ? renderScreenSlot(screen, barTileWidth) : null}
              </div>
            ))}
            {orphanShares.map((screen) => (
              <div key={screen.key} className={styles.participantCol}>
                {renderScreenSlot(screen, orphanScreenWidth)}
              </div>
            ))}
          </div>
          {needsCarouselArrows ? (
            <button
              type="button"
              className={styles.carouselBtn}
              aria-label="Próximas câmeras"
              onClick={() => scrollCarousel(barTileWidth + TILE_GAP)}
            >
              <Icon name="chevronRight" size={16} color="currentColor" />
            </button>
          ) : null}
        </div>
      ) : null}

      {spotlightTile ? (
        <div
          className={`${styles.spotlight} ${!canTrueCenter ? styles.spotlightOffset : ''}`}
        >
          <Tile tile={spotlightTile} width={spotWidth} height={spotHeight}>
            {onSpotlightChange ? (
              <div className={styles.tileActions}>
                <TileButton
                  big
                  icon="grid"
                  label="Modo Meet"
                  onClick={() => openMeetPinned(spotlightTile.key)}
                />
                <TileButton
                  big
                  icon="shrink"
                  label="Reduzir"
                  onClick={() => onSpotlightChange(null)}
                />
              </div>
            ) : null}
          </Tile>
        </div>
      ) : null}

      {/* Minha câmera e tela fixas no canto superior direito + botão para expandir chamada */}
      <div className={styles.selfTopRight}>
        {topCarouselCount > 0 && hasRightSelfTiles ? (
          <div className={styles.selfDivider} aria-hidden="true" />
        ) : null}
        <div className={styles.selfCol} style={{ width: rightDockWidth }}>
          <button
            type="button"
            className={styles.meetExpandPill}
            aria-label="Expandir chamada no modo Meet"
            onClick={() => {
              setPinnedKey(null);
              setMeetExpanded(true);
            }}
          >
            <Icon name="grid" size={14} color="currentColor" />
            <span>Expandir chamada</span>
          </button>

          {!spotlightTile?.self
            ? mine.map((tile) => (
                <Tile
                  key={tile.key}
                  tile={tile}
                  width={barTileWidth}
                  height={barTileHeight}
                >
                  {onSpotlightChange ? (
                    <div className={styles.tileActions}>
                      <TileButton
                        icon="expand"
                        label="Ampliar minha câmera"
                        onClick={() => onSpotlightChange('self')}
                      />
                    </div>
                  ) : null}
                </Tile>
              ))
            : null}
          {myShare.map((tile) => renderScreenSlot(tile, barTileWidth))}
        </div>
      </div>
    </div>
  );
}
