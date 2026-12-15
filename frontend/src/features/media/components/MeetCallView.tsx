import { MessageSquareText, Smile, X } from 'lucide-react';
import { useState } from 'react';

import { MeetingChatPanel } from '@/features/calendar/components/MeetingChatPanel';
import { MEET_REACTION_EMOJIS } from '@/features/chat/model/gifCatalog';
import { useElementSize } from '@/shared/hooks/useElementSize';
import { useWindowSize } from '@/shared/hooks/useWindowSize';
import { Icon } from '@/shared/ui/Icon';

import { useCallReactionStore } from '../model/callReactionStore';
import type { CallTile } from '../model/callTypes';
import {
  FOCUS_SIDEBAR_WIDTH,
  SCREEN_RATIO,
  TILE_GAP,
  TILE_RATIO,
  meetGridLayout,
} from '../model/tileLayout';
import { Tile, TileButton } from './CallTileCard';
import styles from './CallTiles.module.css';

export type MeetControlsProps = {
  audioOn: boolean;
  mic: boolean;
  cam: boolean;
  screen: boolean;
  audioBlocked: boolean;
  error: string;
  unavailable: boolean;
  onToggleAudio: () => void;
  onToggleMic: () => void;
  onToggleCam: () => void;
  onToggleScreen: () => void;
  onStartAudio: () => void;
  onLeaveCall: () => void;
};

export type ActiveCallMeeting = {
  eventId: string;
  title: string;
  serverId: string;
  token: string;
  myEmail: string;
};

type Props = {
  tiles: CallTile[];
  compact: boolean;
  callTitle?: string | null;
  pinnedKey: string | null;
  onPinChange: (key: string | null) => void;
  onMinimize: () => void;
  meetControls?: MeetControlsProps;
  unreadCount?: number;
  onOpenChat?: () => void;
  onSendReaction?: (emoji: string) => void;
  activeMeeting?: ActiveCallMeeting | null;
  onNotify?: (text: string) => void;
};

function meetTileOrderScore(tile: CallTile): number {
  let score = 0;
  if (tile.kind === 'screen') score += 100;
  if (!tile.self) score += 40;
  if (tile.track !== null) score += 20;
  if (tile.speaking) score += 10;
  return score;
}

/**
 * Visualização expandida da chamada no estilo Google Meet (grade responsiva ou
 * palco fixado com faixa de participantes), mantendo controles de mídia acessíveis
 * no desktop web e no mobile.
 */
export function MeetCallView({
  tiles,
  compact,
  callTitle,
  pinnedKey,
  onPinChange,
  onMinimize,
  meetControls,
  unreadCount = 0,
  onOpenChat,
  onSendReaction,
  activeMeeting,
  onNotify,
}: Props) {
  const windowSize = useWindowSize();
  const [stageNode, setStageNode] = useState<HTMLDivElement | null>(null);
  const [reactionTrayOpen, setReactionTrayOpen] = useState(false);
  const [meetingChatOpen, setMeetingChatOpen] = useState(false);
  const floatingReactions = useCallReactionStore((s) => s.items);
  const stageSize = useElementSize(stageNode, {
    width: compact ? windowSize.width : Math.max(320, windowSize.width - 360),
    height: Math.max(240, windowSize.height - 160),
  });

  const ordered = [...tiles].sort(
    (a, b) => meetTileOrderScore(b) - meetTileOrderScore(a),
  );
  const pinnedTile = pinnedKey
    ? (ordered.find((t) => t.key === pinnedKey) ?? null)
    : null;
  const sideTiles = pinnedTile
    ? ordered.filter((t) => t.key !== pinnedTile.key)
    : [];

  const stagePad = compact ? 10 : 16;
  const innerW = Math.max(120, stageSize.width - stagePad * 2);
  const innerH = Math.max(120, stageSize.height - stagePad * 2);

  const widePresenter = !compact && innerW >= 680;
  const pinnedRatio = pinnedTile?.kind === 'screen' ? SCREEN_RATIO : TILE_RATIO;

  let pinnedW = 0;
  let pinnedH = 0;
  if (pinnedTile) {
    if (widePresenter) {
      const sideReserve =
        sideTiles.length > 0 ? FOCUS_SIDEBAR_WIDTH + TILE_GAP : 0;
      const maxW = Math.max(180, innerW - sideReserve);
      pinnedW = Math.min(maxW, Math.floor(innerH / pinnedRatio));
      pinnedH = Math.round(pinnedW * pinnedRatio);
    } else {
      const stripReserve = sideTiles.length > 0 ? 100 : 0;
      const maxH = Math.max(150, innerH - stripReserve);
      pinnedW = Math.min(innerW, Math.floor(maxH / pinnedRatio));
      pinnedH = Math.round(pinnedW * pinnedRatio);
    }
  }

  const grid = meetGridLayout(innerW, innerH, ordered.length, compact);

  return (
    <section
      className={`${styles.meetOverlay} ${compact ? styles.meetOverlayMobile : ''}`}
      aria-label="Chamada em modo Google Meet"
      role="region"
    >
      <header className={styles.meetHeader}>
        <div className={styles.meetHeaderLeft}>
          <button
            type="button"
            className={styles.meetHeaderBtn}
            aria-label="Voltar ao mapa"
            onClick={onMinimize}
          >
            <Icon name="shrink" size={16} color="currentColor" />
            <span>{compact ? 'Mapa' : 'Voltar ao mapa'}</span>
          </button>

          <div className={styles.meetTitlePill}>
            <span className={styles.meetLiveDot} aria-hidden="true" />
            <span className={styles.meetTitleText}>
              {callTitle || 'Chamada em andamento'}
            </span>
            <span className={styles.meetCountBadge}>{ordered.length}</span>
          </div>
        </div>

        <div className={styles.meetHeaderRight}>
          {pinnedTile ? (
            <button
              type="button"
              className={`${styles.meetHeaderBtn} ${compact ? styles.meetHeaderIconBtn : ''}`}
              aria-label="Ver em grade"
              title="Ver em grade"
              onClick={() => onPinChange(null)}
            >
              <Icon name="grid" size={16} color="currentColor" />
              {!compact ? <span>Ver em grade</span> : null}
            </button>
          ) : null}

          {activeMeeting ? (
            <button
              type="button"
              className={`${styles.meetHeaderBtn} ${meetingChatOpen ? styles.meetHeaderBtnActive : ''} ${compact ? styles.meetHeaderIconBtn : ''}`}
              aria-label="Abrir chat da reunião"
              aria-pressed={meetingChatOpen}
              title="Chat salvo da reunião (com GIFs e reações)"
              onClick={() => setMeetingChatOpen((v) => !v)}
            >
              <MessageSquareText size={16} />
              {!compact ? <span>Chat da reunião</span> : null}
            </button>
          ) : null}

          {onOpenChat ? (
            <button
              type="button"
              className={`${styles.meetHeaderBtn} ${compact ? styles.meetHeaderIconBtn : ''}`}
              aria-label="Abrir chat"
              title="Abrir chat"
              onClick={onOpenChat}
            >
              <Icon name="chat" size={16} color="currentColor" />
              {!compact ? <span>Chat</span> : null}
              {unreadCount > 0 ? (
                <span className={styles.meetChatBadge}>{unreadCount}</span>
              ) : null}
            </button>
          ) : null}
        </div>
      </header>

      {meetControls && (meetControls.error || meetControls.audioBlocked) ? (
        <div className={styles.meetAlerts}>
          {meetControls.error ? (
            <div className={styles.meetAlertError} role="alert">
              {meetControls.error}
            </div>
          ) : null}
          {meetControls.audioBlocked && meetControls.audioOn ? (
            <button
              type="button"
              className={styles.meetAudioUnlockBtn}
              onClick={meetControls.onStartAudio}
            >
              <Icon name="volume" size={15} color="currentColor" />
              <span>Toque para liberar o som da chamada</span>
            </button>
          ) : null}
        </div>
      ) : null}

      <div className={styles.meetBody}>
        <div ref={setStageNode} className={styles.meetStage}>
          {floatingReactions.length > 0 ? (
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
                  <span className={styles.floatingReactionEmoji}>
                    {r.emoji}
                  </span>
                  <span className={styles.floatingReactionAuthor}>
                    {r.author.split(' ')[0]}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
          {pinnedTile ? (
            <div
              className={
                widePresenter
                  ? styles.meetPresenterDesktop
                  : styles.meetPresenterMobile
              }
            >
              <div className={styles.meetPinnedMain}>
                <Tile
                  tile={pinnedTile}
                  width={Math.max(140, pinnedW)}
                  height={Math.max(96, pinnedH)}
                  meetStyle
                >
                  <div className={styles.tileActions}>
                    <TileButton
                      big={!compact}
                      icon="pinOff"
                      label="Desafixar"
                      onClick={() => onPinChange(null)}
                    />
                  </div>
                </Tile>
              </div>

              {sideTiles.length > 0 ? (
                <div
                  className={
                    widePresenter
                      ? styles.meetSideColumn
                      : styles.meetSideStripMobile
                  }
                >
                  {sideTiles.map((tile) => {
                    const thumbW = widePresenter
                      ? FOCUS_SIDEBAR_WIDTH - TILE_GAP
                      : 122;
                    const ratio =
                      tile.kind === 'screen' ? SCREEN_RATIO : TILE_RATIO;
                    return (
                      <Tile
                        key={tile.key}
                        tile={tile}
                        width={thumbW}
                        height={Math.round(thumbW * ratio)}
                        meetStyle
                      >
                        <div className={styles.tileActions}>
                          <TileButton
                            icon="pin"
                            label={`Fixar ${tile.label}`}
                            onClick={() => onPinChange(tile.key)}
                          />
                        </div>
                      </Tile>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : (
            <div
              className={`${styles.meetGrid} ${grid.scrollable ? styles.meetGridScroll : ''}`}
              style={{
                gap: grid.gap,
                gridTemplateColumns: `repeat(${grid.columns}, ${grid.tileWidth}px)`,
              }}
            >
              {ordered.map((tile) => (
                <Tile
                  key={tile.key}
                  tile={tile}
                  width={grid.tileWidth}
                  height={grid.tileHeight}
                  meetStyle
                >
                  {ordered.length > 1 || tile.kind === 'screen' ? (
                    <div className={styles.tileActions}>
                      <TileButton
                        icon="pin"
                        label={`Fixar ${tile.label}`}
                        onClick={() => onPinChange(tile.key)}
                      />
                    </div>
                  ) : null}
                </Tile>
              ))}
            </div>
          )}
        </div>

        {activeMeeting && meetingChatOpen ? (
          <aside
            className={
              compact ? styles.meetChatDrawerMobile : styles.meetChatSidebar
            }
            aria-label="Chat salvo da reunião"
          >
            {compact ? (
              <div className={styles.meetChatMobileBar}>
                <span>Chat · {activeMeeting.title}</span>
                <button
                  type="button"
                  className={styles.meetHeaderIconBtn}
                  aria-label="Fechar chat da reunião"
                  onClick={() => setMeetingChatOpen(false)}
                >
                  <X size={15} />
                </button>
              </div>
            ) : null}
            <MeetingChatPanel
              eventId={activeMeeting.eventId}
              serverId={activeMeeting.serverId}
              token={activeMeeting.token}
              myEmail={activeMeeting.myEmail}
              meetingTitle={activeMeeting.title}
              compact
              onNotify={onNotify}
            />
          </aside>
        ) : null}
      </div>

      {meetControls ? (
        <footer className={styles.meetControlsDock}>
          {onSendReaction && reactionTrayOpen ? (
            <div
              className={styles.meetReactionTray}
              role="toolbar"
              aria-label="Enviar reação na chamada"
            >
              {MEET_REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  className={styles.meetReactionBtn}
                  aria-label={`Reagir com ${emoji}`}
                  onClick={() => onSendReaction(emoji)}
                >
                  {emoji}
                </button>
              ))}
            </div>
          ) : null}
          <div
            className={styles.meetControlsPill}
            role="toolbar"
            aria-label="Controles da chamada"
          >
            <button
              type="button"
              aria-label={meetControls.audioOn ? 'Mutar áudio' : 'Ativar áudio'}
              aria-pressed={!meetControls.audioOn}
              onClick={meetControls.onToggleAudio}
              className={`${styles.meetControlBtn} ${meetControls.audioOn ? styles.meetBtnOn : styles.meetBtnOff}`}
            >
              <Icon
                name={meetControls.audioOn ? 'headphones' : 'headphonesOff'}
                size={18}
                color={
                  meetControls.audioOn
                    ? 'var(--call-on-icon)'
                    : 'var(--call-off-icon)'
                }
              />
            </button>

            <button
              type="button"
              aria-label={
                meetControls.mic ? 'Desligar microfone' : 'Ligar microfone'
              }
              aria-pressed={meetControls.mic}
              disabled={meetControls.unavailable}
              onClick={meetControls.onToggleMic}
              className={`${styles.meetControlBtn} ${meetControls.mic ? styles.meetBtnOn : styles.meetBtnOff}`}
            >
              <Icon
                name={meetControls.mic ? 'mic' : 'micOff'}
                size={18}
                color={
                  meetControls.mic
                    ? 'var(--call-on-icon)'
                    : 'var(--call-off-icon)'
                }
              />
            </button>

            <button
              type="button"
              aria-label={meetControls.cam ? 'Desligar câmera' : 'Ligar câmera'}
              aria-pressed={meetControls.cam}
              disabled={meetControls.unavailable}
              onClick={meetControls.onToggleCam}
              className={`${styles.meetControlBtn} ${meetControls.cam ? styles.meetBtnOn : styles.meetBtnOff}`}
            >
              <Icon
                name={meetControls.cam ? 'video' : 'videoOff'}
                size={18}
                color={
                  meetControls.cam
                    ? 'var(--call-on-icon)'
                    : 'var(--call-off-icon)'
                }
              />
            </button>

            <button
              type="button"
              aria-label={
                meetControls.screen
                  ? 'Parar de compartilhar a tela'
                  : 'Compartilhar a tela'
              }
              aria-pressed={meetControls.screen}
              disabled={meetControls.unavailable}
              onClick={meetControls.onToggleScreen}
              className={`${styles.meetControlBtn} ${meetControls.screen ? styles.meetBtnOn : styles.meetBtnIdle}`}
            >
              <Icon
                name="screen"
                size={18}
                color={
                  meetControls.screen
                    ? 'var(--call-on-icon)'
                    : 'var(--text-icon)'
                }
              />
            </button>

            {onSendReaction ? (
              <button
                type="button"
                aria-label="Enviar reação estilo Google Meet"
                aria-pressed={reactionTrayOpen}
                title="Reações na chamada"
                onClick={() => setReactionTrayOpen((v) => !v)}
                className={`${styles.meetControlBtn} ${reactionTrayOpen ? styles.meetBtnOn : styles.meetBtnIdle}`}
              >
                <Smile
                  size={18}
                  color={
                    reactionTrayOpen
                      ? 'var(--call-on-icon)'
                      : 'var(--text-icon)'
                  }
                />
              </button>
            ) : null}

            <button
              type="button"
              aria-label="Voltar ao mapa"
              onClick={onMinimize}
              className={`${styles.meetControlBtn} ${styles.meetBtnIdle}`}
            >
              <Icon name="shrink" size={18} color="var(--text-primary)" />
            </button>

            <button
              type="button"
              aria-label="Sair da chamada"
              onClick={meetControls.onLeaveCall}
              className={`${styles.meetControlBtn} ${styles.meetBtnLeave}`}
            >
              <Icon name="phoneOff" size={18} color="currentColor" />
            </button>
          </div>
        </footer>
      ) : null}
    </section>
  );
}
