import { MOBILE_NAV_TABS, type MobileNavTab } from '@design-system';
import {
  Bell,
  CalendarDays,
  Check,
  ChevronDown,
  LogOut,
  Mic,
  MicOff,
  Moon,
  Plus,
  Settings,
  Sun,
} from 'lucide-react';
import { useState } from 'react';

import { SlackChatView } from '@/features/chat/components/SlackChatView';
import { useThemeStore } from '@/features/theme/themeStore';
import type { OfficeSend } from '@/pages/office/routeMessage';
import {
  canManageServer,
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
import {
  canRequestNotificationPermission,
  requestNotificationPermission,
} from '@/shared/lib/pwaNotifications';

import type { PersonRow } from '../../model/people';
import { FaceAvatar } from '../FaceAvatar';
import { PeoplePanel } from '../PeoplePanel';
import styles from './MobileBottomNav.module.css';

const STATUS_COLORS: Record<Status, string> = {
  available: 'var(--status-available)',
  meeting: 'var(--status-meeting)',
  busy: 'var(--status-busy)',
  coffee: '#e07a4b',
  lunch: '#f39c12',
  away: 'var(--status-away)',
};

const STATUS_LABELS: Record<Status, string> = {
  available: 'Online',
  meeting: 'Em reunião',
  busy: 'Ocupado',
  coffee: 'Café',
  lunch: 'Almoço',
  away: 'Ausente',
};

type Props = {
  activeTab: MobileNavTab;
  onSelectTab: (tab: MobileNavTab) => void;
  serverName: string;
  servers?: WorkspaceServer[];
  activeServerId?: string;
  unreadByServer?: Record<string, { unread: number; mentions: number }>;
  onSelectServer?: (serverId: string) => void;
  onCreateOrJoinServer?: () => void;
  session: Session;
  /** Cargos efetivos do usuário no servidor ativo. */
  userTiers?: readonly AccountTier[];
  status: Status;
  appearance: Appearance | undefined;
  unread: number;
  mentions: number;
  online: number;
  peopleMe: PersonRow | null;
  peopleOthers: PersonRow[];
  peopleQuery: string;
  onPeopleQuery: (query: string) => void;
  onGoToDesk: (desk: DeskInfo) => void;
  onOpenDm: (email: string) => void;
  onNudge?: (email: string) => void;
  nudgeCooldowns?: Record<string, number>;
  onOpenAccount: () => void;
  onOpenTheme?: () => void;
  onOpenCalendar?: () => void;
  onOpenServerSettings?: () => void;
  onExit: () => void;
  send: OfficeSend;
  /** Quando em chamada ativa e fora da aba Mapa, mostra mini-barra estilo Discord/Slack. */
  inActiveCall: boolean;
  callLabel: string | null;
  micOn: boolean;
  onToggleMic: () => void;
};

/**
 * Shell nativo mobile/PWA:
 * - Header flutuante no mapa com seletor de servidor, status, notificações e tema;
 * - Bottom sheet para alternância rápida entre servidores ou entrada por convite;
 * - Dock flutuante inferior com pílula ativa adaptada a temas claros e escuros;
 * - Telas em tela cheia de Chat e Pessoas com mini-barra de chamada ativa.
 */
export function MobileBottomNav({
  activeTab,
  onSelectTab,
  serverName,
  servers = [],
  activeServerId = 'default',
  unreadByServer = {},
  onSelectServer,
  onCreateOrJoinServer,
  session,
  userTiers: userTiersProp,
  status,
  appearance,
  unread,
  mentions,
  online,
  peopleMe,
  peopleOthers,
  peopleQuery,
  onPeopleQuery,
  onGoToDesk,
  onOpenDm,
  onNudge,
  nudgeCooldowns,
  onOpenAccount,
  onOpenCalendar,
  onOpenServerSettings,
  onExit,
  send,
  inActiveCall,
  callLabel,
  micOn,
  onToggleMic,
}: Props) {
  const { t } = useI18n();
  const themeMode = useThemeStore((s) => s.mode);
  const toggleThemeMode = useThemeStore((s) => s.toggleMode);
  const [serverSheetOpen, setServerSheetOpen] = useState(false);
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [notifyAskable, setNotifyAskable] = useState(() =>
    canRequestNotificationPermission(),
  );

  const userTiers =
    userTiersProp ??
    effectiveTiersOf(
      session.user.tier ?? (session.user.admin ? 'admin' : 'member'),
      session.user.secondaryTiers,
    );
  const canConfigureServer =
    Boolean(onOpenServerSettings) && canManageServer(userTiers);
  const myAppearance = appearance ?? defaultAppearance(session.user.email);
  const chatBadge =
    mentions > 0 ? `@${mentions}` : unread > 0 ? String(unread) : undefined;

  const showOverlayPage = activeTab === 'chat' || activeTab === 'people';
  const activeServer = servers.find((s) => s.id === activeServerId);
  const otherServersUnread = Object.entries(unreadByServer).reduce(
    (acc, [srvId, counts]) =>
      srvId === activeServerId ? acc : acc + counts.unread + counts.mentions,
    0,
  );

  const handleEnableNotifications = async () => {
    await requestNotificationPermission();
    setNotifyAskable(canRequestNotificationPermission());
  };

  return (
    <>
      {activeTab === 'map' ? (
        <header className={styles.mapTopBar} aria-label="Barra superior">
          <button
            type="button"
            className={styles.serverPill}
            onClick={() => setServerSheetOpen(true)}
            aria-label="Trocar servidor"
          >
            <span
              className={styles.serverDot}
              style={{
                backgroundColor: STATUS_COLORS[status],
              }}
            />
            <span className={styles.serverPillName}>{serverName}</span>
            {otherServersUnread > 0 ? (
              <span
                className={styles.otherServerBadge}
                aria-label={`${otherServersUnread} notificações em outros servidores`}
              >
                {otherServersUnread > 99 ? '99+' : otherServersUnread}
              </span>
            ) : null}
            <ChevronDown size={14} className={styles.serverChevron} />
          </button>

          <div className={styles.mapTopActions}>
            <button
              type="button"
              className={styles.statusChip}
              aria-label={`Alterar status (${STATUS_LABELS[status]})`}
              aria-expanded={statusMenuOpen}
              onClick={() => setStatusMenuOpen((v) => !v)}
            >
              <span
                className={styles.statusChipDot}
                style={{ backgroundColor: STATUS_COLORS[status] }}
              />
              <span className={styles.statusChipText}>
                {STATUS_LABELS[status]}
              </span>
            </button>

            <button
              type="button"
              className={styles.topIconBtn}
              aria-label={
                notifyAskable ? 'Ativar notificações' : 'Notificações e chat'
              }
              title={
                notifyAskable ? 'Ativar notificações do app' : 'Notificações'
              }
              onClick={() => {
                if (notifyAskable) {
                  void handleEnableNotifications();
                } else {
                  onSelectTab('chat');
                }
              }}
            >
              <Bell size={16} strokeWidth={1.6} />
              {notifyAskable || unread > 0 || mentions > 0 ? (
                <span className={styles.bellDot} aria-hidden="true" />
              ) : null}
            </button>

            {onOpenCalendar ? (
              <button
                type="button"
                className={styles.topIconBtn}
                aria-label="Calendário de reuniões"
                onClick={onOpenCalendar}
              >
                <CalendarDays size={16} strokeWidth={1.6} />
              </button>
            ) : null}
          </div>
        </header>
      ) : null}

      {activeTab === 'map' && statusMenuOpen ? (
        <>
          <div
            className={styles.statusBackdrop}
            onClick={() => setStatusMenuOpen(false)}
          />
          <div
            className={styles.statusPopover}
            role="menu"
            aria-label="Status e tema"
            data-scroll-lock="true"
          >
            <div className={styles.statusPopoverTitle}>SEU STATUS</div>
            {(
              [
                ['available', 'Disponível'],
                ['meeting', 'Em reunião'],
                ['busy', 'Ocupado'],
                ['coffee', 'Tomando um café'],
                ['lunch', 'Almoçando'],
                ['away', 'Ausente'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="menuitem"
                className={`${styles.statusOption} ${status === id ? styles.statusOptionActive : ''}`}
                onClick={() => {
                  send({ type: 'status', status: id });
                  setStatusMenuOpen(false);
                }}
              >
                <span
                  className={styles.statusChipDot}
                  style={{ backgroundColor: STATUS_COLORS[id] }}
                />
                <span className={styles.statusOptionLabel}>{label}</span>
                {status === id ? <Check size={14} /> : null}
              </button>
            ))}
            <div className={styles.statusDivider} />
            <button
              type="button"
              role="menuitem"
              className={styles.statusOption}
              onClick={() => {
                toggleThemeMode();
                setStatusMenuOpen(false);
              }}
            >
              {themeMode === 'dark' ? (
                <Sun size={15} strokeWidth={1.6} />
              ) : (
                <Moon size={15} strokeWidth={1.6} />
              )}
              <span className={styles.statusOptionLabel}>
                {themeMode === 'dark' ? 'Modo claro' : 'Modo escuro'}
              </span>
            </button>
          </div>
        </>
      ) : null}

      {showOverlayPage ? (
        <section
          className={styles.pageSheet}
          aria-label={activeTab === 'chat' ? 'Chat' : 'Pessoas'}
        >
          <header className={styles.sheetHeader}>
            <div className={styles.sheetTitleGroup}>
              <button
                type="button"
                className={styles.sheetServerBtn}
                onClick={() => setServerSheetOpen(true)}
              >
                <span
                  className={styles.serverDot}
                  style={{
                    backgroundColor:
                      activeServer?.accentColor ?? 'var(--accent)',
                  }}
                />
                <span className={styles.serverName}>{serverName}</span>
                <ChevronDown size={14} />
              </button>
              <span className={styles.sheetSubtitle}>
                {activeTab === 'chat'
                  ? 'Canais e mensagens'
                  : `${online} online agora`}
              </span>
            </div>
            <div className={styles.sheetActions}>
              {onOpenCalendar ? (
                <button
                  type="button"
                  className={styles.iconBtn}
                  aria-label="Calendário de reuniões"
                  onClick={onOpenCalendar}
                >
                  <CalendarDays size={16} />
                </button>
              ) : null}
              <button
                type="button"
                className={styles.iconBtn}
                aria-label={
                  themeMode === 'dark'
                    ? 'Alternar para modo claro'
                    : 'Alternar para modo escuro'
                }
                onClick={toggleThemeMode}
              >
                {themeMode === 'dark' ? (
                  <Sun size={16} strokeWidth={1.6} />
                ) : (
                  <Moon size={16} strokeWidth={1.6} />
                )}
              </button>
              {canConfigureServer ? (
                <button
                  type="button"
                  className={styles.iconBtn}
                  aria-label={t('sidebar.serverSettings')}
                  onClick={onOpenServerSettings}
                >
                  <Settings size={16} />
                </button>
              ) : null}
              <button
                type="button"
                className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                aria-label="Sair da conta"
                onClick={onExit}
              >
                <LogOut size={16} />
              </button>
            </div>
          </header>

          {inActiveCall ? (
            <div className={styles.activeCallStrip}>
              <button
                type="button"
                className={styles.callStripInfo}
                onClick={() => onSelectTab('map')}
              >
                <span className={styles.callPulse} aria-hidden="true" />
                <span className={styles.callStripText}>
                  {callLabel ?? 'Em chamada'} · Ver mapa
                </span>
              </button>
              <button
                type="button"
                className={`${styles.callStripMic} ${micOn ? styles.callStripMicOn : ''}`}
                aria-label={micOn ? 'Desligar microfone' : 'Ligar microfone'}
                onClick={onToggleMic}
              >
                {micOn ? <Mic size={15} /> : <MicOff size={15} />}
              </button>
            </div>
          ) : null}

          <div className={styles.sheetBody}>
            {activeTab === 'chat' ? (
              <SlackChatView
                send={send}
                section="all"
                expanded={false}
                userTier={userTiers[0] ?? 'tester'}
                userTiers={userTiers}
                token={session.token}
              />
            ) : (
              <PeoplePanel
                me={peopleMe}
                others={peopleOthers}
                online={online}
                query={peopleQuery}
                onQuery={onPeopleQuery}
                onGoToDesk={(desk) => {
                  onGoToDesk(desk);
                  onSelectTab('map');
                }}
                onMessage={(email) => {
                  onOpenDm(email);
                  onSelectTab('chat');
                }}
                onNudge={onNudge}
                nudgeCooldowns={nudgeCooldowns}
                onClose={() => onSelectTab('map')}
                embedded
              />
            )}
          </div>
        </section>
      ) : null}

      {serverSheetOpen ? (
        <div
          className={styles.sheetBackdrop}
          role="dialog"
          aria-modal="true"
          aria-label="Selecionar servidor"
          onClick={() => setServerSheetOpen(false)}
        >
          <div
            className={styles.serverDrawer}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.drawerHandle} aria-hidden="true" />
            <div className={styles.drawerHeader}>
              <span className={styles.drawerTitle}>Seus servidores</span>
              {canConfigureServer ? (
                <button
                  type="button"
                  className={styles.drawerActionBtn}
                  aria-label="Configurações do servidor"
                  onClick={() => {
                    setServerSheetOpen(false);
                    onOpenServerSettings?.();
                  }}
                >
                  Configurar
                </button>
              ) : null}
            </div>
            <div className={styles.serverList}>
              {(servers.length > 0
                ? servers
                : [
                    {
                      id: 'default',
                      name: serverName,
                      accentColor: '#5b6cff',
                    },
                  ]
              ).map((srv) => {
                const selected = srv.id === activeServerId;
                const counts = !selected ? unreadByServer[srv.id] : undefined;
                const srvBadge =
                  counts && counts.mentions > 0
                    ? `@${counts.mentions}`
                    : counts && counts.unread > 0
                      ? String(counts.unread)
                      : undefined;
                return (
                  <button
                    key={srv.id}
                    type="button"
                    className={`${styles.serverRow} ${selected ? styles.serverRowActive : ''}`}
                    onClick={() => {
                      onSelectServer?.(srv.id);
                      setServerSheetOpen(false);
                    }}
                  >
                    <span className={styles.serverAvatar}>
                      {srv.name.trim().slice(0, 2).toUpperCase() || 'EV'}
                    </span>
                    <span className={styles.serverRowName}>{srv.name}</span>
                    {srvBadge ? (
                      <span className={styles.otherServerBadge}>
                        {srvBadge}
                      </span>
                    ) : null}
                    {selected ? (
                      <Check size={16} className={styles.serverCheck} />
                    ) : null}
                  </button>
                );
              })}
            </div>
            {onCreateOrJoinServer ? (
              <button
                type="button"
                className={styles.createServerBtn}
                onClick={() => {
                  setServerSheetOpen(false);
                  onCreateOrJoinServer();
                }}
              >
                <Plus size={16} />
                Criar ou entrar com convite
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <nav className={styles.navBar} aria-label="Navegação principal">
        {MOBILE_NAV_TABS.map((item) => {
          const isActive = item.id === activeTab;
          const badge =
            item.id === 'chat'
              ? chatBadge
              : item.id === 'people' && online > 0
                ? String(online)
                : undefined;

          return (
            <button
              key={item.id}
              type="button"
              className={`${styles.navItem} ${isActive ? styles.navItemActive : ''}`}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => {
                if (item.id === 'account') {
                  onOpenAccount();
                } else {
                  onSelectTab(item.id);
                }
              }}
            >
              {item.id === 'account' ? (
                <span className={styles.navAvatarWrap}>
                  <FaceAvatar appearance={myAppearance} size={20} />
                  <span
                    className={styles.statusDot}
                    style={{ backgroundColor: STATUS_COLORS[status] }}
                  />
                </span>
              ) : null}
              <span className={styles.navLabel}>{item.label}</span>
              {badge ? (
                <span
                  className={`${styles.badge} ${item.id === 'chat' && mentions > 0 ? styles.badgeAlert : ''}`}
                >
                  {badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>
    </>
  );
}
