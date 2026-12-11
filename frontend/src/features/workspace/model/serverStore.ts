import { create } from 'zustand';

import {
  DEFAULT_SERVER_SETTINGS,
  type ServerSettings,
  type WorkspaceServer,
} from '@/shared/domain';

export const ACTIVE_SERVER_STORAGE_KEY = 'ev.activeServerId';
export const SERVER_ORDER_STORAGE_KEY = 'ev.serverOrder';

export const readSavedServerOrder = (): string[] => {
  try {
    const raw = window.localStorage.getItem(SERVER_ORDER_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.filter((id): id is string => typeof id === 'string');
    }
  } catch {
    // ignore storage errors
  }
  return [];
};

const saveServerOrder = (orderedIds: string[]): void => {
  try {
    window.localStorage.setItem(
      SERVER_ORDER_STORAGE_KEY,
      JSON.stringify(orderedIds),
    );
  } catch {
    // ignore storage errors
  }
};

const applyServerOrder = (
  servers: WorkspaceServer[],
  orderedIds: string[],
): WorkspaceServer[] => {
  if (orderedIds.length === 0 || servers.length <= 1) return servers;
  const rank = new Map(orderedIds.map((id, idx) => [id, idx]));
  return [...servers].sort((a, b) => {
    const ra = rank.get(a.id);
    const rb = rank.get(b.id);
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return 0;
  });
};

export const readSavedActiveServerId = (): string => {
  try {
    const raw = window.localStorage.getItem(ACTIVE_SERVER_STORAGE_KEY)?.trim();
    if (raw) return raw;
  } catch {
    // ignore storage errors
  }
  return 'default';
};

const saveActiveServerId = (id: string): void => {
  try {
    window.localStorage.setItem(ACTIVE_SERVER_STORAGE_KEY, id);
  } catch {
    // ignore storage errors
  }
};

type ServerUnreadCounts = { unread: number; mentions: number };

type ServerState = {
  settings: ServerSettings;
  servers: WorkspaceServer[];
  activeServerId: string;
  unreadByServer: Record<string, ServerUnreadCounts>;
  setSettings: (settings: ServerSettings) => void;
  setServers: (servers: WorkspaceServer[]) => void;
  setServerUnread: (serverId: string, unread: number, mentions: number) => void;
  addServer: (server: WorkspaceServer) => void;
  updateServer: (
    id: string,
    patch: Partial<
      Pick<WorkspaceServer, 'name' | 'description' | 'icon' | 'accentColor'>
    >,
  ) => void;
  selectServer: (id: string) => void;
  reorderServers: (orderedIds: string[]) => void;
};

export const useServerStore = create<ServerState>((set) => ({
  settings: DEFAULT_SERVER_SETTINGS,
  servers: [],
  activeServerId: readSavedActiveServerId(),
  unreadByServer: {},
  setSettings: (settings) => set({ settings }),
  setServers: (rawServers) =>
    set((state) => {
      const servers = applyServerOrder(rawServers, readSavedServerOrder());
      const unreadByServer: Record<string, ServerUnreadCounts> = {
        ...state.unreadByServer,
      };
      for (const srv of servers) {
        if (srv.unread !== undefined || srv.mentions !== undefined) {
          unreadByServer[srv.id] = {
            unread: srv.unread ?? 0,
            mentions: srv.mentions ?? 0,
          };
        }
      }
      if (
        servers.length > 0 &&
        !servers.some((s) => s.id === state.activeServerId)
      ) {
        const fallback = servers[0]!.id;
        saveActiveServerId(fallback);
        return { servers, activeServerId: fallback, unreadByServer };
      }
      return { servers, unreadByServer };
    }),
  setServerUnread: (serverId, unread, mentions) =>
    set((state) => {
      const prev = state.unreadByServer[serverId];
      if (prev && prev.unread === unread && prev.mentions === mentions) {
        return state;
      }
      return {
        unreadByServer: {
          ...state.unreadByServer,
          [serverId]: { unread, mentions },
        },
      };
    }),
  addServer: (server) => {
    saveActiveServerId(server.id);
    set((state) => ({
      servers: state.servers.some((s) => s.id === server.id)
        ? state.servers
        : [...state.servers, server],
      activeServerId: server.id,
    }));
  },
  updateServer: (id, patch) => {
    set((state) => ({
      servers: state.servers.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  },
  selectServer: (activeServerId) => {
    saveActiveServerId(activeServerId);
    set({ activeServerId });
  },
  reorderServers: (orderedIds) => {
    saveServerOrder(orderedIds);
    set((state) => ({
      servers: applyServerOrder(state.servers, orderedIds),
    }));
  },
}));
