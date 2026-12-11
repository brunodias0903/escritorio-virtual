import { describe, expect, it, vi } from 'vitest';
import {
  HttpGoogleCalendarClient,
  mapRawGoogleEvent,
} from './google-calendar.client.js';

const CONFIG = {
  clientId: 'client-id-123',
  clientSecret: 'client-secret-456',
  redirectUri: 'https://app.test/api/calendar/google/callback',
};

const jsonRes = (body: unknown, status = 200): Response =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  }) as unknown as Response;

describe('mapRawGoogleEvent', () => {
  it('mapeia evento com link Google Meet e ignora cancelados ou inválidos', () => {
    expect(
      mapRawGoogleEvent({
        id: 'g1',
        summary: 'Daily',
        description: 'Alinhamento',
        hangoutLink: 'https://meet.google.com/abc-defg-hij',
        htmlLink: 'https://calendar.google.com/event?eid=1',
        start: { dateTime: '2026-12-10T14:00:00Z' },
        end: { dateTime: '2026-12-10T14:30:00Z' },
        attendees: [{ self: true, responseStatus: 'tentative' }],
      }),
    ).toEqual({
      googleEventId: 'g1',
      title: 'Daily',
      description: 'Alinhamento',
      startsAt: Date.parse('2026-12-10T14:00:00Z'),
      endsAt: Date.parse('2026-12-10T14:30:00Z'),
      allDay: false,
      meetLink: 'https://meet.google.com/abc-defg-hij',
      htmlLink: 'https://calendar.google.com/event?eid=1',
      responseStatus: 'tentative',
    });

    const allDay = mapRawGoogleEvent({
      id: 'g2',
      start: { date: '2026-12-11' },
      end: { date: '2026-12-12' },
      conferenceData: {
        entryPoints: [
          { entryPointType: 'video', uri: 'https://meet.google.com/xyz' },
        ],
      },
    });
    expect(allDay?.allDay).toBe(true);
    expect(allDay?.title).toBe('(Sem título)');
    expect(allDay?.meetLink).toBe('https://meet.google.com/xyz');

    expect(mapRawGoogleEvent({ id: 'g3', status: 'cancelled' })).toBeNull();
    expect(mapRawGoogleEvent({ id: 'g4' })).toBeNull();
  });
});

describe('HttpGoogleCalendarClient', () => {
  it('monta URL OAuth e executa fluxo completo de tokens, listagem e espelhamento', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonRes({
          access_token: 'acc-1',
          refresh_token: 'ref-1',
          expires_in: 3600,
          scope: 'cal',
        }),
      )
      .mockResolvedValueOnce(jsonRes({ email: 'Ana@Gmail.com ' }))
      .mockResolvedValueOnce(
        jsonRes({
          access_token: 'acc-2',
          expires_in: 3600,
        }),
      )
      .mockResolvedValueOnce(
        jsonRes({
          items: [
            {
              id: 'ev-1',
              summary: 'Meet externo',
              start: { dateTime: '2026-12-10T15:00:00Z' },
              end: { dateTime: '2026-12-10T16:00:00Z' },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        jsonRes({ id: 'created-1', htmlLink: 'https://cal/1' }),
      )
      .mockResolvedValueOnce(
        jsonRes({ id: 'created-1', htmlLink: 'https://cal/1-upd' }),
      )
      .mockResolvedValueOnce(jsonRes({}, 404))
      .mockResolvedValueOnce(jsonRes({}, 200));

    const client = new HttpGoogleCalendarClient(CONFIG, { fetchFn });

    const authUrl = client.buildAuthUrl('signed-state', {
      loginHint: 'bruno.dias@executive.com.br',
    });
    expect(authUrl).toContain('accounts.google.com');
    expect(authUrl).toContain('state=signed-state');
    expect(authUrl).toContain('login_hint=bruno.dias%40executive.com.br');
    expect(authUrl).toContain('userinfo.profile');

    const exchanged = await client.exchangeCode('auth-code');
    expect(exchanged).toEqual({
      accessToken: 'acc-1',
      refreshToken: 'ref-1',
      expiresInSec: 3600,
      scope: 'cal',
    });

    expect(await client.fetchUserEmail('acc-1')).toBe('ana@gmail.com');

    const refreshed = await client.refreshAccessToken('ref-1');
    expect(refreshed.accessToken).toBe('acc-2');
    expect(refreshed.refreshToken).toBe('ref-1');

    const listed = await client.listEvents('acc-2', 1000, 2000);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.googleEventId).toBe('ev-1');

    const created = await client.createEvent('acc-2', {
      title: 'Sync',
      description: '',
      startsAt: 1000,
      endsAt: 2000,
      location: 'Sala de reunião',
      attendees: ['bob@empresa.com'],
    });
    expect(created).toEqual({ id: 'created-1', htmlLink: 'https://cal/1' });

    const updated = await client.updateEvent('acc-2', 'created-1', {
      title: 'Sync 2',
      description: 'desc',
      startsAt: 1000,
      endsAt: 2000,
      location: null,
      attendees: [],
    });
    expect(updated.htmlLink).toBe('https://cal/1-upd');

    await expect(
      client.deleteEvent('acc-2', 'created-1'),
    ).resolves.toBeUndefined();
    await expect(client.revokeToken('ref-1')).resolves.toBeUndefined();
  });

  it('retorna perfil completo do Google Workspace (nome, sobrenome e domínio hd)', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonRes({
        email: 'Bruno.Dias@Executive.com.br ',
        name: 'Bruno Dias',
        given_name: 'Bruno',
        family_name: 'Dias',
        hd: 'executive.com.br',
      }),
    );
    const client = new HttpGoogleCalendarClient(CONFIG, { fetchFn });
    expect(await client.fetchUserProfile('acc-1')).toEqual({
      email: 'bruno.dias@executive.com.br',
      name: 'Bruno Dias',
      givenName: 'Bruno',
      familyName: 'Dias',
      hd: 'executive.com.br',
    });
  });

  it('propaga erros HTTP do Google de forma explícita', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonRes({}, 502));
    const client = new HttpGoogleCalendarClient(CONFIG, { fetchFn });
    await expect(client.exchangeCode('bad')).rejects.toThrow(
      'google_token_exchange_502',
    );
    await expect(client.listEvents('tok', 1, 2)).rejects.toThrow(
      'google_list_events_502',
    );
    await expect(client.deleteEvent('tok', 'id')).rejects.toThrow(
      'google_delete_event_502',
    );
  });
});
