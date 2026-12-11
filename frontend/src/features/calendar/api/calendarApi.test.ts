import { afterEach, describe, expect, it, vi } from 'vitest';

import { createCalendarApi } from './calendarApi';

const mockJson = (body: unknown, status = 200) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  }) as unknown as Response;

const SAMPLE_EVENT = {
  id: 'ev-1',
  serverId: 'default',
  title: 'Daily',
  description: '',
  startsAt: 1000,
  endsAt: 2000,
  map: 'lobby' as const,
  areaId: 'sala-reuniao',
  spaceName: 'Sala de reunião (Recepção)',
  organizerEmail: 'ana@empresa.com',
  attendees: ['bob@empresa.com'],
  googleEventId: null,
  googleHtmlLink: null,
  status: 'active' as const,
  createdAt: 500,
  updatedAt: 500,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createCalendarApi', () => {
  it('executa todas as chamadas REST do calendário e Google Agenda', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(mockJson({ spaces: [] }))
      .mockResolvedValueOnce(mockJson({ from: 1000, to: 2000, spaces: [] }))
      .mockResolvedValueOnce(
        mockJson({
          events: [SAMPLE_EVENT],
          googleEvents: [],
          googleConnection: {
            configured: true,
            connected: false,
            googleEmail: null,
            lastSyncedAt: null,
            lastError: null,
          },
        }),
      )
      .mockResolvedValueOnce(mockJson({ event: SAMPLE_EVENT }, 201))
      .mockResolvedValueOnce(mockJson({ event: SAMPLE_EVENT }, 200))
      .mockResolvedValueOnce(mockJson({ event: SAMPLE_EVENT }, 200))
      .mockResolvedValueOnce(mockJson({ url: 'https://google.test/auth' }))
      .mockResolvedValueOnce(
        mockJson({
          synced: true,
          count: 2,
          googleConnection: {
            configured: true,
            connected: true,
            googleEmail: 'ana@gmail.com',
            lastSyncedAt: 1234,
            lastError: null,
          },
        }),
      )
      .mockResolvedValueOnce(mockJson({ disconnected: true }));

    vi.stubGlobal('fetch', fetchMock);
    const api = createCalendarApi({ baseUrl: 'https://api.test' });

    expect((await api.listSpaces()).ok).toBe(true);
    expect(
      (await api.getAvailability('tok', 'default', 1000, 2000, 'ev-0')).ok,
    ).toBe(true);
    expect((await api.listEvents('tok', 'default', 1000, 2000)).ok).toBe(true);
    expect(
      (
        await api.createEvent('tok', 'default', {
          title: 'Daily',
          description: '',
          startsAt: 1000,
          endsAt: 2000,
          map: 'lobby',
          areaId: 'sala-reuniao',
          attendees: [],
          syncToGoogle: false,
        })
      ).ok,
    ).toBe(true);
    expect(
      (await api.updateEvent('tok', 'default', 'ev-1', { title: 'Daily 2' }))
        .ok,
    ).toBe(true);
    expect((await api.cancelEvent('tok', 'default', 'ev-1')).ok).toBe(true);
    expect((await api.getGoogleAuthUrl('tok', 'default')).ok).toBe(true);
    expect((await api.syncGoogle('tok')).ok).toBe(true);
    expect((await api.disconnectGoogle('tok')).ok).toBe(true);
  });

  it('suporta listagem, envio e reação no chat de reunião', async () => {
    const sampleMsg = {
      id: 'm1',
      eventId: 'ev-1',
      serverId: 'default',
      authorEmail: 'ana@empresa.com',
      authorName: 'Ana',
      text: 'Oi',
      gifUrl: null,
      gifTitle: null,
      reactions: [{ emoji: '👍', users: ['ana@empresa.com'] }],
      createdAt: 1000,
      expiresAt: 2000,
    };
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        mockJson({
          eventId: 'ev-1',
          retentionDays: 30,
          expiresAt: 2000,
          messages: [sampleMsg],
        }),
      )
      .mockResolvedValueOnce(
        mockJson({ message: sampleMsg, retentionDays: 30 }, 201),
      )
      .mockResolvedValueOnce(mockJson({ message: sampleMsg }, 200));
    vi.stubGlobal('fetch', fetchMock);
    const api = createCalendarApi({ baseUrl: 'https://api.test' });

    expect((await api.listMeetingMessages('tok', 'default', 'ev-1')).ok).toBe(
      true,
    );
    expect(
      (await api.sendMeetingMessage('tok', 'default', 'ev-1', { text: 'Oi' }))
        .ok,
    ).toBe(true);
    expect(
      (await api.reactMeetingMessage('tok', 'default', 'ev-1', 'm1', '👍')).ok,
    ).toBe(true);
  });

  it('retorna erro estruturado em respostas 409, payload inválido e erro de rede', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(mockJson({ error: 'space_unavailable' }, 409))
      .mockResolvedValueOnce(mockJson({ inesperado: true }, 200))
      .mockRejectedValueOnce(new TypeError('offline'));

    vi.stubGlobal('fetch', fetchMock);
    const api = createCalendarApi({ baseUrl: 'https://api.test' });

    expect(await api.listSpaces()).toEqual({
      ok: false,
      error: 'space_unavailable',
    });
    expect(await api.listSpaces()).toEqual({
      ok: false,
      error: 'server_error',
    });
    expect(await api.listSpaces()).toEqual({
      ok: false,
      error: 'network',
    });
  });
});
