import { create } from 'zustand';

import {
  CalendarEventSchema,
  GoogleCalendarConnectionStatusSchema,
  GoogleCalendarEventSchema,
  intervalsOverlap,
  type CalendarEvent,
  type GoogleCalendarConnectionStatus,
  type GoogleCalendarEvent,
  type MapId,
  type MeetingChatMessage,
} from '@/shared/domain';
import { z } from 'zod';

import {
  readAutoMeetingStatusPref,
  saveAutoMeetingStatusPref,
} from './meetingAutoStatus';
import {
  readReminderMinutesPref,
  saveReminderMinutesPref,
  type MeetingReminderMinutes,
} from './meetingReminder';

const CACHE_KEY_PREFIX = 'ev.calendar.cache:';
const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const DEFAULT_GOOGLE_CONNECTION: GoogleCalendarConnectionStatus = {
  configured: false,
  connected: false,
  googleEmail: null,
  lastSyncedAt: null,
  lastError: null,
};

const PersistedCacheSchema = z.object({
  savedAt: z.number(),
  events: z.array(CalendarEventSchema),
  googleEvents: z.array(GoogleCalendarEventSchema),
  googleConnection: GoogleCalendarConnectionStatusSchema,
});

const readPersistedCache = (serverId: string) => {
  try {
    const raw = window.localStorage.getItem(`${CACHE_KEY_PREFIX}${serverId}`);
    if (!raw) return null;
    const parsed = PersistedCacheSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return null;
    if (Date.now() - parsed.data.savedAt > CACHE_MAX_AGE_MS) return null;
    return parsed.data;
  } catch {
    return null;
  }
};

const writePersistedCache = (
  serverId: string,
  payload: {
    events: CalendarEvent[];
    googleEvents: GoogleCalendarEvent[];
    googleConnection: GoogleCalendarConnectionStatus;
  },
) => {
  try {
    window.localStorage.setItem(
      `${CACHE_KEY_PREFIX}${serverId}`,
      JSON.stringify({
        savedAt: Date.now(),
        events: payload.events.slice(0, 300),
        googleEvents: payload.googleEvents.slice(0, 300),
        googleConnection: payload.googleConnection,
      }),
    );
  } catch {
    // ignore storage quota/availability errors
  }
};

const mergeByRange = <T extends { startsAt: number; endsAt: number }>(
  existing: readonly T[],
  incoming: readonly T[],
  from: number,
  to: number,
  getId: (item: T) => string,
): T[] => {
  const incomingIds = new Set(incoming.map(getId));
  const kept = existing.filter(
    (item) =>
      !incomingIds.has(getId(item)) &&
      !intervalsOverlap(item.startsAt, item.endsAt, from, to),
  );
  return [...kept, ...incoming].sort(
    (a, b) => a.startsAt - b.startsAt || getId(a).localeCompare(getId(b)),
  );
};

export type MergeSnapshotInput = {
  serverId: string;
  from: number;
  to: number;
  events: CalendarEvent[];
  googleEvents: GoogleCalendarEvent[];
  googleConnection: GoogleCalendarConnectionStatus;
};

export type CalendarLiveChange = {
  action: 'created' | 'updated' | 'cancelled' | 'synced' | 'rsvp';
  eventId?: string;
  title?: string;
  actorEmail?: string;
  at: number;
};

export type IncomingMeetingInvite = {
  eventId: string;
  title: string;
  organizerEmail: string;
  startsAt?: number;
  endsAt?: number;
  map: MapId | null;
  areaId: string | null;
  spaceName: string | null;
  receivedAt: number;
};

type RemoteChangeInput = Omit<CalendarLiveChange, 'at'> & {
  myEmail?: string;
};

type CalendarState = {
  cachedServerId: string | null;
  hasLoaded: boolean;
  events: CalendarEvent[];
  googleEvents: GoogleCalendarEvent[];
  googleConnection: GoogleCalendarConnectionStatus;
  /** Incrementado a cada `calendarChanged` do WebSocket para disparar refresh em tempo real. */
  revision: number;
  /** Última alteração recebida em tempo real para feedback visual na agenda. */
  lastChange: CalendarLiveChange | null;
  /** Indica se houve alteração na agenda feita por outra pessoa desde a última abertura. */
  hasUnseenUpdate: boolean;
  /** Convites de reunião recém-recebidos aguardando resposta imediata em popup. */
  pendingInvites: IncomingMeetingInvite[];
  /** Mensagens de chat persistidas por reunião (`eventId`), atualizadas em tempo real. */
  meetingChatByEvent: Record<
    string,
    {
      retentionDays: number;
      expiresAt: number | null;
      messages: MeetingChatMessage[];
    }
  >;
  autoMeetingStatus: boolean;
  reminderMinutes: MeetingReminderMinutes;
  /** Restaura instantaneamente o cache salvo no navegador ao abrir/trocar de servidor. */
  hydrateForServer: (serverId: string) => void;
  /** Mescla apenas a janela [from, to) sem apagar eventos já carregados de outros dias/semanas. */
  mergeSnapshot: (input: MergeSnapshotInput) => void;
  setSnapshot: (snapshot: {
    events: CalendarEvent[];
    googleEvents: GoogleCalendarEvent[];
    googleConnection: GoogleCalendarConnectionStatus;
  }) => void;
  upsertEvent: (event: CalendarEvent) => void;
  removeEvent: (eventId: string) => void;
  setMeetingChatSnapshot: (
    eventId: string,
    payload: {
      retentionDays: number;
      expiresAt: number | null;
      messages: MeetingChatMessage[];
    },
  ) => void;
  upsertMeetingChatMessage: (message: MeetingChatMessage) => void;
  setGoogleConnection: (conn: GoogleCalendarConnectionStatus) => void;
  bumpRevision: () => void;
  applyRemoteChange: (change: RemoteChangeInput) => void;
  pushInvite: (invite: IncomingMeetingInvite) => void;
  dismissInvite: (eventId: string) => void;
  clearUnseenUpdate: () => void;
  setAutoMeetingStatus: (enabled: boolean) => void;
  setReminderMinutes: (minutes: MeetingReminderMinutes) => void;
  reset: () => void;
};

export const useCalendarStore = create<CalendarState>((set) => ({
  cachedServerId: null,
  hasLoaded: false,
  events: [],
  googleEvents: [],
  googleConnection: DEFAULT_GOOGLE_CONNECTION,
  revision: 0,
  lastChange: null,
  hasUnseenUpdate: false,
  pendingInvites: [],
  meetingChatByEvent: {},
  autoMeetingStatus: readAutoMeetingStatusPref(),
  reminderMinutes: readReminderMinutesPref(),

  hydrateForServer: (serverId) =>
    set((state) => {
      if (state.cachedServerId === serverId && state.hasLoaded) return state;
      const persisted = readPersistedCache(serverId);
      if (persisted) {
        return {
          cachedServerId: serverId,
          hasLoaded: true,
          events: persisted.events,
          googleEvents: persisted.googleEvents,
          googleConnection: persisted.googleConnection,
        };
      }
      if (state.cachedServerId === serverId) return state;
      return {
        cachedServerId: serverId,
        hasLoaded: false,
        events: [],
        googleEvents: [],
        googleConnection: DEFAULT_GOOGLE_CONNECTION,
      };
    }),

  mergeSnapshot: ({
    serverId,
    from,
    to,
    events,
    googleEvents,
    googleConnection,
  }) =>
    set((state) => {
      const sameServer = state.cachedServerId === serverId;
      const nextEvents = sameServer
        ? mergeByRange(
            state.events,
            events,
            from,
            to,
            (e) => e.occurrenceKey ?? `${e.id}:${e.startsAt}`,
          )
        : [...events].sort(
            (a, b) => a.startsAt - b.startsAt || a.id.localeCompare(b.id),
          );
      const nextGoogleEvents = !googleConnection.connected
        ? []
        : sameServer
          ? mergeByRange(
              state.googleEvents,
              googleEvents,
              from,
              to,
              (g) => g.googleEventId,
            )
          : [...googleEvents].sort(
              (a, b) =>
                a.startsAt - b.startsAt ||
                a.googleEventId.localeCompare(b.googleEventId),
            );

      writePersistedCache(serverId, {
        events: nextEvents,
        googleEvents: nextGoogleEvents,
        googleConnection,
      });

      return {
        cachedServerId: serverId,
        hasLoaded: true,
        events: nextEvents,
        googleEvents: nextGoogleEvents,
        googleConnection,
      };
    }),

  setSnapshot: ({ events, googleEvents, googleConnection }) =>
    set({ hasLoaded: true, events, googleEvents, googleConnection }),

  upsertEvent: (event) =>
    set((state) => {
      const nextEvents = [
        ...state.events.filter((item) => item.id !== event.id),
        event,
      ].sort((a, b) => a.startsAt - b.startsAt || a.id.localeCompare(b.id));
      if (state.cachedServerId) {
        writePersistedCache(state.cachedServerId, {
          events: nextEvents,
          googleEvents: state.googleEvents,
          googleConnection: state.googleConnection,
        });
      }
      return { events: nextEvents, hasLoaded: true };
    }),

  removeEvent: (eventId) =>
    set((state) => {
      const nextEvents = state.events.filter((item) => item.id !== eventId);
      if (state.cachedServerId) {
        writePersistedCache(state.cachedServerId, {
          events: nextEvents,
          googleEvents: state.googleEvents,
          googleConnection: state.googleConnection,
        });
      }
      return { events: nextEvents };
    }),

  setMeetingChatSnapshot: (eventId, payload) =>
    set((state) => ({
      meetingChatByEvent: {
        ...state.meetingChatByEvent,
        [eventId]: payload,
      },
    })),

  upsertMeetingChatMessage: (message) =>
    set((state) => {
      const current = state.meetingChatByEvent[message.eventId];
      const existing = current?.messages ?? [];
      const idx = existing.findIndex((m) => m.id === message.id);
      const nextMsgs =
        idx >= 0
          ? existing.map((m, i) => (i === idx ? message : m))
          : [...existing, message].sort((a, b) => a.createdAt - b.createdAt);
      return {
        meetingChatByEvent: {
          ...state.meetingChatByEvent,
          [message.eventId]: {
            retentionDays: current?.retentionDays ?? 30,
            expiresAt: Math.max(current?.expiresAt ?? 0, message.expiresAt),
            messages: nextMsgs,
          },
        },
      };
    }),

  setGoogleConnection: (googleConnection) =>
    set((state) => ({
      googleConnection,
      googleEvents: googleConnection.connected ? state.googleEvents : [],
    })),

  bumpRevision: () => set((state) => ({ revision: state.revision + 1 })),

  applyRemoteChange: (change) =>
    set((state) => {
      const nextEvents =
        change.action === 'cancelled' && change.eventId
          ? state.events.filter((item) => item.id !== change.eventId)
          : state.events;
      if (
        change.action === 'cancelled' &&
        change.eventId &&
        state.cachedServerId &&
        nextEvents.length !== state.events.length
      ) {
        writePersistedCache(state.cachedServerId, {
          events: nextEvents,
          googleEvents: state.googleEvents,
          googleConnection: state.googleConnection,
        });
      }
      const isFromOther =
        change.action !== 'synced' &&
        (!change.actorEmail ||
          !change.myEmail ||
          change.actorEmail.toLowerCase() !== change.myEmail.toLowerCase());
      return {
        events: nextEvents,
        pendingInvites:
          change.action === 'cancelled' && change.eventId
            ? state.pendingInvites.filter((i) => i.eventId !== change.eventId)
            : state.pendingInvites,
        revision: state.revision + 1,
        lastChange:
          change.action === 'synced'
            ? state.lastChange
            : {
                action: change.action,
                ...(change.eventId ? { eventId: change.eventId } : {}),
                ...(change.title ? { title: change.title } : {}),
                ...(change.actorEmail ? { actorEmail: change.actorEmail } : {}),
                at: Date.now(),
              },
        hasUnseenUpdate: state.hasUnseenUpdate || isFromOther,
      };
    }),

  pushInvite: (invite) =>
    set((state) => ({
      pendingInvites: [
        ...state.pendingInvites.filter((i) => i.eventId !== invite.eventId),
        invite,
      ],
    })),

  dismissInvite: (eventId) =>
    set((state) => ({
      pendingInvites: state.pendingInvites.filter((i) => i.eventId !== eventId),
    })),

  clearUnseenUpdate: () => set({ hasUnseenUpdate: false }),

  setAutoMeetingStatus: (enabled) => {
    saveAutoMeetingStatusPref(enabled);
    set({ autoMeetingStatus: enabled });
  },

  setReminderMinutes: (minutes) => {
    saveReminderMinutesPref(minutes);
    set({ reminderMinutes: minutes });
  },

  reset: () =>
    set({
      cachedServerId: null,
      hasLoaded: false,
      events: [],
      googleEvents: [],
      googleConnection: DEFAULT_GOOGLE_CONNECTION,
      lastChange: null,
      hasUnseenUpdate: false,
      pendingInvites: [],
    }),
}));
