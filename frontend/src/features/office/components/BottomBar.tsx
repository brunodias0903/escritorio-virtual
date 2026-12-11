import { Check, ChevronUp, Volume2, X } from 'lucide-react';
import { useEffect, useState } from 'react';

import { DevicePopover } from '@/features/media/components/DevicePopover';
import type {
  CallState,
  MediaDeviceKindOption,
} from '@/features/media/model/callTypes';
import { useThemeStore } from '@/features/theme/themeStore';
import {
  EMOTES,
  STATUSES,
  STATUS_LABELS,
  isUnavailableStatus,
  type Appearance,
  type Emote,
  type Status,
} from '@/shared/domain';
import { Icon, type IconName } from '@/shared/ui/Icon';
import { Tip } from '@/shared/ui/Tip';

import styles from './BottomBar.module.css';
import { FaceAvatar } from './FaceAvatar';

const STATUS_COLORS: Record<Status, string> = {
  available: 'var(--status-available)',
  meeting: 'var(--status-meeting)',
  busy: 'var(--status-busy)',
  coffee: 'var(--status-break)',
  lunch: 'var(--status-break)',
  away: 'var(--status-away)',
};

const HINTS: Record<CallState['status'], string> = {
  off: 'A chamada inicia automaticamente quando outra pessoa estiver com você na mesa, sala ou por perto.',
  unavailable: 'O servidor está sem LiveKit: não há voz nem vídeo.',
  connecting: 'Conectando à chamada…',
  on: '',
};

const BUSY_HINT =
  'Você está indisponível (Ocupado, Tomando café ou Almoçando). Clique em "Ficar online" para liberar áudio, microfone, câmera e tela.';

type Props = {
  me: { name: string; status: Status; appearance: Appearance } | undefined;
  call: CallState;
  /** Mostra botão para abrir a sidebar em telas estreitas (tablet). */
  showMenuButton?: boolean;
  unread?: number;
  mentions?: number;
  onOpenSidebar?: () => void;
  onStatus: (status: Status) => void;
  onEmote: (emote: Emote) => void;
  onAvatar: () => void;
  onAccount: () => void;
  onThemes?: () => void;
  /** A pessoa adotou uma mesa: habilita o atalho de ir até ela. */
  hasDesk: boolean;
  onGoToMyDesk: () => void;
  onHoverMyDesk?: (hovering: boolean) => void;
  /** Está em uma zona de chamada (mesa, sala ou perto de alguém). */
  inCallZone?: boolean;
  /** Saiu manualmente da chamada atual (ainda na mesma zona). */
  optedOut?: boolean;
  onLeaveCall?: () => void;
  onJoinCall?: () => void;
  selfCamExpanded?: boolean;
  onToggleSelfCamExpand?: () => void;
  /** Abre a visualização expandida da chamada no estilo Google Meet. */
  onExpandMeet?: () => void;
};

/**
 * Floating Command Cluster (iOS 27 Liquid Glass + Gather Town):
 * - Cápsula principal centralizada na base: Avatar + Nome + Status + botões split de mídia (1 clique no `^` abre dispositivos);
 * - Cápsula adjacente: Emotes, Minha mesa e Modo Meet;
 * - Orbe destacado: Sair / Entrar na chamada ou Ficar online.
 */
export function BottomBar({
  me,
  call,
  showMenuButton = false,
  unread = 0,
  mentions = 0,
  onOpenSidebar,
  onStatus,
  onEmote,
  onAvatar,
  onAccount,
  hasDesk,
  onGoToMyDesk,
  onHoverMyDesk,
  inCallZone = false,
  optedOut = false,
  onLeaveCall,
  onJoinCall,
  onExpandMeet,
}: Props) {
  const themeMode = useThemeStore((s) => s.mode);
  const setThemeMode = useThemeStore((s) => s.setMode);

  const [menu, setMenu] = useState<'none' | 'status' | 'emotes'>('none');
  const [deviceMenu, setDeviceMenu] = useState<MediaDeviceKindOption | null>(
    null,
  );
  const [hint, setHint] = useState('');
  const [dismissedCallSession, setDismissedCallSession] = useState(0);

  const selfTile = call.tiles.find((t) => t.self && t.kind === 'camera');
  const selfTrack = selfTile?.track ?? null;

  const live = call.status === 'on';
  const busy = isUnavailableStatus(me?.status);
  const showMutedPopup =
    live &&
    !busy &&
    !call.mic &&
    call.sessionId > 0 &&
    dismissedCallSession !== call.sessionId;

  useEffect(() => {
    if (!showMutedPopup) return;
    const current = call.sessionId;
    const timer = window.setTimeout(
      () => setDismissedCallSession(current),
      6000,
    );
    return () => window.clearTimeout(timer);
  }, [showMutedPopup, call.sessionId]);

  useEffect(() => {
    if (!hint) return;
    const timer = window.setTimeout(() => setHint(''), 3500);
    return () => window.clearTimeout(timer);
  }, [hint]);

  useEffect(() => {
    if (menu === 'none' && !deviceMenu) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenu('none');
        setDeviceMenu(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menu, deviceMenu]);

  const press = (action: () => void) => () => {
    if (busy) setHint(BUSY_HINT);
    else if (live) action();
    else setHint(HINTS[call.status]);
  };

  const pressAudio = () => {
    if (busy) setHint(BUSY_HINT);
    else call.toggleAudio();
  };

  const toggleDeviceMenu = (kind: MediaDeviceKindOption) => {
    setMenu('none');
    setDeviceMenu((prev) => (prev === kind ? null : kind));
  };

  const close = () => {
    setMenu('none');
    setDeviceMenu(null);
  };

  const firstName = me?.name.trim().split(/\s+/)[0] ?? '';
  const sidebarBadge =
    mentions > 0 ? `@${mentions}` : unread > 0 ? String(unread) : undefined;

  const splitMediaControl = ({
    on,
    iconOn,
    iconOff,
    label,
    chevronLabel,
    kind,
    action,
    needsLive = true,
    usePrimaryWhenOn = false,
  }: {
    on: boolean;
    iconOn: IconName;
    iconOff: IconName;
    label: string;
    chevronLabel: string;
    kind: MediaDeviceKindOption;
    action: () => void;
    needsLive?: boolean;
    usePrimaryWhenOn?: boolean;
  }) => {
    const blocked = busy || (needsLive && !live);
    const isOpen = deviceMenu === kind;
    const toneClass = blocked
      ? styles.splitGroupIdle
      : !on && needsLive
        ? kind === 'audioinput'
          ? styles.splitGroupOff
          : styles.splitGroupIdle
        : !on && !needsLive
          ? styles.splitGroupOff
          : usePrimaryWhenOn
            ? styles.splitGroupOn
            : styles.splitGroupNeutralOn;

    return (
      <div
        className={`${styles.splitGroup} ${toneClass} ${busy ? styles.splitGroupBusy : ''}`}
      >
        <Tip
          label={busy ? 'Indisponível no modo Ocupado' : label}
          disabled={Boolean(deviceMenu)}
          placement="top"
        >
          <button
            type="button"
            aria-label={label}
            aria-pressed={on}
            aria-disabled={blocked}
            onClick={needsLive ? press(action) : pressAudio}
            className={styles.splitMain}
          >
            <Icon name={on ? iconOn : iconOff} size={17} color="currentColor" />
          </button>
        </Tip>
        <Tip label={chevronLabel} disabled={isOpen} placement="top">
          <button
            type="button"
            aria-label={chevronLabel}
            aria-expanded={isOpen}
            onClick={() => toggleDeviceMenu(kind)}
            className={`${styles.splitChevron} ${isOpen ? styles.splitChevronOpen : ''}`}
          >
            <ChevronUp size={12} strokeWidth={1.5} aria-hidden={true} />
          </button>
        </Tip>
      </div>
    );
  };

  return (
    <>
      {menu !== 'none' || deviceMenu !== null ? (
        <button
          type="button"
          aria-label="Fechar o menu"
          onClick={close}
          className={styles.backdrop}
        />
      ) : null}

      {/* Avisos flutuantes centralizados acima do dock */}
      <div className={styles.notices}>
        {hint ? (
          <div className={styles.hint} role="status">
            <span className={styles.hintText}>{hint}</span>
          </div>
        ) : null}
        {call.error ? (
          <div className={`${styles.hint} ${styles.hintError}`} role="alert">
            <span className={styles.hintText}>{call.error}</span>
          </div>
        ) : null}
        {call.audioBlocked && live && !busy && call.audioOn ? (
          <button
            type="button"
            className={styles.hintButton}
            onClick={call.startAudio}
          >
            <span
              className={styles.hintText}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Volume2 size={14} aria-hidden={true} />
              <span>O navegador bloqueou o som. Clique aqui para ativar.</span>
            </span>
          </button>
        ) : null}
        {showMutedPopup ? (
          <div className={styles.mutedPopup} role="status" aria-live="polite">
            <span className={styles.mutedText}>Microfone mutado ao entrar</span>
            <button
              type="button"
              className={styles.unmuteButton}
              onClick={() => {
                setDismissedCallSession(call.sessionId);
                call.toggleMic();
              }}
            >
              Ativar
            </button>
            <button
              type="button"
              aria-label="Fechar aviso"
              className={styles.dismissButton}
              onClick={() => setDismissedCallSession(call.sessionId)}
            >
              <X size={13} aria-hidden={true} />
            </button>
          </div>
        ) : null}
      </div>

      {/* Floating Command Cluster centralizado na base */}
      <div
        className={styles.dock}
        onContextMenu={(event) => event.preventDefault()}
      >
        {/* Cápsula Principal: Menu (tablet) + Avatar/Nome/Status + Controles Split de Mídia */}
        <div className={styles.capsuleSlot}>
          {menu === 'status' && me ? (
            <div
              className={styles.popup}
              role="menu"
              aria-label="Status e perfil"
            >
              <span className={styles.popupSectionLabel}>Seu status</span>
              {STATUSES.map((value) => {
                const active = value === me.status;
                return (
                  <button
                    key={value}
                    type="button"
                    role="menuitem"
                    className={`${styles.menuItem} ${active ? styles.menuItemActive : ''}`}
                    onClick={() => {
                      onStatus(value);
                      setMenu('none');
                    }}
                  >
                    <span className={styles.menuItemLeft}>
                      <span
                        className={styles.dot}
                        style={{ backgroundColor: STATUS_COLORS[value] }}
                      />
                      <span>{STATUS_LABELS[value]}</span>
                    </span>
                    {active ? (
                      <Check size={14} strokeWidth={2} aria-hidden={true} />
                    ) : null}
                  </button>
                );
              })}

              <div className={styles.menuDivider} />

              <div className={styles.modeToggleRow}>
                <span className={styles.modeToggleLabel}>Modo</span>
                <div
                  className={styles.modeSegmented}
                  role="group"
                  aria-label="Modo de aparência"
                >
                  <button
                    type="button"
                    aria-pressed={themeMode === 'light'}
                    className={`${styles.modeSegmentBtn} ${themeMode === 'light' ? styles.modeSegmentBtnActive : ''}`}
                    onClick={() => setThemeMode('light')}
                  >
                    Claro
                  </button>
                  <button
                    type="button"
                    aria-pressed={themeMode === 'dark'}
                    className={`${styles.modeSegmentBtn} ${themeMode === 'dark' ? styles.modeSegmentBtnActive : ''}`}
                    onClick={() => setThemeMode('dark')}
                  >
                    Escuro
                  </button>
                </div>
              </div>

              <div className={styles.menuDivider} />

              <button
                type="button"
                role="menuitem"
                className={styles.menuItem}
                onClick={() => {
                  onAvatar();
                  setMenu('none');
                }}
              >
                <span>Editar avatar e foto</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className={styles.menuItem}
                onClick={() => {
                  onAccount();
                  setMenu('none');
                }}
              >
                <span>Minha conta</span>
              </button>
            </div>
          ) : null}

          {deviceMenu ? (
            <div className={styles.deviceAnchor}>
              <DevicePopover
                kind={deviceMenu}
                cameraActive={Boolean(selfTrack && inCallZone && !optedOut)}
                onSelect={(deviceId) => {
                  call.switchDevice(deviceMenu, deviceId);
                  setDeviceMenu(null);
                }}
                onMouseEnter={() => {}}
                onMouseLeave={() => {}}
              />
            </div>
          ) : null}

          <div className={`${styles.capsule} ${styles.mainCapsule}`}>
            {showMenuButton && onOpenSidebar ? (
              <Tip label="Abrir menu lateral" placement="top">
                <button
                  type="button"
                  aria-label="Abrir menu lateral"
                  onClick={onOpenSidebar}
                  className={styles.circle}
                >
                  <Icon name="chat" size={16} color="currentColor" />
                  {sidebarBadge ? (
                    <span className={styles.menuBadge}>{sidebarBadge}</span>
                  ) : null}
                </button>
              </Tip>
            ) : null}

            {me ? (
              <div className={styles.userCluster}>
                <FaceAvatar appearance={me.appearance} size={32} />
                <span className={styles.userName}>{firstName}</span>
                <button
                  type="button"
                  aria-label="Alterar status e perfil"
                  aria-expanded={menu === 'status'}
                  onClick={() => {
                    setDeviceMenu(null);
                    setMenu(menu === 'status' ? 'none' : 'status');
                  }}
                  className={`${styles.statusPillBtn} ${menu === 'status' ? styles.statusPillBtnActive : ''}`}
                >
                  <span
                    className={styles.dot}
                    style={{ backgroundColor: STATUS_COLORS[me.status] }}
                  />
                  <span>{STATUS_LABELS[me.status]} ▾</span>
                </button>
              </div>
            ) : null}

            <div className={styles.divider} aria-hidden="true" />

            <div className={styles.mediaGroup}>
              {splitMediaControl({
                on: call.mic,
                iconOn: 'mic',
                iconOff: 'micOff',
                label: call.mic ? 'Desligar microfone' : 'Ligar microfone',
                chevronLabel: 'Selecionar microfone',
                kind: 'audioinput',
                action: call.toggleMic,
                usePrimaryWhenOn: true,
              })}

              {splitMediaControl({
                on: call.cam,
                iconOn: 'video',
                iconOff: 'videoOff',
                label: call.cam ? 'Desligar câmera' : 'Ligar câmera',
                chevronLabel: 'Selecionar câmera',
                kind: 'videoinput',
                action: call.toggleCam,
                usePrimaryWhenOn: true,
              })}

              {splitMediaControl({
                on: call.audioOn && !busy,
                iconOn: 'headphones',
                iconOff: 'headphonesOff',
                label: call.audioOn ? 'Mutar áudio' : 'Ativar áudio',
                chevronLabel: 'Selecionar saída de áudio',
                kind: 'audiooutput',
                action: call.toggleAudio,
                needsLive: false,
              })}

              <Tip
                label={
                  busy
                    ? 'Indisponível no modo Ocupado'
                    : call.screen
                      ? 'Parar de compartilhar a tela'
                      : 'Compartilhar a tela'
                }
                placement="top"
              >
                <button
                  type="button"
                  aria-label={
                    call.screen
                      ? 'Parar de compartilhar a tela'
                      : 'Compartilhar a tela'
                  }
                  aria-pressed={call.screen}
                  aria-disabled={busy || !live}
                  onClick={press(call.toggleScreen)}
                  className={`${styles.circle} ${call.screen ? styles.circleOn : ''} ${busy ? styles.splitGroupBusy : ''}`}
                >
                  <Icon name="screen" size={17} color="currentColor" />
                </button>
              </Tip>
            </div>
          </div>
        </div>

        {/* Cápsula Adjacente: Emotes, Minha mesa e Modo Meet */}
        <div className={styles.capsuleSlot}>
          {menu === 'emotes' ? (
            <div
              className={`${styles.popup} ${styles.emoteTray}`}
              role="menu"
              aria-label="Emotes"
            >
              {EMOTES.map((emote) => (
                <button
                  key={emote}
                  type="button"
                  role="menuitem"
                  aria-label={`Emote ${emote}`}
                  className={styles.emoteButton}
                  onClick={() => {
                    onEmote(emote);
                    setMenu('none');
                  }}
                >
                  {emote}
                </button>
              ))}
            </div>
          ) : null}

          <div className={`${styles.capsule} ${styles.quickCapsule}`}>
            <Tip
              label="Reações (Emotes)"
              placement="top"
              disabled={menu === 'emotes'}
            >
              <button
                type="button"
                aria-label="Emotes"
                aria-pressed={menu === 'emotes'}
                onClick={() => {
                  setDeviceMenu(null);
                  setMenu(menu === 'emotes' ? 'none' : 'emotes');
                }}
                className={`${styles.circle} ${menu === 'emotes' ? styles.circleActive : styles.circleGhost}`}
              >
                <Icon name="smile" size={17} color="currentColor" />
              </button>
            </Tip>

            <Tip
              label={
                hasDesk
                  ? 'Ir andando até minha mesa'
                  : 'Adote uma mesa para usar este atalho'
              }
              placement="top"
            >
              <button
                type="button"
                aria-label="Ir até minha mesa"
                disabled={!hasDesk}
                onClick={onGoToMyDesk}
                onMouseEnter={() => hasDesk && onHoverMyDesk?.(true)}
                onMouseLeave={() => onHoverMyDesk?.(false)}
                className={styles.deskPillBtn}
              >
                <span className={styles.deskLabel}>Minha mesa</span>
              </button>
            </Tip>

            {live && !busy && inCallZone && !optedOut && onExpandMeet ? (
              <Tip label="Expandir chamada (Modo Meet)" placement="top">
                <button
                  type="button"
                  aria-label="Expandir chamada (Modo Meet)"
                  onClick={onExpandMeet}
                  className={`${styles.circle} ${styles.circleGhost}`}
                >
                  <Icon name="grid" size={17} color="currentColor" />
                </button>
              </Tip>
            ) : null}
          </div>
        </div>

        {/* Orbe Adjacente: Ficar online / Entrar / Sair da chamada */}
        {busy ? (
          <button
            type="button"
            aria-label="Ficar online"
            onClick={() => onStatus('available')}
            className={styles.joinOrb}
          >
            <span
              className={styles.dot}
              style={{ backgroundColor: 'var(--status-available)' }}
            />
            <span>Ficar online</span>
          </button>
        ) : inCallZone && !optedOut && call.status !== 'unavailable' ? (
          <Tip label="Sair da chamada" placement="top">
            <button
              type="button"
              aria-label="Sair da chamada"
              onClick={onLeaveCall}
              className={styles.leaveOrb}
            >
              <Icon name="phoneOff" size={19} color="currentColor" />
            </button>
          </Tip>
        ) : inCallZone && optedOut ? (
          <Tip label="Entrar na chamada" placement="top">
            <button
              type="button"
              aria-label="Entrar na chamada"
              onClick={onJoinCall}
              className={styles.joinOrb}
            >
              <Icon name="phone" size={17} color="currentColor" />
              <span>Entrar</span>
            </button>
          </Tip>
        ) : null}
      </div>
    </>
  );
}
