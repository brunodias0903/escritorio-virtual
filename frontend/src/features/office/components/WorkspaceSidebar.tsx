import { SIZES } from '@design-system';
import { Moon, Sun } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent,
} from 'react';

import { SlackChatView } from '@/features/chat/components/SlackChatView';
import { useThemeStore } from '@/features/theme/themeStore';
import type { OfficeSend } from '@/pages/office/routeMessage';
import {
  canCreateServer,
  canManageServer,
  canViewGlobalFeedback,
  defaultAppearance,
  effectiveTiersOf,
  type AccountTier,
  type Appearance,
  type DeskInfo,
  type Session,
  type Status,
  type WorkspaceServer,
} from '@/shared/domain';
import { useI18n } from '@/shared/i18n';
import { Icon, type IconName } from '@/shared/ui/Icon';
import { Tip } from '@/shared/ui/Tip';

import type { PersonRow } from '../model/people';
import { FaceAvatar } from './FaceAvatar';
import { PeoplePanel } from './PeoplePanel';
import styles from './WorkspaceSidebar.module.css';

export type SidebarTab = 'channels' | 'people';

const MIN_WIDTH = SIZES.sidebarMin;
const MAX_WIDTH = SIZES.sidebarMax;
const DEFAULT_WIDTH = SIZES.sidebarDefault;

const STATUS_COLORS: Record<Status, string> = {
  available: 'var(--status-available)',
  meeting: 'var(--status-meeting)',
  busy: 'var(--status-busy)',
  coffee: 'var(--status-break)',
  lunch: 'var(--status-break)',
  away: 'var(--status-away)',
};

const serverInitials = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]!.charAt(0)}${parts[1]!.charAt(0)}`.toUpperCase();
  }
  return (name.trim().slice(0, 2) || 'EV').toUpperCase();
};

type Props = {
  /** Nome do servidor/workspace ativo (padrão: Escritório Virtual). */
  serverName: string;
  /** Ícone/foto customizada do servidor (opcional). */
  serverIcon?: string | null;
  servers?: WorkspaceServer[];
  activeServerId?: string;
  unreadByServer?: Record<string, { unread: number; mentions: number }>;
  onSelectServer?: (id: string) => void;
  onReorderServers?: (orderedIds: string[]) => void;
  session: Session;
  /** Cargos efetivos do usuário no servidor ativo. */
  userTiers?: readonly AccountTier[];
  status: Status;
  appearance: Appearance | undefined;
  /** Tela larga: rail e painel flutuam descolados sobre o mapa. */
  wide: boolean;
  open: boolean;
  tab: SidebarTab;
  channelUnread: number;
  channelMentions: number;
  dmUnread: number;
  dmMentions: number;
  online: number;
  peopleMe: PersonRow | null;
  peopleOthers: PersonRow[];
  peopleQuery: string;
  onPeopleQuery: (query: string) => void;
  onSelectTab: (tab: SidebarTab) => void;
  onToggleOpen: () => void;
  onClose: () => void;
  onGoToDesk: (desk: DeskInfo) => void;
  onHoverDesk?: (desk: DeskInfo | null) => void;
  onOpenDm: (email: string) => void;
  onNudge?: (email: string) => void;
  nudgeCooldowns?: Record<string, number>;
  accountOpen?: boolean;
  onOpenAccount: () => void;
  onOpenServerSettings?: () => void;
  onOpenCreateServer?: () => void;
  onOpenGlobalFeedback?: () => void;
  calendarOpen?: boolean;
  hasActiveMeeting?: boolean;
  hasUnseenCalendarUpdate?: boolean;
  onOpenCalendar?: () => void;
  onNotify: (text: string) => void;
  send: OfficeSend;
};

function RailButton({
  icon,
  label,
  active,
  compact = false,
  badge,
  badgeAlert = false,
  meetingDot = false,
  onClick,
}: {
  icon: IconName;
  label: string;
  active: boolean;
  compact?: boolean;
  badge?: string;
  badgeAlert?: boolean;
  meetingDot?: boolean;
  onClick: () => void;
}) {
  return (
    <Tip label={label} placement="right">
      <button
        type="button"
        aria-label={label}
        aria-pressed={active}
        onClick={onClick}
        className={`${styles.railBtn} ${compact ? styles.railBtnCompact : ''} ${active ? styles.railBtnActive : ''}`}
      >
        <span className={styles.railIconWrap}>
          <Icon
            name={icon}
            size={compact ? 16 : 19}
            color={active ? 'var(--text-primary)' : 'currentColor'}
          />
        </span>
        {meetingDot ? (
          <span className={styles.badgeMeetingDot} aria-hidden="true" />
        ) : badge ? (
          <span
            className={`${styles.badge} ${badgeAlert ? styles.badgeAlert : ''}`}
          >
            {badge}
          </span>
        ) : null}
      </button>
    </Tip>
  );
}

/**
 * Shell lateral flutuante estilo Apple iOS 27 Liquid Glass + Gather Town:
 * - Trilho esquerdo em cápsula flutuante (56px) com servidores, indicador verde no servidor ativo,
 *   Chat, Pessoas, Calendário, alternador Claro/Escuro e Perfil;
 * - Clicar novamente no servidor selecionado ou na aba ativa expande/recolhe o painel;
 * - Painel flutuante concêntrico (340px, raio 26px) deixando >70% do mapa livre.
 */
export function WorkspaceSidebar({
  serverName,
  serverIcon,
  servers = [],
  activeServerId = 'default',
  unreadByServer = {},
  onSelectServer,
  onReorderServers,
  session,
  userTiers: userTiersProp,
  status,
  appearance,
  wide,
  open,
  tab,
  channelUnread,
  channelMentions,
  dmUnread,
  dmMentions,
  online,
  peopleMe,
  peopleOthers,
  peopleQuery,
  onPeopleQuery,
  onSelectTab,
  onToggleOpen,
  onClose,
  onGoToDesk,
  onHoverDesk,
  onOpenDm,
  onNudge,
  nudgeCooldowns,
  accountOpen = false,
  onOpenAccount,
  onOpenServerSettings,
  onOpenCreateServer,
  onOpenGlobalFeedback,
  calendarOpen = false,
  hasActiveMeeting = false,
  hasUnseenCalendarUpdate = false,
  onOpenCalendar,
  onNotify,
  send,
}: Props) {
  const { t } = useI18n();
  const themeMode = useThemeStore((s) => s.mode);
  const toggleThemeMode = useThemeStore((s) => s.toggleMode);
  const userTiers =
    userTiersProp ??
    effectiveTiersOf(
      session.user.tier ?? (session.user.admin ? 'admin' : 'member'),
      session.user.secondaryTiers,
    );
  const canConfigureServer =
    Boolean(onOpenServerSettings) && canManageServer(userTiers);
  const [width, setWidth] = useState<number>(DEFAULT_WIDTH);
  const [resizing, setResizing] = useState(false);
  const [dragServerId, setDragServerId] = useState<string | null>(null);
  const [dropServerId, setDropServerId] = useState<string | null>(null);
  const dragging = useRef(false);

  const isChatTab = tab === 'channels';
  const targetWidth = `${width}px`;

  useEffect(() => {
    const onMove = (event: globalThis.PointerEvent) => {
      if (!dragging.current) return;
      const offset = SIZES.edgeFloat * 2 + SIZES.railWidth;
      const next = Math.min(
        MAX_WIDTH,
        Math.max(MIN_WIDTH, event.clientX - offset),
      );
      setWidth(next);
    };
    const onUp = () => {
      if (!dragging.current) return;
      dragging.current = false;
      setResizing(false);
      document.body.style.cursor = '';
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  const startResize = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragging.current = true;
    setResizing(true);
    document.body.style.cursor = 'col-resize';
  };

  const totalMentions = channelMentions + dmMentions;
  const totalUnread = channelUnread + dmUnread;
  const serverBadge =
    totalMentions > 0
      ? `@${totalMentions}`
      : totalUnread > 0
        ? String(totalUnread)
        : undefined;

  const myAppearance = appearance ?? defaultAppearance(session.user.email);
  const headerLabel = tab === 'people' ? 'Pessoas' : serverName;
  const railServers: Array<{
    id: string;
    name: string;
    icon: string | null;
  }> =
    servers.length > 0
      ? servers.map((srv) => ({
          id: srv.id,
          name: srv.name,
          icon: srv.icon ?? null,
        }))
      : [
          {
            id: 'default',
            name:
              activeServerId === 'default' ? serverName : 'Escritório Virtual',
            icon: serverIcon ?? null,
          },
        ];
  const canReorderServers = railServers.length > 1 && Boolean(onReorderServers);

  const handleServerDragStart = (
    event: DragEvent<HTMLButtonElement>,
    id: string,
  ) => {
    if (!canReorderServers) return;
    setDragServerId(id);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', id);
  };

  const handleServerDragOver = (
    event: DragEvent<HTMLButtonElement>,
    id: string,
  ) => {
    if (!canReorderServers || !dragServerId || dragServerId === id) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (dropServerId !== id) setDropServerId(id);
  };

  const handleServerDrop = (
    event: DragEvent<HTMLButtonElement>,
    targetId: string,
  ) => {
    event.preventDefault();
    const sourceId = dragServerId || event.dataTransfer.getData('text/plain');
    setDragServerId(null);
    setDropServerId(null);
    if (!canReorderServers || !sourceId || sourceId === targetId) return;
    const ids = railServers.map((s) => s.id);
    const fromIdx = ids.indexOf(sourceId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = ids.splice(fromIdx, 1);
    if (!moved) return;
    ids.splice(toIdx, 0, moved);
    onReorderServers?.(ids);
  };

  const rail = (
    <nav className={styles.rail} aria-label="Servidores e navegação">
      <div className={styles.railGroup}>
        {railServers.map((srv) => {
          const isSelected = srv.id === activeServerId;
          const srvIcon = isSelected ? (serverIcon ?? srv.icon) : srv.icon;
          const isDragging = dragServerId === srv.id;
          const isDropTarget = dropServerId === srv.id;
          const otherCounts = !isSelected ? unreadByServer[srv.id] : undefined;
          const otherMentions = otherCounts?.mentions ?? 0;
          const otherUnread = otherCounts?.unread ?? 0;
          const otherBadge =
            otherMentions > 0
              ? `@${otherMentions}`
              : otherUnread > 0
                ? String(otherUnread)
                : undefined;
          const tipLabel = isSelected
            ? `${srv.name} (ativo — clique para ${open ? 'recolher' : 'expandir'})`
            : otherBadge
              ? `${srv.name} (${otherMentions > 0 ? `${otherMentions} menções` : `${otherUnread} não lidas`})`
              : srv.name;
          return (
            <Tip key={srv.id} label={tipLabel} placement="right">
              <button
                type="button"
                aria-label={`Servidor ${srv.name}`}
                aria-current={isSelected ? 'page' : undefined}
                aria-pressed={isSelected}
                draggable={canReorderServers}
                onDragStart={(e) => handleServerDragStart(e, srv.id)}
                onDragOver={(e) => handleServerDragOver(e, srv.id)}
                onDragLeave={() => {
                  if (dropServerId === srv.id) setDropServerId(null);
                }}
                onDrop={(e) => handleServerDrop(e, srv.id)}
                onDragEnd={() => {
                  setDragServerId(null);
                  setDropServerId(null);
                }}
                className={`${styles.serverBadge} ${isSelected ? styles.serverBadgeOpen : ''} ${isDragging ? styles.serverBadgeDragging : ''} ${isDropTarget ? styles.serverBadgeDropTarget : ''}`}
                onClick={() => {
                  if (isSelected) {
                    onToggleOpen();
                    return;
                  }
                  onSelectServer?.(srv.id);
                  if (!open || tab !== 'channels') {
                    onSelectTab('channels');
                  }
                }}
              >
                {srvIcon ? (
                  <img
                    src={srvIcon}
                    alt={srv.name}
                    className={styles.serverIconImg}
                  />
                ) : (
                  <span className={styles.serverLetter}>
                    {serverInitials(srv.name)}
                  </span>
                )}
                {isSelected && serverBadge ? (
                  <span
                    className={`${styles.badge} ${totalMentions > 0 ? styles.badgeAlert : ''}`}
                  >
                    {serverBadge}
                  </span>
                ) : !isSelected && otherBadge ? (
                  <span
                    className={`${styles.badge} ${styles.badgeAlert}`}
                    aria-label={`${otherUnread} mensagens não lidas em ${srv.name}`}
                  >
                    {otherBadge}
                  </span>
                ) : null}
              </button>
            </Tip>
          );
        })}

        <Tip
          label={
            canCreateServer(userTiers)
              ? 'Criar servidor ou entrar com convite'
              : 'Entrar em servidor com convite'
          }
          placement="right"
        >
          <button
            type="button"
            aria-label="Criar novo servidor"
            className={styles.addServerBtn}
            onClick={() => {
              if (onOpenCreateServer) {
                onOpenCreateServer();
              } else {
                onNotify('Criação de servidor indisponível neste contexto.');
              }
            }}
          >
            <Icon name="plus" size={16} color="currentColor" />
          </button>
        </Tip>

        <div className={styles.railDivider} />

        <RailButton
          icon="chat"
          label="Chat e canais"
          active={open && tab === 'channels'}
          badge={!open ? serverBadge : undefined}
          badgeAlert={totalMentions > 0}
          onClick={() => onSelectTab('channels')}
        />
        <RailButton
          icon="people"
          label={`Pessoas (${online} online)`}
          active={open && tab === 'people'}
          badge={online > 0 ? String(online) : undefined}
          badgeAlert={open && tab === 'people'}
          onClick={() => onSelectTab('people')}
        />
        {onOpenCalendar ? (
          <RailButton
            icon="calendar"
            label={
              hasActiveMeeting
                ? 'Calendário (reunião em andamento)'
                : hasUnseenCalendarUpdate
                  ? 'Calendário (alterações em tempo real)'
                  : 'Calendário de reuniões'
            }
            active={calendarOpen}
            meetingDot={hasActiveMeeting || hasUnseenCalendarUpdate}
            onClick={onOpenCalendar}
          />
        ) : null}
        {canViewGlobalFeedback(userTiers) && onOpenGlobalFeedback ? (
          <RailButton
            icon="lightbulb"
            label="Central global de melhorias"
            active={false}
            onClick={onOpenGlobalFeedback}
          />
        ) : null}
      </div>

      <div className={styles.railGroup}>
        <Tip
          label={
            themeMode === 'dark'
              ? 'Alternar para modo claro'
              : 'Alternar para modo escuro'
          }
          placement="right"
        >
          <button
            type="button"
            aria-label={
              themeMode === 'dark'
                ? 'Alternar para modo claro'
                : 'Alternar para modo escuro'
            }
            onClick={toggleThemeMode}
            className={`${styles.railBtn} ${styles.railBtnCompact}`}
          >
            {themeMode === 'dark' ? (
              <Sun size={16} strokeWidth={1.5} aria-hidden={true} />
            ) : (
              <Moon size={16} strokeWidth={1.5} aria-hidden={true} />
            )}
          </button>
        </Tip>

        <Tip label="Perfil e conta" placement="right">
          <button
            type="button"
            aria-label="Perfil e conta"
            aria-pressed={accountOpen}
            onClick={onOpenAccount}
            className={`${styles.avatarRailBtn} ${accountOpen ? styles.avatarRailBtnActive : ''}`}
          >
            <FaceAvatar appearance={myAppearance} size={32} />
            <span
              className={styles.avatarStatusDot}
              style={{ backgroundColor: STATUS_COLORS[status] }}
            />
          </button>
        </Tip>
      </div>
    </nav>
  );

  const drawerStyle = wide ? { width: open ? targetWidth : 0 } : undefined;

  const drawer = (
    <aside
      className={`${styles.drawer} ${open ? styles.drawerOpen : styles.drawerClosed} ${resizing ? styles.drawerResizing : ''} ${wide ? '' : styles.drawerMobile}`}
      style={drawerStyle}
      aria-label={`Painel ${headerLabel}`}
      aria-hidden={!open}
      inert={!open || undefined}
    >
      <div
        className={`${styles.drawerInner} ${open ? styles.drawerInnerOpen : styles.drawerInnerClosed}`}
        style={wide ? { width: targetWidth } : undefined}
      >
        <header className={styles.header}>
          <div className={styles.headerTitle}>
            <span className={styles.workspaceName}>{headerLabel}</span>
            {tab === 'people' ? (
              <span className={styles.onlinePill}>{online} online</span>
            ) : null}
          </div>
          <div className={styles.headerActions}>
            {canConfigureServer && tab === 'channels' ? (
              <Tip label={t('sidebar.serverSettings')} placement="bottom-end">
                <button
                  type="button"
                  className={styles.headerBtn}
                  aria-label={t('sidebar.serverSettings')}
                  onClick={onOpenServerSettings}
                >
                  <Icon name="settings" size={16} color="currentColor" />
                </button>
              </Tip>
            ) : null}
            <Tip label="Recolher painel" placement="bottom-end">
              <button
                type="button"
                className={styles.headerBtn}
                aria-label="Fechar painel"
                onClick={onClose}
              >
                <Icon name="chevronLeft" size={16} color="currentColor" />
              </button>
            </Tip>
          </div>
        </header>

        <div key={tab} className={styles.body}>
          {isChatTab ? (
            <SlackChatView
              send={send}
              section="all"
              expanded={false}
              userTier={userTiers[0] ?? 'tester'}
              userTiers={userTiers}
              token={session.token}
              onNotify={onNotify}
            />
          ) : (
            <PeoplePanel
              me={peopleMe}
              others={peopleOthers}
              online={online}
              query={peopleQuery}
              onQuery={onPeopleQuery}
              onGoToDesk={onGoToDesk}
              onHoverDesk={onHoverDesk}
              onMessage={onOpenDm}
              onNudge={onNudge}
              nudgeCooldowns={nudgeCooldowns}
              onClose={onClose}
              embedded
            />
          )}
        </div>
      </div>

      {wide && open ? (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionar barra lateral"
          onPointerDown={startResize}
          className={styles.resizeHandle}
        />
      ) : null}
    </aside>
  );

  if (!wide) {
    return (
      <div
        className={`${styles.mobileBackdrop} ${open ? styles.mobileBackdropOpen : styles.mobileBackdropClosed}`}
        aria-hidden={!open}
        inert={!open || undefined}
      >
        <div
          className={`${styles.mobileOverlay} ${open ? styles.mobileOverlayOpen : styles.mobileOverlayClosed}`}
        >
          {rail}
          {drawer}
        </div>
        <button
          type="button"
          className={styles.mobileScrim}
          aria-label="Fechar menu lateral"
          onClick={onClose}
        />
      </div>
    );
  }

  return (
    <div className={styles.desktopShell}>
      {rail}
      {drawer}
    </div>
  );
}
