import {
  MOBILE_NAV_TABS,
  isMobileViewport,
  type MobileNavTab,
} from '@design-system';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';

import { authApi, calendarApi, workspaceApi } from '@/app/api';
import { API_URL, WS_URL } from '@/app/config';
import { endSession, patchSessionUser } from '@/app/session';
import { useAccessibilityStore } from '@/features/accessibility/accessibilityStore';
import { AccountModal } from '@/features/auth/components/AccountModal';
import { EmailPrefsPrompt } from '@/features/auth/components/EmailPrefsPrompt';
import { VerifyEmailPrompt } from '@/features/auth/components/VerifyEmailPrompt';
import { CalendarModal } from '@/features/calendar/components/CalendarModal';
import { MeetingInvitePopup } from '@/features/calendar/components/MeetingInvitePopup';
import { MeetingReminderPopup } from '@/features/calendar/components/MeetingReminderPopup';
import { useMeetingAutoStatus } from '@/features/calendar/hooks/useMeetingAutoStatus';
import { formatTimeLabel } from '@/features/calendar/model/calendarGrid';
import { useCalendarStore } from '@/features/calendar/model/calendarStore';
import { useChatStore } from '@/features/chat/model/chatStore';
import {
  effectiveNotificationCounts,
  useNotificationPrefsStore,
} from '@/features/chat/model/notificationPrefsStore';
import { ChatMessageToastStack } from '@/features/notifications/components/ChatMessageToastStack';
import type { ChatToastNotice } from '@/features/notifications/components/ChatMessageToast';
import { PushSetupPrompt } from '@/features/notifications/components/PushSetupPrompt';
import { usePushNotifications } from '@/features/notifications/hooks/usePushNotifications';
import { DeskEditor } from '@/features/desks/components/DeskEditor';
import { myDesk, useDeskStore } from '@/features/desks/model/deskStore';
import { CallTiles } from '@/features/media/components/CallTiles';
import { useCall } from '@/features/media/hooks/useCall';
import type { MediaAccess } from '@/features/media/model/callTypes';
import { useMediaPrefs } from '@/features/media/model/mediaPrefs';
import {
  connectOffice,
  isPermanentSocketClose,
  type OfficeSocket,
  type SocketStatus,
} from '@/features/office/api/officeSocket';
import { AvatarEditor } from '@/features/office/components/AvatarEditor';
import { BottomBar } from '@/features/office/components/BottomBar';
import { Joystick } from '@/features/office/components/Joystick';
import { MobileBottomNav } from '@/features/office/components/mobile/MobileBottomNav';
import { MobileCallBar } from '@/features/office/components/mobile/MobileCallBar';
import {
  NudgeAlertPopup,
  type IncomingNudge,
} from '@/features/office/components/NudgeAlertPopup';
import { OfficeMap } from '@/features/office/components/OfficeMap';
import { PantryExitPrompt } from '@/features/office/components/PantryExitPrompt';
import { SessionDisplacedModal } from '@/features/office/components/SessionDisplacedModal';
import { WelcomeGuide } from '@/features/office/components/WelcomeGuide';
import {
  WorkspaceSidebar,
  type SidebarTab,
} from '@/features/office/components/WorkspaceSidebar';
import { ZoomControls } from '@/features/office/components/ZoomControls';
import { useKeyboardDirection } from '@/features/office/hooks/useKeyboardDirection';
import { useOfflineAutoReload } from '@/features/office/hooks/useOfflineAutoReload';
import { useShowJoystick } from '@/features/office/hooks/useShowJoystick';
import { useZoomGestures } from '@/features/office/hooks/useZoomGestures';
import { useZoomKeys } from '@/features/office/hooks/useZoomKeys';
import {
  DEFAULT_ZOOM,
  MAX_ZOOM,
  MIN_ZOOM,
  ZOOM_STEP,
  clampZoom,
} from '@/features/office/model/camera';
import {
  OfficeWorld,
  type WorldSnapshot,
} from '@/features/office/model/officeWorld';
import { isInPantryArea } from '@/features/office/model/pathfind';
import { peopleList } from '@/features/office/model/people';
import { usePeopleStore } from '@/features/office/model/peopleStore';
import { useThemeStore } from '@/features/theme/themeStore';
import { CreateServerModal } from '@/features/workspace/components/CreateServerModal';
import { HelpFeedbackModal } from '@/features/workspace/components/HelpFeedbackModal';
import { ServerSettingsModal } from '@/features/workspace/components/ServerSettingsModal';
import { resolveActiveServerTiers } from '@/features/workspace/model/permissions';
import { useServerStore } from '@/features/workspace/model/serverStore';
import {
  APP_NAME,
  callKey,
  callZoneId,
  canCreateServer,
  canManageDesks,
  canManageServer,
  deskKey,
  effectiveTiersOf,
  errorMessage,
  findActiveSpaceReservation,
  isNearCall,
  isUnavailableStatus,
  onlineCount,
  resolveMap,
  type Appearance,
  type ChatMessage,
  type DeskInfo,
  type Direction,
  type Point,
  type Session,
  type Status,
} from '@/shared/domain';
import { useElementSize } from '@/shared/hooks/useElementSize';
import { useWindowSize } from '@/shared/hooks/useWindowSize';
import { makeNotificationPhoto } from '@/shared/lib/photo';
import { playNotifyChime, unlockNotifyAudio } from '@/shared/lib/notifySound';
import {
  showPwaNotification,
  syncAppBadge,
} from '@/shared/lib/pwaNotifications';

import styles from './OfficePage.module.css';
import { routeServerMessage, type OfficeSend } from './routeMessage';

/** Tempo parado numa zona antes de entrar na chamada (evita entrar só de passagem). */
const ZONE_DWELL_MS = 400;
/** Tempo parado sem falar/andar até mutar o microfone automaticamente (1 minuto). */
const IDLE_MIC_MUTE_MS = 60_000;
/** De quanto em quanto tempo a lista de pessoas é atualizada. */
const ONLINE_REFRESH_MS = 10_000;
// A partir desta largura, o chat fica ao lado do mapa, como no Slack.
const WIDE_BREAKPOINT = 900;
const COMPACT_BREAKPOINT = 700;

const STATUS_LABEL: Record<SocketStatus, string> = {
  connecting: 'Conectando…',
  open: 'Conectado',
  closed: 'Sem conexão com o servidor',
};

const SIDEBAR_OPEN_KEY = 'ev.sidebar.open';
const SIDEBAR_TAB_KEY = 'ev.sidebar.tab';
const MOBILE_TAB_KEY = 'ev.mobile.tab';
const MAP_ZOOM_KEY = 'ev.map.zoom';
const ACTIVE_CHANNEL_BY_SERVER_KEY = 'ev.chat.activeByServer';

const readSavedSidebarOpen = (fallback: boolean): boolean => {
  try {
    const raw = window.localStorage.getItem(SIDEBAR_OPEN_KEY);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return fallback;
};

const readSavedSidebarTab = (): SidebarTab => {
  try {
    const raw = window.localStorage.getItem(SIDEBAR_TAB_KEY);
    if (raw === 'channels' || raw === 'people') return raw;
  } catch {
    // ignore storage errors
  }
  return 'channels';
};

const readSavedMobileTab = (): MobileNavTab => {
  try {
    const raw = window.localStorage.getItem(MOBILE_TAB_KEY);
    if (raw && MOBILE_NAV_TABS.some((tab) => tab.id === raw)) {
      return raw as MobileNavTab;
    }
  } catch {
    // ignore storage errors
  }
  return 'map';
};

const readSavedZoom = (): number => {
  try {
    const raw = window.localStorage.getItem(MAP_ZOOM_KEY);
    const parsed = raw ? Number(raw) : Number.NaN;
    if (Number.isFinite(parsed) && parsed > 0) return clampZoom(parsed);
  } catch {
    // ignore storage errors
  }
  return DEFAULT_ZOOM;
};

const readSavedChannelForServer = (serverId: string): string | null => {
  try {
    const raw = window.localStorage.getItem(ACTIVE_CHANNEL_BY_SERVER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const value = (parsed as Record<string, unknown>)[serverId];
      if (typeof value === 'string' && value.trim()) return value;
    }
  } catch {
    // ignore storage errors
  }
  return null;
};

const saveChannelForServer = (serverId: string, channelId: string): void => {
  try {
    const raw = window.localStorage.getItem(ACTIVE_CHANNEL_BY_SERVER_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    const map: Record<string, string> =
      parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? { ...(parsed as Record<string, string>) }
        : {};
    map[serverId] = channelId;
    window.localStorage.setItem(
      ACTIVE_CHANNEL_BY_SERVER_KEY,
      JSON.stringify(map),
    );
  } catch {
    // ignore storage errors
  }
};

export function OfficePage({ session }: { session: Session }) {
  const windowSize = useWindowSize();
  const isMobile = isMobileViewport(windowSize.width, windowSize.height);
  const wide = !isMobile && windowSize.width >= WIDE_BREAKPOINT;
  const compact = isMobile || windowSize.width < COMPACT_BREAKPOINT;
  const showJoystick = useShowJoystick();
  const [mobileTab, setMobileTab] = useState<MobileNavTab>(() =>
    readSavedMobileTab(),
  );
  const wideRef = useRef(wide);
  useEffect(() => {
    wideRef.current = wide;
  }, [wide]);

  const persistMobileTab = useCallback((next: MobileNavTab) => {
    try {
      window.localStorage.setItem(MOBILE_TAB_KEY, next);
    } catch {
      // ignore storage errors
    }
    setMobileTab(next);
  }, []);

  const panelOpen = useChatStore((state) => state.panelOpen);
  const setPanelOpen = useChatStore((state) => state.setPanelOpen);
  const active = useChatStore((state) => state.active);
  const allChannels = useChatStore((state) => state.channels);
  const notifyMode = useNotificationPrefsStore((s) => s.mode);
  const push = usePushNotifications(session.token, notifyMode);
  const notifyCounts = effectiveNotificationCounts(allChannels, notifyMode);
  const unread = notifyCounts.totalUnread;
  const mentions = notifyCounts.totalMentions;

  const [world] = useState(() => new OfficeWorld());
  const [view, setView] = useState<{ snapshot: WorldSnapshot; time: number }>(
    () => ({ snapshot: world.snapshot(), time: 0 }),
  );
  const [status, setStatus] = useState<SocketStatus>('connecting');
  const [media, setMedia] = useState<MediaAccess | null>(null);
  const [mediaUnavailable, setMediaUnavailable] = useState(false);
  /** Chamada (`map:callId`) da qual o usuário saiu manualmente, podendo voltar quando quiser. */
  const [leftCallKey, setLeftCallKey] = useState<string | null>(null);
  /** Câmera ampliada em destaque centralizado na parte inferior ('self' ou tile.key). */
  const [spotlightKey, setSpotlightKey] = useState<string | null>(null);
  const [meetExpanded, setMeetExpanded] = useState(false);
  const [chatToasts, setChatToasts] = useState<ChatToastNotice[]>([]);
  const pendingPushTargetRef = useRef<{
    serverId: string;
    channelId: string;
  } | null>(null);
  const [walkTarget, setWalkTarget] = useState<Point | null>(null);
  const [zoom, setZoom] = useState(() => readSavedZoom());
  useEffect(() => {
    try {
      window.localStorage.setItem(MAP_ZOOM_KEY, String(zoom));
    } catch {
      // ignore storage errors
    }
  }, [zoom]);
  const [gameNode, setGameNode] = useState<HTMLElement | null>(null);
  const gameSize = useElementSize(gameNode, windowSize);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [serverSettingsOpen, setServerSettingsOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const reminderMinutes = useCalendarStore((s) => s.reminderMinutes);
  const hasUnseenCalendarUpdate = useCalendarStore((s) => s.hasUnseenUpdate);
  const pendingInvites = useCalendarStore((s) => s.pendingInvites);
  const calendarEvents = useCalendarStore((s) => s.events);
  const [clockMs, setClockMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setClockMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const [helpOpen, setHelpOpen] = useState(false);
  const [helpInitialScope, setHelpInitialScope] = useState<'server' | 'all'>(
    'server',
  );
  const [displaced, setDisplaced] = useState(false);
  const [authRejected, setAuthRejected] = useState(false);
  const [socketReconnectNonce, setSocketReconnectNonce] = useState(0);
  const [askVerifyEmail, setAskVerifyEmail] = useState(false);
  const [askEmailPrefs, setAskEmailPrefs] = useState(false);
  const serverSettings = useServerStore((s) => s.settings);
  const setServerSettings = useServerStore((s) => s.setSettings);
  const servers = useServerStore((s) => s.servers);
  const activeServerId = useServerStore((s) => s.activeServerId);
  const setServers = useServerStore((s) => s.setServers);
  const addServer = useServerStore((s) => s.addServer);
  const selectServer = useServerStore((s) => s.selectServer);
  const reorderServers = useServerStore((s) => s.reorderServers);
  const unreadByServer = useServerStore((s) => s.unreadByServer);
  const setServerUnread = useServerStore((s) => s.setServerUnread);
  const [createServerOpen, setCreateServerOpen] = useState(false);
  const [switchingServer, setSwitchingServer] = useState(false);
  const [serversReady, setServersReady] = useState(false);
  const [pendingDeskAction, setPendingDeskAction] = useState<{
    deskId: string;
    action: 'adopt' | 'release' | 'lock';
  } | null>(null);
  const [editingDeskId, setEditingDeskId] = useState<string | null>(null);
  const [movingDeskId, setMovingDeskId] = useState<string | null>(null);
  const [notice, setNoticeState] = useState('');
  const [noticeTone, setNoticeTone] = useState<'danger' | 'success' | 'info'>(
    'info',
  );
  const [incomingNudge, setIncomingNudge] = useState<IncomingNudge | null>(
    null,
  );
  const [nudgeCooldowns, setNudgeCooldowns] = useState<Record<string, number>>(
    {},
  );
  const [pantryExitPrompt, setPantryExitPrompt] = useState<
    'coffee' | 'lunch' | null
  >(null);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>(() =>
    readSavedSidebarTab(),
  );

  const setNotice = useCallback(
    (text: string, tone: 'danger' | 'success' | 'info' = 'info') => {
      setNoticeTone(tone);
      setNoticeState(text);
    },
    [],
  );

  const persistSidebarOpen = useCallback(
    (open: boolean) => {
      try {
        window.localStorage.setItem(SIDEBAR_OPEN_KEY, String(open));
      } catch {
        // ignore storage errors
      }
      setPanelOpen(open);
    },
    [setPanelOpen],
  );

  const handleSelectServer = useCallback(
    (id: string) => {
      if (id === activeServerId) return;
      setSwitchingServer(true);
      setMeetExpanded(false);
      setSpotlightKey(null);
      setPendingDeskAction(null);
      setServerSettingsOpen(false);
      setEditingDeskId(null);
      setMovingDeskId(null);
      setPantryExitPrompt(null);
      setIncomingNudge(null);
      setNudgeCooldowns({});
      useChatStore.getState().reset();
      useDeskStore.getState().reset();
      usePeopleStore.getState().reset();
      useCalendarStore.getState().reset();
      selectServer(id);
      const target = servers.find((s) => s.id === id);
      if (target) setNotice(`Servidor ativo: ${target.name}`);
    },
    [activeServerId, selectServer, servers, setNotice],
  );

  const openChatTarget = useCallback(
    (serverId: string, channelId: string) => {
      if (!servers.some((server) => server.id === serverId)) return;
      pendingPushTargetRef.current = { serverId, channelId };
      if (serverId !== activeServerId) {
        handleSelectServer(serverId);
        return;
      }
      useChatStore.getState().setActive(channelId);
      setSidebarTab('channels');
      persistSidebarOpen(true);
      if (isMobile) persistMobileTab('chat');
      pendingPushTargetRef.current = null;
    },
    [
      activeServerId,
      handleSelectServer,
      isMobile,
      persistMobileTab,
      persistSidebarOpen,
      servers,
    ],
  );

  useEffect(() => {
    if (!switchingServer) return;
    const timer = window.setTimeout(() => setSwitchingServer(false), 6000);
    return () => window.clearTimeout(timer);
  }, [switchingServer]);

  useEffect(() => {
    if (!pendingDeskAction) return;
    const timer = window.setTimeout(() => setPendingDeskAction(null), 6000);
    return () => window.clearTimeout(timer);
  }, [pendingDeskAction]);

  useEffect(() => {
    let alive = true;
    void workspaceApi.getServerSettings(activeServerId).then((settings) => {
      if (alive) setServerSettings(settings);
    });
    void workspaceApi.listServers(session.token).then((res) => {
      if (!alive) return;
      if (res.ok) setServers(res.data.servers);
      setServersReady(true);
    });
    return () => {
      alive = false;
    };
  }, [session.token, activeServerId, setServerSettings, setServers]);

  useEffect(() => {
    if (!serversReady) return;
    const url = new URL(window.location.href);
    const serverId = url.searchParams.get('serverId');
    const channelId = url.searchParams.get('channelId');
    if (!serverId || !channelId) return;
    window.history.replaceState(null, '', `${url.pathname}${url.hash}`);
    if (!servers.some((server) => server.id === serverId)) return;
    let alive = true;
    void Promise.resolve().then(() => {
      if (!alive) return;
      pendingPushTargetRef.current = { serverId, channelId };
      if (serverId !== activeServerId) {
        handleSelectServer(serverId);
      } else {
        openChatTarget(serverId, channelId);
      }
    });
    return () => {
      alive = false;
    };
  }, [
    serversReady,
    servers,
    activeServerId,
    handleSelectServer,
    openChatTarget,
  ]);
  const [previewDesk, setPreviewDesk] = useState<DeskInfo | null>(null);
  const nudgeCounterRef = useRef(0);
  const reachedPantryRef = useRef(false);
  const desks = useDeskStore((state) => state.desks);
  const allPeople = usePeopleStore((state) => state.people);
  const [peopleQuery, setPeopleQuery] = useState('');

  const persistSidebarTab = (next: SidebarTab) => {
    try {
      window.localStorage.setItem(SIDEBAR_TAB_KEY, next);
    } catch {
      // ignore storage errors
    }
    setSidebarTab(next);
  };

  const keyboard = useKeyboardDirection();
  const touch = useRef<Direction>({ dx: 0, dy: 0 });
  const socketRef = useRef<OfficeSocket | null>(null);
  const snapshotRef = useRef<WorldSnapshot>(view.snapshot);

  useEffect(() => {
    snapshotRef.current = view.snapshot;
  }, [view.snapshot]);

  const themePresetId = useThemeStore((s) => s.presetId);
  const themeMode = useThemeStore((s) => s.mode);
  const themeColors = useThemeStore((s) => s.colors);
  const themeCustomized = useThemeStore((s) => s.customized);
  const themeHydratedRef = useRef(false);

  // Carrega o tema salvo na conta ao entrar (sincroniza entre dispositivos).
  useEffect(() => {
    let alive = true;
    void authApi.account(session.token).then((res) => {
      if (!alive) return;
      if (res.ok) {
        if (res.data.uiTheme) {
          useThemeStore.getState().hydrate(res.data.uiTheme);
        }
        if (res.data.accessibilityPrefs) {
          useAccessibilityStore.getState().hydrate(res.data.accessibilityPrefs);
        }
        if (!res.data.emailVerified) {
          setAskVerifyEmail(true);
        }
        if (res.data.emailMarketingOptIn === null) {
          setAskEmailPrefs(true);
        }
      }
      themeHydratedRef.current = true;
    });
    return () => {
      alive = false;
    };
  }, [session.token]);

  // Persiste alterações de tema na conta (com pequeno debounce para o seletor de cor).
  useEffect(() => {
    if (!themeHydratedRef.current) return;
    const timer = window.setTimeout(() => {
      void authApi.updateTheme(session.token, {
        presetId: themePresetId,
        mode: themeMode,
        colors: themeColors,
        customized: themeCustomized,
      });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [session.token, themePresetId, themeMode, themeColors, themeCustomized]);

  // Desbloqueia AudioContext no primeiro toque/tecla (necessário em PWA mobile).
  useEffect(() => {
    const unlock = () => unlockNotifyAudio();
    window.addEventListener('pointerdown', unlock, {
      once: true,
      passive: true,
    });
    window.addEventListener('keydown', unlock, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Atualiza título da aba com o nome do servidor ativo, badge PWA, som e notificação nativa.
  const activeServer = servers.find((s) => s.id === activeServerId);
  const activeServerName =
    activeServer?.name.trim() || serverSettings.name.trim() || APP_NAME;
  useEffect(() => {
    setServerUnread(
      activeServerId,
      notifyCounts.totalUnread,
      notifyCounts.totalMentions,
    );
  }, [
    activeServerId,
    notifyCounts.totalUnread,
    notifyCounts.totalMentions,
    setServerUnread,
  ]);

  useEffect(() => {
    const effectiveTotal = notifyCounts.totalUnread;
    const tabTitle =
      activeServerName === APP_NAME
        ? APP_NAME
        : `${activeServerName} — ${APP_NAME}`;
    document.title =
      effectiveTotal > 0 ? `(${effectiveTotal}) ${tabTitle}` : tabTitle;
    syncAppBadge(effectiveTotal);
    return () => {
      document.title = APP_NAME;
    };
  }, [notifyCounts.totalUnread, activeServerName]);

  // Restaura como o usuário deixou a sidebar (aberta/fechada) ou usa `wide` na primeira vez.
  useEffect(() => {
    setPanelOpen(readSavedSidebarOpen(wide));
  }, [wide, setPanelOpen]);

  // Ao ver um canal ou DM na aba correspondente, ele conta como lido também no servidor.
  const activeChannelObj = useChatStore((s) =>
    s.channels.find((c) => c.id === s.active),
  );
  const channelUnread = notifyCounts.channelUnread;
  const channelMentions = notifyCounts.channelMentions;
  const dmUnread = notifyCounts.dmUnread;
  const dmMentions = notifyCounts.dmMentions;
  const chatVisible = isMobile
    ? mobileTab === 'chat'
    : panelOpen && sidebarTab === 'channels' && Boolean(activeChannelObj);
  useEffect(() => {
    if (chatVisible) {
      socketRef.current?.send({ type: 'markRead', channel: active });
    }
  }, [chatVisible, active]);

  useEffect(() => {
    if (allChannels.some((c) => c.id === active)) {
      saveChannelForServer(activeServerId, active);
    }
  }, [activeServerId, active, allChannels]);

  const handleIncomingChatMessage = useCallback(
    (incoming: ChatMessage) => {
      if (
        incoming.authorId.toLowerCase() === session.user.email.toLowerCase()
      ) {
        return;
      }
      const channel = allChannels.find((item) => item.id === incoming.channel);
      if (!channel) return;
      const isDirect = channel.kind === 'dm';
      const isMention = incoming.mentions.some(
        (email) => email.toLowerCase() === session.user.email.toLowerCase(),
      );
      const shouldNotify =
        notifyMode === 'all' ||
        (notifyMode === 'mentions_and_dms' && (isDirect || isMention)) ||
        (notifyMode === 'mentions_only' && isMention) ||
        (notifyMode === 'dms_only' && isDirect);
      if (!shouldNotify || document.visibilityState !== 'visible') return;
      if (chatVisible && active === incoming.channel) return;

      playNotifyChime(isMention ? 'mention' : 'message');
      const sender = usePeopleStore
        .getState()
        .people.find(
          (person) =>
            person.email.toLowerCase() === incoming.authorId.toLowerCase(),
        );
      const notice: ChatToastNotice = {
        id: `${activeServerId}:${incoming.id}`,
        serverId: activeServerId,
        serverName: activeServerName,
        channelId: incoming.channel,
        channelName: channel.name,
        channelKind: channel.kind,
        senderId: incoming.authorId,
        senderName: incoming.author,
        text:
          incoming.text.trim() ||
          (incoming.poll
            ? `Enquete: ${incoming.poll.question}`
            : incoming.attachments?.length
              ? 'Enviou um anexo'
              : 'Nova mensagem'),
        appearance: sender?.appearance,
      };
      setChatToasts((current) =>
        [...current.filter((item) => item.id !== notice.id), notice].slice(-3),
      );
      window.setTimeout(() => {
        setChatToasts((current) =>
          current.filter((item) => item.id !== notice.id),
        );
      }, 9000);
    },
    [
      active,
      activeServerId,
      activeServerName,
      allChannels,
      chatVisible,
      notifyMode,
      session.user.email,
    ],
  );
  const handleIncomingChatMessageRef = useRef(handleIncomingChatMessage);
  useEffect(() => {
    handleIncomingChatMessageRef.current = handleIncomingChatMessage;
  }, [handleIncomingChatMessage]);

  useEffect(() => {
    if (!serversReady) return;
    const chatState = useChatStore.getState();
    chatState.setMe(session.user.email);
    chatState.setPanelOpen(readSavedSidebarOpen(wideRef.current));
    const savedChannel = readSavedChannelForServer(activeServerId);
    if (savedChannel) chatState.setActive(savedChannel);
    const socket = connectOffice({
      url: WS_URL,
      token: session.token,
      serverId: activeServerId,
      onMessage: (message) => {
        if (message.type === 'chat') {
          handleIncomingChatMessageRef.current(message.message);
        }
        if (message.type === 'channels') {
          const pending = pendingPushTargetRef.current;
          if (pending?.serverId === activeServerId) {
            if (
              message.channels.some(
                (channel) => channel.id === pending.channelId,
              )
            ) {
              useChatStore.getState().setActive(pending.channelId);
              setSidebarTab('channels');
              useChatStore.getState().setPanelOpen(true);
              try {
                window.localStorage.setItem(SIDEBAR_OPEN_KEY, 'true');
              } catch {
                // Preferência opcional.
              }
              if (isMobileViewport(window.innerWidth, window.innerHeight)) {
                persistMobileTab('chat');
              }
            }
            pendingPushTargetRef.current = null;
          }
        }
        if (message.type === 'init') {
          setSwitchingServer(false);
          setPendingDeskAction(null);
        } else if (
          message.type === 'desk' ||
          message.type === 'desks' ||
          message.type === 'deskError'
        ) {
          setPendingDeskAction(null);
        }
        routeServerMessage(
          message,
          world,
          (m) => socket.send(m),
          { set: setMedia, setUnavailable: setMediaUnavailable },
          setNotice,
          setDisplaced,
          (action, reason) => {
            const labels: Record<typeof action, string> = {
              banned: 'Sua conta foi banida do servidor.',
              kicked: 'Você foi desconectado pela moderação.',
              restricted: 'Sua conta foi temporariamente restringida.',
              removed: 'Sua conta foi removida do servidor.',
            };
            const suffix = reason ? ` Motivo: ${reason}` : '';
            void endSession(session.token, `${labels[action]}${suffix}`);
          },
          (update) => {
            if (activeServerId === 'default') {
              patchSessionUser(update);
            }
          },
          (nudge) => {
            playNotifyChime('nudge');
            nudgeCounterRef.current += 1;
            setIncomingNudge({
              id: nudgeCounterRef.current,
              fromEmail: nudge.fromEmail,
              fromName: nudge.fromName,
              source: nudge.source,
            });
            void showPwaNotification({
              title: `${nudge.fromName} cutucou você!`,
              body:
                nudge.source === 'desk'
                  ? 'Alguém está chamando você na sua mesa bloqueada.'
                  : 'Alguém quer chamar sua atenção no escritório.',
              tag: `office-nudge-${nudge.fromEmail}`,
            });
          },
          (result) => {
            const key = result.targetEmail?.toLowerCase();
            if (result.ok) {
              if (key) {
                const sec = Math.max(
                  1,
                  Math.ceil((result.retryAfterMs ?? 15_000) / 1000),
                );
                setNudgeCooldowns((prev) => ({ ...prev, [key]: sec }));
              }
              setNotice(
                result.targetName
                  ? `Você cutucou ${result.targetName}!`
                  : 'Cutucada enviada!',
                'success',
              );
              return;
            }
            if (result.reason === 'cooldown') {
              if (key) {
                const sec = Math.max(
                  1,
                  Math.ceil((result.retryAfterMs ?? 15_000) / 1000),
                );
                setNudgeCooldowns((prev) => ({ ...prev, [key]: sec }));
              }
              return;
            }
            if (key) {
              setNudgeCooldowns((prev) => {
                if (!(key in prev)) return prev;
                const next = { ...prev };
                delete next[key];
                return next;
              });
            }
            if (result.reason === 'offline') {
              setNotice('Essa pessoa não está online no momento.', 'danger');
            } else if (result.reason === 'desk_not_ready') {
              setNotice(
                'Só é possível cutucar pela mesa quando o dono está nela com a mesa bloqueada.',
                'danger',
              );
            }
          },
        );
      },
      onStatus: (nextStatus) => {
        setStatus(nextStatus);
        if (nextStatus === 'open') setAuthRejected(false);
      },
      onClose: (info) => {
        if (isPermanentSocketClose(info)) {
          setAuthRejected(true);
        }
      },
    });
    socketRef.current = socket;

    let frame = 0;
    let last = performance.now();

    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;

      const step = world.moveMe(
        {
          dx: keyboard.current.dx + touch.current.dx,
          dy: keyboard.current.dy + touch.current.dy,
        },
        dt,
      );
      // Cada passo vira uma mensagem: o servidor confere o quadradinho.
      if (step) {
        socket.send({ type: 'move', x: step.x, y: step.y });
        const resolved = resolveMap(
          world.map,
          Object.values(useDeskStore.getState().desks),
        );
        setLeftCallKey((prev) => {
          if (!prev) return null;
          const nextZone = callZoneId(resolved, step);
          return prev === `${world.map}:${nextZone ?? ''}` ? prev : null;
        });
        const currentMe = world.me();
        const breakKind =
          currentMe?.status === 'coffee' || currentMe?.status === 'lunch'
            ? currentMe.status
            : null;
        if (!breakKind) {
          reachedPantryRef.current = false;
          setPantryExitPrompt(null);
        } else if (isInPantryArea(resolved, step)) {
          reachedPantryRef.current = true;
          setPantryExitPrompt(null);
        } else if (reachedPantryRef.current && !world.autoWalking) {
          reachedPantryRef.current = false;
          setPantryExitPrompt(breakKind);
        }
      }
      world.tick(dt);
      setView({ snapshot: world.snapshot(), time: now });
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      socket.close();
      socketRef.current = null;
      useChatStore.getState().reset();
      useDeskStore.getState().reset();
      usePeopleStore.getState().reset();
      useCalendarStore.getState().reset();
    };
  }, [
    serversReady,
    session.token,
    session.user.email,
    activeServerId,
    socketReconnectNonce,
    world,
    keyboard,
    persistMobileTab,
    setNotice,
  ]);

  const send: OfficeSend = (message) => {
    socketRef.current?.send(message);
  };
  const offlineReload = useOfflineAutoReload({
    disconnected: status === 'closed' && !displaced && !authRejected,
    healthUrl: `${API_URL}/api/healthz`,
  });
  const me = view.snapshot.players.find((p) => p.id === view.snapshot.meId);
  const myAppearance = me?.appearance;
  const meId = me?.id;
  const map = resolveMap(view.snapshot.map, Object.values(desks));

  useEffect(() => {
    const appearance = myAppearance;
    if (
      status !== 'open' ||
      !meId ||
      !appearance?.photo ||
      appearance.notificationPhoto
    ) {
      return;
    }
    let alive = true;
    void makeNotificationPhoto(appearance.photo).then((notificationPhoto) => {
      if (!alive || !notificationPhoto) return;
      const updatedAppearance: Appearance = {
        ...appearance,
        notificationPhoto,
      };
      if (
        socketRef.current?.send({
          type: 'appearance',
          appearance: updatedAppearance,
        })
      ) {
        world.apply(
          { type: 'appearance', id: meId, appearance: updatedAppearance },
          performance.now(),
        );
      }
    });
    return () => {
      alive = false;
    };
  }, [meId, myAppearance, status, world]);

  useEffect(() => {
    if (!movingDeskId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMovingDeskId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [movingDeskId]);

  // A zona (mesa ou sala de reunião) em que estou. Fora delas, é a estrada.
  const zoneId = me ? callZoneId(map, me) : null;
  const zoneName = map.areas.find((a) => a.id === zoneId)?.name ?? null;

  // Avisos curtos (mesa já tem dono, mesa cheia...) somem sozinhos.
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNoticeState(''), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Alerta de cutucada some sozinho após 15s se não for fechado antes.
  useEffect(() => {
    if (!incomingNudge) return;
    const timer = window.setTimeout(() => setIncomingNudge(null), 15_000);
    return () => window.clearTimeout(timer);
  }, [incomingNudge]);

  // Contagem regressiva de 1s apenas enquanto houver algum botão "Cutucar" em cooldown.
  const hasActiveNudgeCooldown = Object.keys(nudgeCooldowns).length > 0;
  useEffect(() => {
    if (!hasActiveNudgeCooldown) return;
    const timer = window.setInterval(() => {
      setNudgeCooldowns((prev) => {
        const next: Record<string, number> = {};
        for (const [email, sec] of Object.entries(prev)) {
          if (sec > 1) next[email] = sec - 1;
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasActiveNudgeCooldown]);

  const myEmail = session.user.email;
  const mine = myDesk(desks, myEmail);
  const people = peopleList(allPeople, desks, myEmail, peopleQuery);
  const activeUserTiers = resolveActiveServerTiers(
    session.user,
    activeServerId,
    people.me?.person,
  );
  const canConfigureActiveServer = canManageServer(activeUserTiers);
  const onlinePeople = onlineCount(
    allPeople.filter((person) => person.email !== myEmail),
  );
  const goToDesk = (desk: DeskInfo) => {
    // Vai andando, um quadradinho por vez (até em outra sala, pela porta).
    world.goTo({ map: desk.map, deskId: desk.deskId });
    if (!wide) setPanelOpen(false);
  };
  const selectSidebarTab = (next: SidebarTab) => {
    if (panelOpen && sidebarTab === next) {
      persistSidebarOpen(false);
      return;
    }
    persistSidebarTab(next);
    persistSidebarOpen(true);
  };
  const openDm = (email: string) => {
    send({ type: 'openDm', email });
    persistSidebarTab('channels');
    persistSidebarOpen(true);
    if (isMobile) persistMobileTab('chat');
  };
  const sendNudge = (email: string, source: 'desk' | 'people') => {
    const key = email.trim().toLowerCase();
    if (!key || (nudgeCooldowns[key] ?? 0) > 0) return;
    if (status !== 'open') {
      setNotice('Sem conexão com o servidor para cutucar.', 'danger');
      return;
    }
    setNudgeCooldowns((prev) => ({ ...prev, [key]: 15 }));
    send({ type: 'nudge', email, source });
  };
  const openAccount = () => {
    setAccountOpen(true);
  };

  // Quem está online (em todas as salas): pede logo e de tempos em tempos.
  const peopleOpen = isMobile
    ? mobileTab === 'people'
    : panelOpen && sidebarTab === 'people';
  useEffect(() => {
    if (status !== 'open') return;
    const ask = () => socketRef.current?.send({ type: 'people' });
    ask();
    const timer = window.setInterval(
      ask,
      peopleOpen ? 2000 : ONLINE_REFRESH_MS,
    );
    return () => window.clearInterval(timer);
  }, [status, peopleOpen]);

  const editingDeskInfo = editingDeskId
    ? desks[deskKey(map.id, editingDeskId)]
    : undefined;
  const fullZoneCap = view.snapshot.fullZone
    ? (map.areas.find((a) => a.name === view.snapshot.fullZone)?.capacity ?? 3)
    : 3;
  const reserved = view.snapshot.reservedZone;
  const reservedNotice = reserved
    ? `${reserved.zone} está reservada agora${reserved.title ? ` (${reserved.title})` : ''}${reserved.endsAt ? ` até ${formatTimeLabel(reserved.endsAt)}` : ''}. Apenas participantes podem entrar.`
    : '';
  const banner = reservedNotice
    ? reservedNotice
    : view.snapshot.lockedZone
      ? `${view.snapshot.lockedZone} está bloqueada pelo dono.`
      : view.snapshot.fullZone
        ? `${view.snapshot.fullZone} está cheia (${fullZoneCap} de ${fullZoneCap}). Espere alguém sair.`
        : notice;
  const bannerTone: 'danger' | 'success' | 'info' =
    reservedNotice || view.snapshot.lockedZone || view.snapshot.fullZone
      ? 'danger'
      : noticeTone;

  // A chamada em que devo estar: a da zona, a conversa com quem está perto
  // na estrada, ou nenhuma. Usa as posições de destino (o passo já valeu).
  const isBusy = isUnavailableStatus(me?.status);
  const callId = me
    ? callKey(
        map,
        { id: me.id, x: me.tx, y: me.ty, status: me.status },
        view.snapshot.players.map((p) => ({
          id: p.id,
          x: p.tx,
          y: p.ty,
          status: p.status,
        })),
      )
    : null;

  const meInPantry = Boolean(me && isInPantryArea(map, { x: me.tx, y: me.ty }));
  const activePantryPrompt =
    me?.status === 'coffee' || me?.status === 'lunch' ? pantryExitPrompt : null;
  const nearCall = isNearCall(callId);
  const currentCallKey = callId ? `${view.snapshot.map}:${callId}` : null;
  const optedOut = currentCallKey !== null && leftCallKey === currentCallKey;

  // O acesso só vale enquanto conectado ao servidor, online (não Ocupado), sem ter saído manualmente e na mesma chamada/sala.
  // Se a conexão WebSocket cair (ex.: túnel fechado) ou o usuário ficar Ocupado, desconecta do LiveKit na hora.
  const access =
    status === 'open' &&
    !isBusy &&
    !optedOut &&
    media &&
    media.zone === callId &&
    media.map === view.snapshot.map
      ? media
      : null;

  // Parou um instante numa zona ou perto de alguém: pede o acesso à chamada.
  // Se o servidor respondeu com outra chamada (alguém se mexeu), pede de novo.
  const accessOk = access !== null;
  useEffect(() => {
    if (!callId || isBusy || optedOut || status !== 'open' || accessOk) return;
    const timer = window.setTimeout(
      () => socketRef.current?.send({ type: 'media' }),
      ZONE_DWELL_MS,
    );
    return () => window.clearTimeout(timer);
  }, [callId, isBusy, optedOut, view.snapshot.map, status, accessOk, media]);

  const call = useCall({
    access,
    inCall: status === 'open' && !isBusy && !optedOut && callId !== null,
    unavailable:
      status === 'open' &&
      !isBusy &&
      !optedOut &&
      mediaUnavailable &&
      callId !== null,
    lockedByBusy: isBusy,
    snapshotRef,
  });

  const micPref = useMediaPrefs((state) => state.mic);
  const muteMicRef = useRef(call.muteMic);
  useEffect(() => {
    muteMicRef.current = call.muteMic;
  }, [call.muteMic]);

  const localSpeaking = Boolean(me && call.speakingIds.includes(me.id));
  const activityKey = `${me?.tx ?? 0}:${me?.ty ?? 0}:${me?.moving ? 1 : 0}:${localSpeaking ? 1 : 0}`;
  const micActive = micPref || call.mic;

  // Muta o microfone automaticamente após ~1 minuto parado (sem andar nem falar).
  useEffect(() => {
    if (!micActive || me?.moving || localSpeaking) return;
    const timer = window.setTimeout(() => {
      muteMicRef.current();
      setNotice('Microfone mutado automaticamente após 1 minuto parado.');
    }, IDLE_MIC_MUTE_MS);
    return () => window.clearTimeout(timer);
  }, [micActive, activityKey, me?.moving, localSpeaking, setNotice]);

  // Trata retorno do OAuth do Google Agenda (?calendar=google-connected / google-error).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const cal = params.get('calendar');
    if (cal !== 'google-connected' && cal !== 'google-error') return;
    params.delete('calendar');
    const clean = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', clean);
    const timer = window.setTimeout(() => {
      setCalendarOpen(true);
      setNotice(
        cal === 'google-connected'
          ? 'Google Agenda conectado com sucesso!'
          : 'Não foi possível conectar ao Google Agenda. Tente novamente.',
        cal === 'google-connected' ? 'success' : 'danger',
      );
    }, 0);
    return () => window.clearTimeout(timer);
  }, [setNotice]);

  const meetingAuto = useMeetingAutoStatus({
    token: session.token,
    serverId: activeServerId,
    userEmail: session.user.email,
    connected: status === 'open' && !displaced,
    currentStatus: me?.status,
    onAutoStatus: (next) => {
      send({ type: 'status', status: next });
      if (next === 'meeting') {
        setNotice('Status alterado automaticamente para "Em reunião".');
      }
    },
  });

  useEffect(() => {
    world.setActiveReservations(meetingAuto.activeReservations);
  }, [world, meetingAuto.activeReservations]);

  const handleStatusChange = (next: Status, isAutomatic = false) => {
    if (!isAutomatic) {
      meetingAuto.notifyManualStatusChange(next);
    }
    const prev = me?.status;
    setPantryExitPrompt(null);
    send({ type: 'status', status: next });
    if (next === 'coffee' || next === 'lunch') {
      // Tomando café ou Almoçando: fica indisponível (sai da chamada e silencia) e caminha até a copa/cafeteria.
      reachedPantryRef.current = meInPantry;
      setSpotlightKey(null);
      setMedia(null);
      call.setAudioOn(false);
      call.silenceLocal();
      world.goToPantry();
      setNotice(
        next === 'coffee'
          ? 'Indo para a copa tomar um café (você está indisponível para chamadas).'
          : 'Indo para a copa almoçar (você está indisponível para chamadas).',
      );
    } else if (next === 'busy') {
      reachedPantryRef.current = false;
      // Ocupado: sai da chamada imediatamente e pausa áudio, microfone, câmera e tela.
      setSpotlightKey(null);
      setMedia(null);
      call.setAudioOn(false);
      call.silenceLocal();
    } else if (next === 'away') {
      reachedPantryRef.current = false;
      // Ausente: muta microfone, desliga câmera e para tela, mas mantém os botões liberados.
      call.silenceLocal();
      if (isUnavailableStatus(prev)) call.setAudioOn(true);
    } else if (isUnavailableStatus(prev)) {
      reachedPantryRef.current = false;
      // Ficar online: desmuta somente o áudio e libera os demais controles.
      call.setAudioOn(true);
    }
  };
  const zoomIn = () => setZoom((z) => clampZoom(z * ZOOM_STEP));
  const zoomOut = () => setZoom((z) => clampZoom(z / ZOOM_STEP));
  useZoomKeys(zoomIn, zoomOut);
  const mapPanHandlerRef = useRef<
    ((screenDx: number, screenDy: number) => void) | null
  >(null);
  const tapWalkHandlerRef = useRef<
    ((clientX: number, clientY: number) => void) | null
  >(null);
  const handleMapPan = useCallback((screenDx: number, screenDy: number) => {
    mapPanHandlerRef.current?.(screenDx, screenDy);
    setWalkTarget(null);
  }, []);
  const handleTapWalk = useCallback(
    (point: Point) => {
      setWalkTarget(world.goToPoint(point));
    },
    [world],
  );
  const mapTouch = useZoomGestures(
    gameNode,
    zoom,
    setZoom,
    handleMapPan,
    (clientX, clientY) => tapWalkHandlerRef.current?.(clientX, clientY),
  );

  const sendConnected = (
    message: Parameters<typeof send>[0],
    offlineNotice: string,
  ): boolean => {
    if (status !== 'open') {
      setNotice(offlineNotice);
      return false;
    }
    send(message);
    return true;
  };

  const saveAppearance = (appearance: Appearance) => {
    if (
      !sendConnected(
        { type: 'appearance', appearance },
        'Sem conexão com o servidor para salvar a aparência.',
      )
    ) {
      return;
    }
    if (me) {
      world.apply(
        { type: 'appearance', id: me.id, appearance },
        performance.now(),
      );
    }
    setAvatarOpen(false);
  };

  const saveDeskConfig = (deskId: string, config: DeskInfo['config']) => {
    const info = desks[deskKey(map.id, deskId)];
    if (
      !sendConnected(
        { type: 'deskConfig', deskId, config },
        'Sem conexão com o servidor para salvar a mesa.',
      )
    ) {
      return false;
    }
    if (info) {
      useDeskStore.getState().upsert({ ...info, config });
    }
    return true;
  };

  const callName = callId
    ? (zoneName ?? (nearCall ? 'Conversa por perto' : null))
    : null;
  const inActiveCall =
    callId !== null && status === 'open' && !isBusy && !optedOut;
  const effectiveMeetExpanded =
    meetExpanded &&
    inActiveCall &&
    call.tiles.length > 0 &&
    (!isMobile || mobileTab === 'map');
  const leaveCurrentCall = () => {
    setLeftCallKey(currentCallKey);
    setSpotlightKey(null);
    setMeetExpanded(false);
    setMedia(null);
  };

  return (
    <div className={styles.container}>
      {isMobile ? (
        <MobileBottomNav
          activeTab={mobileTab}
          onSelectTab={persistMobileTab}
          serverName={
            servers.find((s) => s.id === activeServerId)?.name ??
            serverSettings.name
          }
          servers={servers}
          activeServerId={activeServerId}
          unreadByServer={unreadByServer}
          onSelectServer={handleSelectServer}
          onCreateOrJoinServer={() => setCreateServerOpen(true)}
          session={session}
          userTiers={activeUserTiers}
          status={me?.status ?? 'available'}
          appearance={me?.appearance}
          unread={notifyCounts.totalUnread}
          mentions={notifyCounts.totalMentions}
          online={onlinePeople}
          peopleMe={people.me}
          peopleOthers={people.others}
          peopleQuery={peopleQuery}
          onPeopleQuery={setPeopleQuery}
          onGoToDesk={goToDesk}
          onOpenDm={openDm}
          onNudge={(email) => sendNudge(email, 'people')}
          nudgeCooldowns={nudgeCooldowns}
          onOpenAccount={openAccount}
          onOpenCalendar={() => setCalendarOpen(true)}
          onOpenServerSettings={() => setServerSettingsOpen(true)}
          onExit={() => void endSession(session.token)}
          send={send}
          inActiveCall={
            callId !== null &&
            status === 'open' &&
            !isBusy &&
            !optedOut &&
            call.status === 'on'
          }
          callLabel={callName}
          micOn={call.mic}
          onToggleMic={call.toggleMic}
        />
      ) : (
        <WorkspaceSidebar
          serverName={
            servers.find((s) => s.id === activeServerId)?.name ??
            serverSettings.name
          }
          serverIcon={serverSettings.icon}
          servers={servers}
          activeServerId={activeServerId}
          unreadByServer={unreadByServer}
          onSelectServer={handleSelectServer}
          onReorderServers={reorderServers}
          session={session}
          userTiers={activeUserTiers}
          status={me?.status ?? 'available'}
          appearance={me?.appearance}
          wide={wide}
          open={panelOpen}
          tab={sidebarTab}
          channelUnread={channelUnread}
          channelMentions={channelMentions}
          dmUnread={dmUnread}
          dmMentions={dmMentions}
          online={onlinePeople}
          peopleMe={people.me}
          peopleOthers={people.others}
          peopleQuery={peopleQuery}
          onPeopleQuery={setPeopleQuery}
          onSelectTab={selectSidebarTab}
          onToggleOpen={() => persistSidebarOpen(!panelOpen)}
          onClose={() => persistSidebarOpen(false)}
          onGoToDesk={goToDesk}
          onOpenDm={openDm}
          onNudge={(email) => sendNudge(email, 'people')}
          nudgeCooldowns={nudgeCooldowns}
          accountOpen={accountOpen}
          onOpenAccount={openAccount}
          onOpenServerSettings={() => setServerSettingsOpen(true)}
          onOpenCreateServer={() => setCreateServerOpen(true)}
          onOpenGlobalFeedback={() => {
            setHelpInitialScope('all');
            setHelpOpen(true);
          }}
          calendarOpen={calendarOpen}
          hasActiveMeeting={meetingAuto.hasActiveMeeting}
          hasUnseenCalendarUpdate={hasUnseenCalendarUpdate}
          onOpenCalendar={() => setCalendarOpen(true)}
          onNotify={setNotice}
          send={send}
        />
      )}

      <main
        ref={setGameNode}
        className={styles.game}
        style={
          {
            '--hud-center-offset': compact
              ? '0px'
              : wide && panelOpen
                ? '203px'
                : '36px',
          } as CSSProperties
        }
        {...mapTouch}
      >
        <OfficeMap
          snapshot={view.snapshot}
          time={view.time}
          zoom={zoom}
          viewport={gameSize}
          speakingIds={call.speakingIds}
          onGoToArea={(areaId) =>
            world.goTo({ map: view.snapshot.map, areaId })
          }
          activeReservations={meetingAuto.activeReservations}
          people={allPeople}
          myEmail={myEmail}
          iHaveDesk={mine !== undefined}
          isAdmin={canManageDesks(activeUserTiers)}
          inCall={call.tiles.length > 0}
          previewDeskId={
            previewDesk && previewDesk.map === view.snapshot.map
              ? previewDesk.deskId
              : null
          }
          panHandlerRef={mapPanHandlerRef}
          tapWalkHandlerRef={tapWalkHandlerRef}
          onTapWalk={handleTapWalk}
          walkTarget={walkTarget}
          pendingDeskAction={pendingDeskAction}
          onAdoptDesk={(deskId) => {
            if (pendingDeskAction) return;
            setPendingDeskAction({ deskId, action: 'adopt' });
            if (
              !sendConnected(
                { type: 'deskAdopt', deskId },
                'Sem conexão com o servidor para adotar a mesa.',
              )
            ) {
              setPendingDeskAction(null);
            }
          }}
          onSitDesk={(deskId) => world.goTo({ map: view.snapshot.map, deskId })}
          onNudgeOwner={(email) => sendNudge(email, 'desk')}
          nudgeCooldowns={nudgeCooldowns}
          onMoveDesk={(deskId) => setMovingDeskId(deskId)}
          onToggleDeskLock={(deskId) => {
            if (pendingDeskAction) return;
            const info = desks[deskKey(map.id, deskId)];
            if (!info) return;
            setPendingDeskAction({ deskId, action: 'lock' });
            if (
              !saveDeskConfig(deskId, {
                ...info.config,
                locked: !info.config.locked,
              })
            ) {
              setPendingDeskAction(null);
            }
          }}
          onEditDesk={(deskId) => setEditingDeskId(deskId)}
          onReleaseDesk={(deskId) => {
            if (pendingDeskAction) return;
            setPendingDeskAction({ deskId, action: 'release' });
            if (
              !sendConnected(
                { type: 'deskRelease', deskId },
                'Sem conexão com o servidor para devolver a mesa.',
              )
            ) {
              setPendingDeskAction(null);
            }
          }}
          movingDeskId={
            movingDeskId && mine?.map === view.snapshot.map
              ? movingDeskId
              : null
          }
          onPlaceDesk={(col, row) => {
            if (!movingDeskId) return;
            if (
              sendConnected(
                { type: 'deskMove', deskId: movingDeskId, col, row },
                'Sem conexão com o servidor para mover a mesa.',
              )
            ) {
              setMovingDeskId(null);
            }
          }}
        />
        <CallTiles
          tiles={call.tiles}
          width={gameSize.width}
          compact={compact}
          spotlightKey={
            callId !== null && status === 'open' && !isBusy && !optedOut
              ? spotlightKey
              : null
          }
          onSpotlightChange={setSpotlightKey}
          meetExpanded={effectiveMeetExpanded}
          onMeetExpandedChange={(next) => {
            if (next) setSpotlightKey(null);
            setMeetExpanded(next);
          }}
          callTitle={callName}
          unreadCount={isMobile ? unread : !wide ? unread : 0}
          onSendReaction={(emoji) => {
            sendConnected(
              { type: 'callReaction', emoji },
              'Sem conexão com o servidor para reagir na chamada.',
            );
          }}
          activeMeeting={(() => {
            if (!callId || nearCall) return null;
            const res = findActiveSpaceReservation(
              calendarEvents,
              view.snapshot.map,
              callId,
              clockMs,
            );
            if (!res) return null;
            return {
              eventId: res.eventId,
              title: res.title,
              serverId: activeServerId,
              token: session.token,
              myEmail: session.user.email,
            };
          })()}
          onNotify={setNotice}
          onOpenChat={
            isMobile
              ? () => persistMobileTab('chat')
              : !wide
                ? () => {
                    persistSidebarTab('channels');
                    persistSidebarOpen(true);
                  }
                : undefined
          }
          meetControls={{
            audioOn: call.audioOn,
            mic: call.mic,
            cam: call.cam,
            screen: call.screen,
            audioBlocked: call.audioBlocked,
            error: call.error,
            unavailable: isBusy || call.status !== 'on',
            onToggleAudio: call.toggleAudio,
            onToggleMic: call.toggleMic,
            onToggleCam: call.toggleCam,
            onToggleScreen: call.toggleScreen,
            onStartAudio: call.startAudio,
            onLeaveCall: leaveCurrentCall,
          }}
        />

        {status !== 'open' ? (
          <div className={styles.topBar} role="status" aria-live="polite">
            <span className={styles.pill}>
              {status === 'closed' && offlineReload.active
                ? offlineReload.checking
                  ? `${STATUS_LABEL.closed} • Verificando conexão…`
                  : `${STATUS_LABEL.closed} • Recarregando em ${offlineReload.secondsLeft}s`
                : STATUS_LABEL[status]}
            </span>
            {status === 'closed' && offlineReload.active ? (
              <button
                type="button"
                className={styles.reconnectBtn}
                disabled={offlineReload.checking}
                onClick={() => {
                  void offlineReload.retryNow().then((reloaded) => {
                    if (!reloaded) {
                      setNotice(
                        'Servidor ainda indisponível. Tentando novamente em breve.',
                      );
                    }
                  });
                }}
              >
                Recarregar agora
              </button>
            ) : null}
          </div>
        ) : null}

        {!effectiveMeetExpanded &&
        movingDeskId &&
        mine?.map === view.snapshot.map ? (
          <div className={styles.moveBanner} role="status">
            <span className={styles.bannerText}>
              Clique no mapa para posicionar sua mesa (Esc para cancelar)
            </span>
            <button
              type="button"
              className={styles.moveCancel}
              onClick={() => setMovingDeskId(null)}
            >
              Cancelar
            </button>
          </div>
        ) : null}

        {!effectiveMeetExpanded && banner ? (
          <div
            className={`${styles.banner} ${
              bannerTone === 'success'
                ? styles.bannerSuccess
                : bannerTone === 'info'
                  ? styles.bannerInfo
                  : ''
            }`}
            role="status"
          >
            <span className={styles.bannerText}>{banner}</span>
          </div>
        ) : null}

        {!effectiveMeetExpanded ? (
          <>
            <ZoomControls
              canZoomIn={zoom < MAX_ZOOM}
              canZoomOut={zoom > MIN_ZOOM}
              onZoomIn={zoomIn}
              onZoomOut={zoomOut}
              belowMeetPill={isMobile && call.tiles.length > 0}
              onOpenHelp={() => {
                setHelpInitialScope('server');
                setHelpOpen(true);
              }}
            />

            <WelcomeGuide />

            {showJoystick ? (
              <div className={styles.joystick}>
                <Joystick
                  onChange={(direction) => {
                    touch.current = direction;
                  }}
                />
              </div>
            ) : null}
          </>
        ) : null}

        {effectiveMeetExpanded ? null : isMobile ? (
          <MobileCallBar
            me={me}
            call={call}
            hasDesk={mine !== undefined}
            onGoToMyDesk={() => mine && goToDesk(mine)}
            inCallZone={callId !== null && status === 'open' && !isBusy}
            optedOut={optedOut}
            onLeaveCall={leaveCurrentCall}
            onJoinCall={() => setLeftCallKey(null)}
            selfCamExpanded={
              callId !== null &&
              status === 'open' &&
              !isBusy &&
              !optedOut &&
              spotlightKey === 'self'
            }
            onToggleSelfCamExpand={() =>
              setSpotlightKey((prev) => (prev === 'self' ? null : 'self'))
            }
            onStatus={handleStatusChange}
            onEmote={(emote) => send({ type: 'emote', emote })}
          />
        ) : (
          <BottomBar
            me={me}
            call={call}
            hasDesk={mine !== undefined}
            onGoToMyDesk={() => mine && goToDesk(mine)}
            onHoverMyDesk={(hover) =>
              setPreviewDesk(hover && mine ? mine : null)
            }
            inCallZone={callId !== null && status === 'open' && !isBusy}
            optedOut={optedOut}
            onLeaveCall={leaveCurrentCall}
            onJoinCall={() => setLeftCallKey(null)}
            onExpandMeet={() => {
              setSpotlightKey(null);
              setMeetExpanded(true);
            }}
            selfCamExpanded={
              callId !== null &&
              status === 'open' &&
              !isBusy &&
              !optedOut &&
              spotlightKey === 'self'
            }
            onToggleSelfCamExpand={() =>
              setSpotlightKey((prev) => (prev === 'self' ? null : 'self'))
            }
            showMenuButton={!wide}
            unread={unread}
            mentions={mentions}
            onOpenSidebar={() => persistSidebarOpen(true)}
            onStatus={handleStatusChange}
            onEmote={(emote) => send({ type: 'emote', emote })}
            onAvatar={() => setAvatarOpen(true)}
            onAccount={openAccount}
          />
        )}
      </main>

      {editingDeskId && editingDeskInfo?.owner?.email === myEmail ? (
        <DeskEditor
          initial={editingDeskInfo.config}
          onSave={(config) => {
            if (saveDeskConfig(editingDeskId, config)) {
              setEditingDeskId(null);
            }
          }}
          onClose={() => setEditingDeskId(null)}
        />
      ) : null}

      {avatarOpen && me ? (
        <AvatarEditor
          initial={me.appearance}
          onSave={saveAppearance}
          onClose={() => setAvatarOpen(false)}
        />
      ) : null}

      {calendarOpen ? (
        <CalendarModal
          session={session}
          serverId={activeServerId}
          serverName={activeServerName}
          canManageAll={canConfigureActiveServer}
          people={allPeople}
          onGoToSpace={(targetMap, areaId) => {
            world.goTo({ map: targetMap, areaId });
            if (isMobile) persistMobileTab('map');
          }}
          onNotify={setNotice}
          onClose={() => setCalendarOpen(false)}
        />
      ) : null}

      {incomingNudge && !displaced ? (
        <NudgeAlertPopup
          nudge={incomingNudge}
          canUnlockDesk={Boolean(mine?.config.locked && mine.map === map.id)}
          onOpenChat={(email) => openDm(email)}
          onUnlockDesk={
            mine?.config.locked
              ? () => {
                  saveDeskConfig(mine.deskId, {
                    ...mine.config,
                    locked: false,
                  });
                  setNotice('Sua mesa foi desbloqueada.');
                }
              : undefined
          }
          onDismiss={() => setIncomingNudge(null)}
        />
      ) : null}

      {meetingAuto.activeReminder && !displaced ? (
        <MeetingReminderPopup
          reminder={meetingAuto.activeReminder}
          reminderMinutes={reminderMinutes}
          onChangeReminderMinutes={(minutes) =>
            useCalendarStore.getState().setReminderMinutes(minutes)
          }
          onGoAutomatically={(targetMap, areaId, spaceName) => {
            if (meetingAuto.activeReminder) {
              meetingAuto.dismissReminder(meetingAuto.activeReminder.key);
            }
            setCalendarOpen(false);
            if (isMobile) persistMobileTab('map');
            world.goTo({ map: targetMap, areaId });
            setNotice(`Levando seu personagem até ${spaceName}…`);
          }}
          onOpenCalendar={() => {
            if (meetingAuto.activeReminder) {
              meetingAuto.dismissReminder(meetingAuto.activeReminder.key);
            }
            setCalendarOpen(true);
          }}
          onIgnore={() => {
            if (meetingAuto.activeReminder) {
              meetingAuto.dismissReminder(meetingAuto.activeReminder.key);
            }
          }}
        />
      ) : null}

      {pendingInvites[0] && !displaced ? (
        <MeetingInvitePopup
          invite={pendingInvites[0]}
          desks={desks}
          stackedBelowReminder={Boolean(meetingAuto.activeReminder)}
          onRespond={async (eventId, choice) => {
            const res = await calendarApi.respondEvent(
              session.token,
              activeServerId,
              eventId,
              choice,
            );
            if (!res.ok) {
              setNotice(errorMessage(res.error), 'danger');
              return;
            }
            const store = useCalendarStore.getState();
            store.upsertEvent(res.data.event);
            store.dismissInvite(eventId);
            setNotice(
              choice === 'accepted'
                ? 'Presença confirmada na reunião!'
                : choice === 'maybe'
                  ? 'Resposta salva como "Talvez".'
                  : 'Convite de reunião recusado.',
              choice === 'declined' ? 'info' : 'success',
            );
          }}
          onOpenCalendar={() => setCalendarOpen(true)}
          onDismiss={() => {
            const first = pendingInvites[0];
            if (first) useCalendarStore.getState().dismissInvite(first.eventId);
          }}
        />
      ) : null}

      {accountOpen ? (
        <AccountModal
          session={session}
          status={me?.status ?? 'available'}
          appearance={me?.appearance}
          push={push}
          onStatus={handleStatusChange}
          onEditAvatar={() => setAvatarOpen(true)}
          onExit={() => void endSession(session.token)}
          onClose={() => setAccountOpen(false)}
        />
      ) : null}

      {serverSettingsOpen && canConfigureActiveServer ? (
        <ServerSettingsModal
          session={session}
          userTiers={activeUserTiers}
          onClose={() => setServerSettingsOpen(false)}
          onNotify={setNotice}
        />
      ) : null}

      {createServerOpen ? (
        <CreateServerModal
          token={session.token}
          canCreate={canCreateServer(
            effectiveTiersOf(
              session.user.tier ?? (session.user.admin ? 'admin' : 'member'),
              session.user.secondaryTiers,
            ),
          )}
          onJoinedOrCreated={(server, action) => {
            setSwitchingServer(true);
            useChatStore.getState().reset();
            useDeskStore.getState().reset();
            usePeopleStore.getState().reset();
            addServer(server);
            setNotice(
              action === 'create'
                ? `Servidor "${server.name}" criado!`
                : `Você entrou no servidor "${server.name}"!`,
            );
          }}
          onClose={() => setCreateServerOpen(false)}
        />
      ) : null}

      {helpOpen ? (
        <HelpFeedbackModal
          session={session}
          serverId={activeServerId}
          serverName={
            servers.find((s) => s.id === activeServerId)?.name ??
            serverSettings.name
          }
          serverTiers={activeUserTiers}
          initialScope={helpInitialScope}
          onClose={() => setHelpOpen(false)}
          onNotify={setNotice}
        />
      ) : null}

      {activePantryPrompt ? (
        <PantryExitPrompt
          kind={activePantryPrompt}
          onFinishBreak={() => {
            setPantryExitPrompt(null);
            handleStatusChange('available');
            setNotice('Você voltou a ficar Disponível.');
          }}
          onReturnToPantry={() => {
            setPantryExitPrompt(null);
            world.goToPantry();
          }}
        />
      ) : null}

      {displaced ? (
        <SessionDisplacedModal
          onTakeover={() => {
            setDisplaced(false);
            if (!socketRef.current?.send({ type: 'takeover' })) {
              setSocketReconnectNonce((n) => n + 1);
            }
          }}
          onLogout={() => void endSession(session.token)}
        />
      ) : null}

      {askVerifyEmail ? (
        <VerifyEmailPrompt
          token={session.token}
          email={session.user.email}
          onVerified={() => {
            setAskVerifyEmail(false);
            setNotice('E-mail verificado com sucesso!');
          }}
          onDismiss={() => setAskVerifyEmail(false)}
        />
      ) : askEmailPrefs ? (
        <EmailPrefsPrompt
          token={session.token}
          onDone={() => setAskEmailPrefs(false)}
        />
      ) : null}

      <PushSetupPrompt
        push={push}
        hidden={effectiveMeetExpanded}
        belowSelfShare={
          !isMobile &&
          call.tiles.some((tile) => tile.self && tile.kind === 'screen')
        }
        belowMobileCall={isMobile && call.tiles.length > 0}
      />
      <ChatMessageToastStack
        notices={chatToasts}
        onDismiss={(id) =>
          setChatToasts((current) =>
            current.filter((notice) => notice.id !== id),
          )
        }
        onOpen={(notice) => {
          setChatToasts((current) =>
            current.filter((item) => item.id !== notice.id),
          );
          openChatTarget(notice.serverId, notice.channelId);
        }}
      />

      {switchingServer ? (
        <div
          className={styles.serverSwitchOverlay}
          role="status"
          aria-live="polite"
        >
          <div className={styles.serverSwitchCard}>
            <div className={styles.serverSwitchSpinner} aria-hidden="true" />
            <span>Trocando de servidor…</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
