import { beforeEach, describe, expect, it } from 'vitest';

import type { CalendarEvent, GoogleCalendarEvent } from '@/shared/domain';

import { useCalendarStore } from './calendarStore';

const CONN = {
  configured: true,
  connected: true,
  googleEmail: 'ana@gmail.com',
  lastSyncedAt: 1000,
  lastError: null,
};

const makeEvent = (
  id: string,
  startsAt: number,
  endsAt: number,
): CalendarEvent => ({
  id,
  serverId: 'default',
  title: `Reunião ${id}`,
  description: '',
  startsAt,
  endsAt,
  map: 'lobby',
  areaId: 'sala-reuniao',
  spaceName: 'Sala de reunião (Recepção)',
  organizerEmail: 'ana@empresa.com',
  attendees: [],
  googleEventId: null,
  googleHtmlLink: null,
  status: 'active',
  createdAt: 1,
  updatedAt: 1,
});

const makeGoogle = (
  id: string,
  startsAt: number,
  endsAt: number,
): GoogleCalendarEvent => ({
  googleEventId: id,
  title: `Google ${id}`,
  description: '',
  startsAt,
  endsAt,
  allDay: false,
  meetLink: null,
  htmlLink: null,
  responseStatus: 'accepted',
});

beforeEach(() => {
  useCalendarStore.getState().reset();
});

describe('useCalendarStore', () => {
  it('mescla janelas distintas sem apagar eventos de outros dias quando o polling de hoje roda', () => {
    const store = useCalendarStore.getState();

    // 1. Modal carrega a semana toda (0..7000) com evento hoje (1000..2000) e sexta (5000..6000)
    store.mergeSnapshot({
      serverId: 'default',
      from: 0,
      to: 7000,
      events: [makeEvent('hoje', 1000, 2000), makeEvent('sexta', 5000, 6000)],
      googleEvents: [
        makeGoogle('g-hoje', 1500, 1800),
        makeGoogle('g-sexta', 5500, 5800),
      ],
      googleConnection: CONN,
    });
    expect(useCalendarStore.getState().events.map((e) => e.id)).toEqual([
      'hoje',
      'sexta',
    ]);

    // 2. Polling em segundo plano busca apenas a janela de hoje (500..2500)
    store.mergeSnapshot({
      serverId: 'default',
      from: 500,
      to: 2500,
      events: [makeEvent('hoje', 1000, 2000)],
      googleEvents: [makeGoogle('g-hoje', 1500, 1800)],
      googleConnection: CONN,
    });

    // Evento de sexta (nativo e Google) CONTINUA preservado!
    expect(useCalendarStore.getState().events.map((e) => e.id)).toEqual([
      'hoje',
      'sexta',
    ]);
    expect(
      useCalendarStore.getState().googleEvents.map((g) => g.googleEventId),
    ).toEqual(['g-hoje', 'g-sexta']);

    // 3. Se o evento de hoje for cancelado na janela (500..2500), ele sai mas sexta fica!
    store.mergeSnapshot({
      serverId: 'default',
      from: 500,
      to: 2500,
      events: [],
      googleEvents: [makeGoogle('g-hoje', 1500, 1800)],
      googleConnection: CONN,
    });
    expect(useCalendarStore.getState().events.map((e) => e.id)).toEqual([
      'sexta',
    ]);
  });

  it('atualiza otimisticamente com upsertEvent/removeEvent, alterna preferências e reseta ao trocar servidor', () => {
    const store = useCalendarStore.getState();
    store.hydrateForServer('srv-1');
    store.upsertEvent(makeEvent('ev-1', 1000, 2000));
    expect(useCalendarStore.getState().events).toHaveLength(1);

    store.removeEvent('ev-1');
    expect(useCalendarStore.getState().events).toHaveLength(0);

    store.setSnapshot({
      events: [],
      googleEvents: [makeGoogle('g-1', 1000, 2000)],
      googleConnection: CONN,
    });
    expect(useCalendarStore.getState().googleConnection.connected).toBe(true);

    // Ao desconectar Google, limpa googleEvents
    store.setGoogleConnection({ ...CONN, connected: false, googleEmail: null });
    expect(useCalendarStore.getState().googleEvents).toEqual([]);

    const prevRev = useCalendarStore.getState().revision;
    store.bumpRevision();
    expect(useCalendarStore.getState().revision).toBe(prevRev + 1);

    store.setAutoMeetingStatus(false);
    expect(useCalendarStore.getState().autoMeetingStatus).toBe(false);
    store.setAutoMeetingStatus(true);
    expect(useCalendarStore.getState().autoMeetingStatus).toBe(true);

    store.setReminderMinutes(5);
    expect(useCalendarStore.getState().reminderMinutes).toBe(5);
    store.setReminderMinutes(10);
    expect(useCalendarStore.getState().reminderMinutes).toBe(10);

    store.reset();
    expect(useCalendarStore.getState().hasLoaded).toBe(false);
    expect(useCalendarStore.getState().googleConnection.connected).toBe(false);
  });

  it('remove imediatamente evento cancelado via applyRemoteChange e sinaliza atualização não vista', () => {
    const storage = new Map<string, string>();
    const prevWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        localStorage: {
          getItem: (k: string) => storage.get(k) ?? null,
          setItem: (k: string, v: string) => storage.set(k, v),
          removeItem: (k: string) => storage.delete(k),
        },
      },
    });
    try {
      const store = useCalendarStore.getState();
      store.mergeSnapshot({
        serverId: 'srv-1',
        from: 0,
        to: 20_000,
        events: [
          makeEvent('ev-1', 5_000, 8_000),
          makeEvent('ev-2', 12_000, 15_000),
        ],
        googleEvents: [],
        googleConnection: CONN,
      });

      const revBefore = useCalendarStore.getState().revision;
      store.applyRemoteChange({
        action: 'cancelled',
        eventId: 'ev-1',
        title: 'Reunião 1',
        actorEmail: 'outro@empresa.com',
        myEmail: 'ana@empresa.com',
      });

      const state = useCalendarStore.getState();
      expect(state.events.map((e) => e.id)).toEqual(['ev-2']);
      expect(state.revision).toBe(revBefore + 1);
      expect(state.hasUnseenUpdate).toBe(true);
      expect(state.lastChange?.action).toBe('cancelled');
      expect(state.lastChange?.title).toBe('Reunião 1');

      // Persiste a remoção no localStorage para não voltar ao reabrir
      store.reset();
      store.hydrateForServer('srv-1');
      expect(useCalendarStore.getState().events.map((e) => e.id)).toEqual([
        'ev-2',
      ]);

      store.clearUnseenUpdate();
      expect(useCalendarStore.getState().hasUnseenUpdate).toBe(false);
    } finally {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: prevWindow,
      });
    }
  });
});
