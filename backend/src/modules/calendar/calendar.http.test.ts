import { describe, expect, it, vi } from 'vitest';
import {
  MemoryCalendarRepository,
  MemoryLocalAccountRepository,
  MemoryRateLimiter,
  MemoryRevocations,
} from '../../infra/persistence/memory/index.js';
import { parseAccountAccess } from '../../shared/domain/index.js';
import { AuthService } from '../auth/auth.service.js';
import { handleCalendarRoutes } from './calendar.http.js';
import { CalendarService } from './calendar.service.js';
import type { GoogleCalendarClient } from './google-calendar.client.js';

const SECRET = 'segredo-http-calendario-com-mais-de-32-caracteres';

const setup = async (withGoogle = false) => {
  const auth = new AuthService({
    accounts: new MemoryLocalAccountRepository(),
    secret: SECRET,
    adminEmails: ['admin@empresa.com'],
    access: parseAccountAccess('empresa.com', ''),
    loginLimiter: new MemoryRateLimiter(10, 60_000),
    revocations: new MemoryRevocations(),
    codes: null,
  });
  const reg = await auth.register(
    {
      email: 'ana@empresa.com',
      fullName: 'Ana Silva',
      nickname: 'ana',
      role: 'Dev',
      password: 'Password123!',
      acceptedTerms: true,
    },
    '127.0.0.1',
  );
  if (!reg.ok) throw new Error('register failed');

  const googleClient: GoogleCalendarClient | null = withGoogle
    ? {
        buildAuthUrl: (state) => `https://google.test/oauth?state=${state}`,
        exchangeCode: vi.fn(async () => ({
          accessToken: 'acc',
          refreshToken: 'ref',
          expiresInSec: 3600,
          scope: 'cal',
        })),
        refreshAccessToken: vi.fn(),
        fetchUserEmail: vi.fn(async () => 'ana@gmail.com'),
        listEvents: vi.fn(async () => []),
        createEvent: vi.fn(),
        updateEvent: vi.fn(),
        deleteEvent: vi.fn(),
        revokeToken: vi.fn(async () => {}),
      }
    : null;

  const calendar = new CalendarService({
    repo: new MemoryCalendarRepository(),
    googleClient,
    tokenSecret: SECRET,
    appUrl: 'https://app.test',
  });

  return { auth, calendar, token: reg.value.token };
};

describe('handleCalendarRoutes', () => {
  it('ignora rotas fora de /api/calendar e exige autenticação nas rotas privadas', async () => {
    const { auth, calendar } = await setup();
    expect(
      await handleCalendarRoutes(auth, calendar, {
        method: 'GET',
        path: '/api/server',
        authorization: undefined,
        body: undefined,
        ip: '127.0.0.1',
      }),
    ).toBeNull();

    const spaces = await handleCalendarRoutes(auth, calendar, {
      method: 'GET',
      path: '/api/calendar/spaces',
      authorization: undefined,
      body: undefined,
      ip: '127.0.0.1',
    });
    expect(spaces?.status).toBe(200);

    const unauth = await handleCalendarRoutes(auth, calendar, {
      method: 'GET',
      path: '/api/calendar/events',
      authorization: undefined,
      body: undefined,
      ip: '127.0.0.1',
    });
    expect(unauth?.status).toBe(401);
  });

  it('executa CRUD de eventos, disponibilidade e callback OAuth com redirect 302', async () => {
    const { auth, calendar, token } = await setup(true);
    const authorization = `Bearer ${token}`;

    const badPayload = await handleCalendarRoutes(auth, calendar, {
      method: 'POST',
      path: '/api/calendar/events',
      authorization,
      body: { title: 'Ruim', startsAt: 2000, endsAt: 1000 },
      ip: '127.0.0.1',
    });
    expect(badPayload?.status).toBe(400);

    const created = await handleCalendarRoutes(auth, calendar, {
      method: 'POST',
      path: '/api/calendar/events',
      authorization,
      body: {
        title: 'Sprint Planning',
        startsAt: 10_000_000,
        endsAt: 13_600_000,
        map: 'lobby',
        areaId: 'sala-reuniao',
      },
      ip: '127.0.0.1',
    });
    expect(created?.status).toBe(201);
    const eventId = (created?.body as { event: { id: string } }).event.id;

    const avail = await handleCalendarRoutes(auth, calendar, {
      method: 'GET',
      path: '/api/calendar/availability',
      query: new URLSearchParams({
        from: '10000000',
        to: '13600000',
      }),
      authorization,
      body: undefined,
      ip: '127.0.0.1',
    });
    expect(avail?.status).toBe(200);

    const updated = await handleCalendarRoutes(auth, calendar, {
      method: 'PATCH',
      path: `/api/calendar/events/${eventId}`,
      authorization,
      body: { title: 'Sprint Planning v2' },
      ip: '127.0.0.1',
    });
    expect(updated?.status).toBe(200);

    const deleted = await handleCalendarRoutes(auth, calendar, {
      method: 'DELETE',
      path: `/api/calendar/events/${eventId}`,
      authorization,
      body: undefined,
      ip: '127.0.0.1',
    });
    expect(deleted?.status).toBe(200);

    const authUrl = await handleCalendarRoutes(auth, calendar, {
      method: 'GET',
      path: '/api/calendar/google/auth-url',
      authorization,
      body: undefined,
      ip: '127.0.0.1',
    });
    expect(authUrl?.status).toBe(200);
    const state = new URL(
      (authUrl?.body as { url: string }).url,
    ).searchParams.get('state')!;

    const callback = await handleCalendarRoutes(auth, calendar, {
      method: 'GET',
      path: '/api/calendar/google/callback',
      query: new URLSearchParams({ code: 'abc', state }),
      authorization: undefined,
      body: undefined,
      ip: '127.0.0.1',
    });
    expect(callback?.status).toBe(302);
    expect(callback?.redirectTo).toBe(
      'https://app.test/?calendar=google-connected',
    );

    const disconnected = await handleCalendarRoutes(auth, calendar, {
      method: 'DELETE',
      path: '/api/calendar/google/connection',
      authorization,
      body: undefined,
      ip: '127.0.0.1',
    });
    expect(disconnected?.status).toBe(200);
  });

  it('cobre listagem GET, sync manual, 405 method_not_allowed e 404 not_found', async () => {
    const { auth, calendar, token } = await setup(true);
    const authorization = `Bearer ${token}`;

    const listed = await handleCalendarRoutes(auth, calendar, {
      method: 'GET',
      path: '/api/calendar/events',
      query: new URLSearchParams({ from: '1000', to: '5000' }),
      authorization,
      body: undefined,
      ip: '127.0.0.1',
    });
    expect(listed?.status).toBe(200);

    const syncNotConnected = await handleCalendarRoutes(auth, calendar, {
      method: 'POST',
      path: '/api/calendar/google/sync',
      authorization,
      body: undefined,
      ip: '127.0.0.1',
    });
    expect(syncNotConnected?.status).toBe(404);

    const badPatch = await handleCalendarRoutes(auth, calendar, {
      method: 'PATCH',
      path: '/api/calendar/events/ev-1',
      authorization,
      body: { map: 'lobby', areaId: null },
      ip: '127.0.0.1',
    });
    expect(badPatch?.status).toBe(400);

    for (const req of [
      { method: 'POST', path: '/api/calendar/spaces' },
      { method: 'POST', path: '/api/calendar/google/callback' },
      { method: 'POST', path: '/api/calendar/availability' },
      { method: 'DELETE', path: '/api/calendar/events' },
      { method: 'GET', path: '/api/calendar/events/ev-1' },
      { method: 'POST', path: '/api/calendar/google/auth-url' },
      { method: 'GET', path: '/api/calendar/google/sync' },
      { method: 'GET', path: '/api/calendar/google/connection' },
    ]) {
      const res = await handleCalendarRoutes(auth, calendar, {
        ...req,
        authorization,
        body: undefined,
        ip: '127.0.0.1',
      });
      expect(res?.status).toBe(405);
    }

    const notFound = await handleCalendarRoutes(auth, calendar, {
      method: 'GET',
      path: '/api/calendar/desconhecido',
      authorization,
      body: undefined,
      ip: '127.0.0.1',
    });
    expect(notFound?.status).toBe(404);
  });

  it('cobre rota POST /api/calendar/events/:id/rsvp com sucesso, 400 e 405', async () => {
    const { auth, calendar, token } = await setup(false);
    const brunoReg = await auth.register(
      {
        email: 'bruno@empresa.com',
        fullName: 'Bruno Dias',
        nickname: 'bruno',
        role: 'Dev',
        password: 'Password123!',
        acceptedTerms: true,
      },
      '127.0.0.1',
    );
    if (!brunoReg.ok) throw new Error('register bruno failed');
    const anaAuth = `Bearer ${token}`;
    const brunoAuth = `Bearer ${brunoReg.value.token}`;

    const created = await handleCalendarRoutes(auth, calendar, {
      method: 'POST',
      path: '/api/calendar/events',
      authorization: anaAuth,
      body: {
        title: 'Daily',
        startsAt: 10_000_000,
        endsAt: 11_800_000,
        attendees: ['bruno@empresa.com'],
      },
      ip: '127.0.0.1',
    });
    expect(created?.status).toBe(201);
    const eventId = (created?.body as { event: { id: string } }).event.id;

    const wrongMethod = await handleCalendarRoutes(auth, calendar, {
      method: 'GET',
      path: `/api/calendar/events/${eventId}/rsvp`,
      authorization: brunoAuth,
      body: undefined,
      ip: '127.0.0.1',
    });
    expect(wrongMethod?.status).toBe(405);

    const invalidBody = await handleCalendarRoutes(auth, calendar, {
      method: 'POST',
      path: `/api/calendar/events/${eventId}/rsvp`,
      authorization: brunoAuth,
      body: { status: 'invalido' },
      ip: '127.0.0.1',
    });
    expect(invalidBody?.status).toBe(400);

    const accepted = await handleCalendarRoutes(auth, calendar, {
      method: 'POST',
      path: `/api/calendar/events/${eventId}/rsvp`,
      authorization: brunoAuth,
      body: { status: 'accepted' },
      ip: '127.0.0.1',
    });
    expect(accepted?.status).toBe(200);
  });
});
