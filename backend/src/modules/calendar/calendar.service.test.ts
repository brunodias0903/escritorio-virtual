import { join } from 'node:path';
import { newDb } from 'pg-mem';
import { describe, expect, it, vi } from 'vitest';
import { loadMigrations, runMigrations } from '../../infra/database/migrate.js';
import type { SqlClient } from '../../infra/database/sql-client.js';
import {
  MemoryCalendarRepository,
  MemoryServerRepository,
} from '../../infra/persistence/memory/index.js';
import { PgCalendarRepository } from '../../infra/persistence/postgres/index.js';
import type { SessionClaims } from '../auth/token.js';
import type { CalendarRepository } from './calendar.repository.js';
import {
  CalendarService,
  GOOGLE_AUTO_SYNC_TTL_MS,
  GOOGLE_MANUAL_SYNC_COOLDOWN_MS,
} from './calendar.service.js';
import type { GoogleCalendarClient } from './google-calendar.client.js';

const MIGRATIONS_DIR = join(process.cwd(), 'migrations');
const SECRET = 'segredo-teste-calendario-com-mais-de-32-caracteres';

const claimsOf = (email: string, admin = false): SessionClaims => ({
  email,
  name: email.split('@')[0]!,
  nickname: email.split('@')[0]!,
  role: admin ? 'Admin' : 'Dev',
  admin,
  kind: 'company',
  jti: 'jti-1',
  exp: Math.floor(Date.now() / 1000) + 3600,
});

const makePgRepo = async (): Promise<CalendarRepository> => {
  const db = newDb();
  const { Pool } = db.adapters.createPg();
  const pool = new Pool() as unknown as SqlClient & {
    connect: () => Promise<SqlClient & { release: () => void }>;
  };
  await runMigrations(pool, loadMigrations(MIGRATIONS_DIR), { lock: false });
  await pool.query(
    `INSERT INTO servers (id, name, owner_email, created_at)
     VALUES ('srv-b', 'Equipe B', 'ana@empresa.com', 1)
     ON CONFLICT (id) DO NOTHING`,
  );
  return new PgCalendarRepository(pool);
};

const makeMockGoogle = (): GoogleCalendarClient => ({
  buildAuthUrl: vi.fn((state) => `https://google.test/auth?state=${state}`),
  exchangeCode: vi.fn(async () => ({
    accessToken: 'g-access-1',
    refreshToken: 'g-refresh-1',
    expiresInSec: 3600,
    scope: 'calendar',
  })),
  refreshAccessToken: vi.fn(async () => ({
    accessToken: 'g-access-2',
    refreshToken: 'g-refresh-1',
    expiresInSec: 3600,
    scope: 'calendar',
  })),
  fetchUserEmail: vi.fn(async () => 'ana@gmail.com'),
  listEvents: vi.fn(async () => [
    {
      googleEventId: 'g-meet-1',
      title: 'Reunião no Meet',
      description: 'Cliente externo',
      startsAt: 10_000_000,
      endsAt: 13_600_000,
      allDay: false,
      meetLink: 'https://meet.google.com/aaa-bbbb-ccc',
      htmlLink: 'https://calendar.google.com/ev/1',
      responseStatus: 'accepted',
    },
  ]),
  createEvent: vi.fn(async () => ({
    id: 'g-mirrored-1',
    htmlLink: 'https://calendar.google.com/ev/m1',
  })),
  updateEvent: vi.fn(async () => ({
    id: 'g-mirrored-1',
    htmlLink: 'https://calendar.google.com/ev/m1-upd',
  })),
  deleteEvent: vi.fn(async () => {}),
  revokeToken: vi.fn(async () => {}),
});

const repoFactories: Array<[string, () => Promise<CalendarRepository>]> = [
  ['memória', async () => new MemoryCalendarRepository()],
  ['postgres (pg-mem)', makePgRepo],
];

for (const [label, createRepo] of repoFactories) {
  describe(`CalendarService (${label})`, () => {
    it('lista 12 espaços reserváveis, previne conflito na mesma sala/mesa e permite horários encostados', async () => {
      const repo = await createRepo();
      const changed: string[] = [];
      const service = new CalendarService({
        repo,
        googleClient: null,
        tokenSecret: SECRET,
        onCalendarChanged: (notice) => changed.push(notice.serverId),
      });

      const spaces = service.listSpaces();
      expect(spaces).toHaveLength(12);
      expect(spaces.some((s) => s.areaId === 'sala-reuniao')).toBe(true);
      expect(spaces.some((s) => s.areaId === 'reuniao-4-1')).toBe(true);
      expect(spaces.some((s) => s.areaId === 'mesa-1')).toBe(false);

      const ana = claimsOf('ana@empresa.com');
      const bob = claimsOf('bob@empresa.com');

      const first = await service.createEvent(ana, 'default', {
        title: 'Design Review',
        description: 'Revisão',
        startsAt: 10_000_000,
        endsAt: 13_600_000,
        map: 'lobby',
        areaId: 'reuniao-4-1',
        attendees: ['bob@empresa.com'],
        syncToGoogle: false,
      });
      expect(first.ok).toBe(true);
      expect(changed).toEqual(['default']);

      // Conflito sobreposto na mesma mesa -> 409 space_unavailable
      const conflict = await service.createEvent(bob, 'default', {
        title: 'Conflitante',
        description: '',
        startsAt: 11_800_000,
        endsAt: 15_400_000,
        map: 'lobby',
        areaId: 'reuniao-4-1',
        attendees: [],
        syncToGoogle: false,
      });
      expect(conflict).toEqual({
        ok: false,
        status: 409,
        error: 'space_unavailable',
      });

      // Disponibilidade mostra a mesa ocupada e as demais livres
      const avail = await service.getAvailability(
        bob,
        'default',
        11_800_000,
        15_400_000,
      );
      expect(avail.ok).toBe(true);
      if (avail.ok) {
        const booked = avail.value.spaces.find(
          (s) => s.map === 'lobby' && s.areaId === 'reuniao-4-1',
        );
        expect(booked?.available).toBe(false);
        expect(booked?.conflicts).toHaveLength(1);
        const freeSpaces = avail.value.spaces.filter((s) => s.available);
        expect(freeSpaces).toHaveLength(11);
      }

      // Horário encostado (começa exatamente quando a primeira termina) -> permitido!
      const backToBack = await service.createEvent(bob, 'default', {
        title: 'Próxima',
        description: '',
        startsAt: 13_600_000,
        endsAt: 15_400_000,
        map: 'lobby',
        areaId: 'reuniao-4-1',
        attendees: [],
        syncToGoogle: false,
      });
      expect(backToBack.ok).toBe(true);

      // Reunião sem sala vinculada no mesmo horário -> permitida!
      const spaceless = await service.createEvent(bob, 'default', {
        title: 'Call livre',
        description: '',
        startsAt: 10_000_000,
        endsAt: 13_600_000,
        map: null,
        areaId: null,
        attendees: [],
        syncToGoogle: false,
      });
      expect(spaceless.ok).toBe(true);

      // Mesmo horário e mesma mesa em OUTRO servidor -> permitido e isolado!
      const otherServer = await service.createEvent(ana, 'srv-b', {
        title: 'Outro servidor',
        description: '',
        startsAt: 10_000_000,
        endsAt: 13_600_000,
        map: 'lobby',
        areaId: 'reuniao-4-1',
        attendees: [],
        syncToGoogle: false,
      });
      expect(otherServer.ok).toBe(true);

      // Permissões: bob não pode editar/cancelar evento da ana, mas admin pode
      if (first.ok) {
        const forbidden = await service.cancelEvent(
          bob,
          'default',
          first.value.event.id,
        );
        expect(forbidden).toEqual({
          ok: false,
          status: 403,
          error: 'forbidden',
        });

        const admin = claimsOf('adm@empresa.com', true);
        const updated = await service.updateEvent(
          admin,
          'default',
          first.value.event.id,
          { title: 'Design Review Atualizado' },
        );
        expect(updated.ok).toBe(true);
        if (updated.ok) {
          expect(updated.value.event.title).toBe('Design Review Atualizado');
        }

        const cancelled = await service.cancelEvent(
          ana,
          'default',
          first.value.event.id,
        );
        expect(cancelled.ok).toBe(true);
      }
    });

    it('vincula Google Agenda, exibe eventos do Meet sem bloquear salas e isola falhas da Google API', async () => {
      const repo = await createRepo();
      const google = makeMockGoogle();
      let clock = 9_000_000;
      const service = new CalendarService({
        repo,
        googleClient: google,
        tokenSecret: SECRET,
        appUrl: 'https://escritorio.test',
        now: () => clock,
      });

      const ana = claimsOf('ana@empresa.com');
      const authUrlRes = await service.getGoogleAuthUrl(ana, 'default');
      expect(authUrlRes.ok).toBe(true);
      if (!authUrlRes.ok) return;

      const state = new URL(authUrlRes.value.url).searchParams.get('state');
      const cb = await service.handleGoogleCallback('code-ok', state);
      expect(cb.redirectTo).toBe(
        'https://escritorio.test/?calendar=google-connected',
      );

      // Lista eventos: traz evento do Google Meet no intervalo 10_000_000..13_600_000
      const listed = await service.listEvents(
        ana,
        'default',
        9_000_000,
        20_000_000,
      );
      expect(listed.ok).toBe(true);
      if (listed.ok) {
        expect(listed.value.googleConnection.connected).toBe(true);
        expect(listed.value.googleConnection.googleEmail).toBe('ana@gmail.com');
        expect(listed.value.googleEvents).toHaveLength(1);
        expect(listed.value.googleEvents[0]?.meetLink).toContain('meet.google');
      }

      // Evento do Google Meet no mesmo horário NÃO bloqueia reserva da sala no sistema!
      const booked = await service.createEvent(ana, 'default', {
        title: 'Reunião interna',
        description: '',
        startsAt: 10_000_000,
        endsAt: 13_600_000,
        map: 'lobby',
        areaId: 'sala-reuniao',
        attendees: [],
        syncToGoogle: true,
      });
      expect(booked.ok).toBe(true);
      if (booked.ok) {
        expect(booked.value.event.googleEventId).toBe('g-mirrored-1');
      }

      // Sync manual imediato respeita cooldown
      const tooFast = await service.syncGoogleNow(ana);
      expect(tooFast).toEqual({
        ok: false,
        status: 429,
        error: 'google_sync_cooldown',
      });

      // Após cooldown, se a Google API falhar, não derruba o servidor e mantém eventos nativos
      clock += GOOGLE_MANUAL_SYNC_COOLDOWN_MS + 1000;
      vi.mocked(google.listEvents).mockRejectedValueOnce(new Error('timeout'));
      const failedSync = await service.syncGoogleNow(ana);
      expect(failedSync.ok).toBe(true);
      if (failedSync.ok) {
        expect(failedSync.value.synced).toBe(false);
        expect(failedSync.value.googleConnection.lastError).toBe('timeout');
      }

      // Após TTL + expiração do token, devolve cache sem travar e renova access_token em segundo plano
      clock += GOOGLE_AUTO_SYNC_TTL_MS + 4_000_000;
      const afterRefresh = await service.listEvents(
        ana,
        'default',
        9_000_000,
        20_000_000,
      );
      expect(afterRefresh.ok).toBe(true);
      await vi.waitFor(() => {
        expect(google.refreshAccessToken).toHaveBeenCalled();
      });

      // Desconectar remove conexão e limpa cache
      const disc = await service.disconnectGoogle(ana);
      expect(disc.ok).toBe(true);
      const afterDisc = await service.listEvents(
        ana,
        'default',
        9_000_000,
        20_000_000,
      );
      expect(afterDisc.ok).toBe(true);
      if (afterDisc.ok) {
        expect(afterDisc.value.googleConnection.connected).toBe(false);
        expect(afterDisc.value.googleEvents).toEqual([]);
      }
    });
  });
}

describe('CalendarService — validações de acesso e membro de servidor', () => {
  it('bloqueia acesso a servidor privado para quem não é membro e valida janela máxima', async () => {
    const servers = new MemoryServerRepository();
    await servers.create(
      {
        id: 'priv-1',
        name: 'Privado',
        description: '',
        accentColor: '#5b6cff',
        visibility: 'invite',
        planTier: 'free',
        maxMembers: 20,
        maxPendingInvites: 10,
        ownerEmail: 'ana@empresa.com',
        createdAt: 1,
      },
      'ana@empresa.com',
    );
    const service = new CalendarService({
      repo: new MemoryCalendarRepository(),
      servers,
      googleClient: null,
      tokenSecret: SECRET,
    });

    const outsider = claimsOf('intruso@empresa.com');
    expect(await service.listEvents(outsider, 'priv-1', 1000, 2000)).toEqual({
      ok: false,
      status: 403,
      error: 'forbidden',
    });

    const ana = claimsOf('ana@empresa.com');
    expect(
      await service.listEvents(
        ana,
        'priv-1',
        1000,
        1000 + 70 * 24 * 60 * 60 * 1000,
      ),
    ).toEqual({ ok: false, status: 400, error: 'range_too_large' });

    expect(await service.getGoogleAuthUrl(ana, 'default')).toEqual({
      ok: false,
      status: 503,
      error: 'google_not_configured',
    });

    expect(await service.syncGoogleNow(ana)).toEqual({
      ok: false,
      status: 503,
      error: 'google_not_configured',
    });

    expect(await service.handleGoogleCallback(null, null)).toEqual({
      redirectTo: '/?calendar=google-error',
    });
  });

  it('trata avisos não bloqueantes quando espelhamento Google falha no create/update/cancel e callback inválido', async () => {
    const repo = new MemoryCalendarRepository();
    const google = makeMockGoogle();
    const service = new CalendarService({
      repo,
      googleClient: google,
      tokenSecret: SECRET,
      appUrl: 'https://escritorio.test',
    });
    const ana = claimsOf('ana@empresa.com');

    // Callback com state inválido
    expect(await service.handleGoogleCallback('code', 'invalid.state')).toEqual(
      {
        redirectTo: 'https://escritorio.test/?calendar=google-error',
      },
    );

    // Conecta normalmente
    const authUrl = await service.getGoogleAuthUrl(ana, 'default');
    if (!authUrl.ok) throw new Error('expected authUrl');
    const state = new URL(authUrl.value.url).searchParams.get('state');
    await service.handleGoogleCallback('code', state);

    // Espelhamento falha ao criar -> evento nativo continua salvo com warning
    vi.mocked(google.createEvent).mockRejectedValueOnce(new Error('quota'));
    const created = await service.createEvent(ana, 'default', {
      title: 'Reunião resiliente',
      description: '',
      startsAt: 10_000_000,
      endsAt: 13_600_000,
      map: 'lobby',
      areaId: 'sala-reuniao',
      attendees: [],
      syncToGoogle: true,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.value.googleSyncWarning).toBeTruthy();

    // Update espelhando com sucesso e depois cancelando com falha no Google
    const updated = await service.updateEvent(
      ana,
      'default',
      created.value.event.id,
      { title: 'Reunião atualizada', syncToGoogle: true },
    );
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      expect(updated.value.event.googleEventId).toBe('g-mirrored-1');
    }

    vi.mocked(google.updateEvent).mockRejectedValueOnce(new Error('500'));
    const updatedFail = await service.updateEvent(
      ana,
      'default',
      created.value.event.id,
      { title: 'Reunião v3' },
    );
    expect(updatedFail.ok).toBe(true);
    if (updatedFail.ok) {
      expect(updatedFail.value.googleSyncWarning).toBeTruthy();
    }

    vi.mocked(google.deleteEvent).mockRejectedValueOnce(new Error('500'));
    const cancelled = await service.cancelEvent(
      ana,
      'default',
      created.value.event.id,
    );
    expect(cancelled.ok).toBe(true);
    if (cancelled.ok) {
      expect(cancelled.value.googleSyncWarning).toBeTruthy();
    }

    // Validações de erro (espaço inexistente, evento inexistente, intervalo inválido)
    expect(
      await service.createEvent(ana, 'default', {
        title: 'Espaço inválido',
        description: '',
        startsAt: 10_000_000,
        endsAt: 13_600_000,
        map: 'lobby',
        areaId: 'mesa-1',
        attendees: [],
        syncToGoogle: false,
      }),
    ).toEqual({ ok: false, status: 400, error: 'invalid_space' });

    expect(
      await service.updateEvent(ana, 'default', 'inexistente', { title: 'x' }),
    ).toEqual({ ok: false, status: 404, error: 'not_found' });

    expect(await service.cancelEvent(ana, 'default', 'inexistente')).toEqual({
      ok: false,
      status: 404,
      error: 'not_found',
    });

    expect(await service.getAvailability(ana, 'default', 5000, 1000)).toEqual({
      ok: false,
      status: 400,
      error: 'invalid_time_range',
    });
  });

  it('devolve cache do Google imediatamente (stale-while-revalidate) e notifica após sync em segundo plano', async () => {
    let clock = 1_000_000;
    const repo = new MemoryCalendarRepository();
    const google = makeMockGoogle();
    const onUserCalendarSynced = vi.fn();
    const service = new CalendarService({
      repo,
      googleClient: google,
      tokenSecret: SECRET,
      appUrl: 'https://escritorio.test',
      now: () => clock,
      onUserCalendarSynced,
    });
    const ana = claimsOf('ana@empresa.com');

    // Conecta Google e faz a primeira carga (popula cache com 1 evento)
    const authUrl = await service.getGoogleAuthUrl(ana, 'default');
    if (!authUrl.ok) throw new Error('expected authUrl');
    const state = new URL(authUrl.value.url).searchParams.get('state');
    await service.handleGoogleCallback('code', state);

    const initial = await service.listEvents(
      ana,
      'default',
      9_000_000,
      20_000_000,
    );
    expect(initial.ok).toBe(true);
    if (!initial.ok) return;
    expect(initial.value.googleEvents).toHaveLength(1);

    // Expira TTL do sync automático e deixa o próximo listEvents do Google pendente
    clock += GOOGLE_AUTO_SYNC_TTL_MS + 1000;
    let resolveSlowGoogle!: (
      value: Awaited<ReturnType<typeof google.listEvents>>,
    ) => void;
    vi.mocked(google.listEvents).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSlowGoogle = resolve;
        }),
    );

    // listEvents deve resolver imediatamente com os eventos já cacheados, sem aguardar a Google API
    const fast = await service.listEvents(
      ana,
      'default',
      9_000_000,
      20_000_000,
    );
    expect(fast.ok).toBe(true);
    if (fast.ok) {
      expect(fast.value.googleEvents).toHaveLength(1);
      expect(fast.value.googleEvents[0]?.title).toBe('Reunião no Meet');
    }
    expect(onUserCalendarSynced).not.toHaveBeenCalled();

    // Quando a sincronização em segundo plano termina, atualiza cache e dispara callback
    resolveSlowGoogle([
      {
        googleEventId: 'g-2',
        title: 'Reunião atualizada',
        description: '',
        startsAt: 11_000_000,
        endsAt: 12_000_000,
        allDay: false,
        meetLink: 'https://meet.google.com/xyz-123',
        htmlLink: null,
        responseStatus: 'accepted',
      },
    ]);

    await vi.waitFor(() => {
      expect(onUserCalendarSynced).toHaveBeenCalledWith(
        'ana@empresa.com',
        'default',
      );
    });

    const afterBg = await service.listEvents(
      ana,
      'default',
      9_000_000,
      20_000_000,
    );
    expect(afterBg.ok).toBe(true);
    if (afterBg.ok) {
      expect(afterBg.value.googleEvents).toHaveLength(1);
      expect(afterBg.value.googleEvents[0]?.title).toBe('Reunião atualizada');
    }
  });

  it('emite notificações ricas de alteração, atualiza cache de reserva ativa e re-sincroniza Google dos envolvidos ao cancelar', async () => {
    const now = 10_000_000;
    const repo = new MemoryCalendarRepository();
    const google = makeMockGoogle();
    const onCalendarChanged = vi.fn();
    const onUserCalendarSynced = vi.fn();
    const service = new CalendarService({
      repo,
      googleClient: google,
      tokenSecret: SECRET,
      appUrl: 'https://escritorio.test',
      now: () => now,
      onCalendarChanged,
      onUserCalendarSynced,
    });
    const ana = claimsOf('ana@empresa.com');
    const bruno = claimsOf('bruno@empresa.com');

    // Conecta Google para Ana e Bruno
    for (const user of [ana, bruno]) {
      const authUrl = await service.getGoogleAuthUrl(user, 'default');
      if (!authUrl.ok) throw new Error('expected authUrl');
      const state = new URL(authUrl.value.url).searchParams.get('state');
      await service.handleGoogleCallback('code', state);
    }

    // Cria reunião acontecendo AGORA na sala-reuniao com Bruno convidado
    const created = await service.createEvent(ana, 'default', {
      title: 'Alinhamento urgente',
      description: '',
      startsAt: now - 5 * 60 * 1000,
      endsAt: now + 25 * 60 * 1000,
      map: 'lobby',
      areaId: 'sala-reuniao',
      attendees: ['bruno@empresa.com'],
      syncToGoogle: true,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    // Cache síncrono já sabe que sala-reuniao está reservada agora
    const active = service.getActiveSpaceReservation(
      'default',
      'lobby',
      'sala-reuniao',
      now,
    );
    expect(active).toMatchObject({
      eventId: created.value.event.id,
      title: 'Alinhamento urgente',
      organizerEmail: 'ana@empresa.com',
      attendees: ['bruno@empresa.com'],
    });
    expect(onCalendarChanged).toHaveBeenLastCalledWith(
      expect.objectContaining({
        serverId: 'default',
        action: 'created',
        eventId: created.value.event.id,
        title: 'Alinhamento urgente',
        actorEmail: 'ana@empresa.com',
        affectedEmails: ['ana@empresa.com', 'bruno@empresa.com'],
      }),
    );

    // Ao cancelar, reserva ativa é limpa imediatamente e ambos envolvidos recebem sync + evento cancelled
    onUserCalendarSynced.mockClear();
    const cancelled = await service.cancelEvent(
      ana,
      'default',
      created.value.event.id,
    );
    expect(cancelled.ok).toBe(true);
    expect(
      service.getActiveSpaceReservation(
        'default',
        'lobby',
        'sala-reuniao',
        now,
      ),
    ).toBeNull();
    expect(onCalendarChanged).toHaveBeenLastCalledWith(
      expect.objectContaining({
        action: 'cancelled',
        eventId: created.value.event.id,
        affectedEmails: ['ana@empresa.com', 'bruno@empresa.com'],
      }),
    );

    await vi.waitFor(() => {
      expect(onUserCalendarSynced).toHaveBeenCalledWith(
        'bruno@empresa.com',
        'default',
      );
    });
  });

  it('delega callback OAuth purpose=auth e persiste conexão Google obtida no cadastro', async () => {
    const repo = new MemoryCalendarRepository();
    const google = makeMockGoogle();
    const onGoogleAuthCallback = vi.fn().mockResolvedValue({
      redirectTo: 'https://escritorio.test/#googleRegister=tok',
    });
    const service = new CalendarService({
      repo,
      googleClient: google,
      tokenSecret: SECRET,
      appUrl: 'https://escritorio.test',
      onGoogleAuthCallback,
    });

    const { signOAuthState } = await import('./token-crypto.js');
    const authState = signOAuthState(
      { email: '', serverId: 'default', purpose: 'auth' },
      SECRET,
    );

    const delegated = await service.handleGoogleCallback(
      'google-code-123',
      authState,
    );
    expect(delegated.redirectTo).toBe(
      'https://escritorio.test/#googleRegister=tok',
    );
    expect(onGoogleAuthCallback).toHaveBeenCalledWith('google-code-123');

    const missingCode = await service.handleGoogleCallback(null, authState);
    expect(missingCode.redirectTo).toBe(
      'https://escritorio.test/#googleAuthError=google_auth_failed',
    );

    const saved = await service.saveGoogleConnectionFromOAuth(
      'bruno.dias@executive.com.br',
      {
        googleEmail: 'bruno.dias@executive.com.br',
        accessToken: 'acc-reg',
        refreshToken: 'ref-reg',
        expiresAt: Date.now() + 3_600_000,
        scope: 'calendar.events',
      },
    );
    expect(saved).toBe(true);
    const conn = await repo.getGoogleConnection('bruno.dias@executive.com.br');
    expect(conn?.googleEmail).toBe('bruno.dias@executive.com.br');

    // Sem refreshToken em conta sem conexão prévia retorna false
    const skipped = await service.saveGoogleConnectionFromOAuth(
      'outro@executive.com.br',
      {
        googleEmail: 'outro@executive.com.br',
        accessToken: 'acc-2',
        refreshToken: null,
        expiresAt: Date.now() + 3_600_000,
        scope: 'calendar.events',
      },
    );
    expect(skipped).toBe(false);
  });

  it('envia convite por e-mail com anexo .ics e permite convidado responder e alterar RSVP', async () => {
    const repo = new MemoryCalendarRepository();
    const sentMails: Array<{
      to: string;
      subject: string;
      icalEvent?: { method: string; content: string };
    }> = [];
    const onCalendarChanged = vi.fn();
    const service = new CalendarService({
      repo,
      mailer: {
        send: async (mail) => {
          sentMails.push(mail);
        },
      },
      googleClient: null,
      tokenSecret: SECRET,
      appUrl: 'https://escritorio.test',
      onCalendarChanged,
    });

    const ana = claimsOf('ana@empresa.com');
    const bruno = claimsOf('bruno@empresa.com');
    const start = Date.now() + 3_600_000;
    const end = start + 1_800_000;

    const firstSpace = service.listSpaces()[0]!;
    const created = await service.createEvent(ana, 'default', {
      title: 'Revisão de Design',
      description: 'Validar protótipo Liquid Glass',
      startsAt: start,
      endsAt: end,
      map: firstSpace.map,
      areaId: firstSpace.areaId,
      attendees: ['bruno@empresa.com'],
      syncToGoogle: false,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    await vi.waitFor(() => {
      expect(sentMails).toHaveLength(1);
    });
    expect(sentMails[0]?.to).toBe('bruno@empresa.com');
    expect(sentMails[0]?.icalEvent?.method).toBe('REQUEST');
    expect(sentMails[0]?.icalEvent?.content).toContain(
      'LOCATION:Escritório Virtual —',
    );
    expect(onCalendarChanged).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'created',
        newInvitees: ['bruno@empresa.com'],
      }),
    );

    const accepted = await service.respondToEvent(
      bruno,
      'default',
      created.value.event.id,
      'accepted',
    );
    expect(accepted.ok).toBe(true);
    if (accepted.ok) {
      expect(accepted.value.event.attendeeStatuses?.['bruno@empresa.com']).toBe(
        'accepted',
      );
    }

    const declined = await service.respondToEvent(
      bruno,
      'default',
      created.value.event.id,
      'declined',
    );
    expect(declined.ok).toBe(true);
    if (declined.ok) {
      expect(declined.value.event.attendeeStatuses?.['bruno@empresa.com']).toBe(
        'declined',
      );
    }

    // Não convidado não pode responder RSVP; evento inexistente retorna 404
    const caio = claimsOf('caio@empresa.com');
    const forbiddenRsvp = await service.respondToEvent(
      caio,
      'default',
      created.value.event.id,
      'accepted',
    );
    expect(forbiddenRsvp).toEqual({
      ok: false,
      status: 403,
      error: 'forbidden',
    });
    const missingRsvp = await service.respondToEvent(
      bruno,
      'default',
      'ev-inexistente',
      'accepted',
    );
    expect(missingRsvp).toEqual({ ok: false, status: 404, error: 'not_found' });

    // Editar evento adicionando Caio envia convite apenas ao novo convidado e preserva RSVP de Bruno
    const updated = await service.updateEvent(
      ana,
      'default',
      created.value.event.id,
      {
        attendees: ['bruno@empresa.com', 'caio@empresa.com'],
      },
    );
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      expect(updated.value.event.attendeeStatuses?.['bruno@empresa.com']).toBe(
        'declined',
      );
      expect(updated.value.event.attendeeStatuses?.['caio@empresa.com']).toBe(
        'pending',
      );
    }
    await vi.waitFor(() => {
      expect(sentMails).toHaveLength(2);
    });
    expect(sentMails[1]?.to).toBe('caio@empresa.com');
    expect(sentMails[1]?.icalEvent?.method).toBe('REQUEST');

    // Cancelar evento envia .ics METHOD:CANCEL para os convidados
    const cancelled = await service.cancelEvent(
      ana,
      'default',
      created.value.event.id,
    );
    expect(cancelled.ok).toBe(true);
    await vi.waitFor(() => {
      expect(sentMails).toHaveLength(4);
    });
    expect(sentMails[2]?.icalEvent?.method).toBe('CANCEL');
  });

  it('persiste RSVP e preserva respostas ao editar convidados no Postgres (pg-mem)', async () => {
    const repo = await makePgRepo();
    const service = new CalendarService({
      repo,
      googleClient: null,
      tokenSecret: SECRET,
    });
    const ana = claimsOf('ana@empresa.com');
    const bruno = claimsOf('bruno@empresa.com');
    const start = Date.now() + 3_600_000;
    const end = start + 1_800_000;

    const created = await service.createEvent(ana, 'default', {
      title: 'Sync Postgres',
      description: '',
      startsAt: start,
      endsAt: end,
      map: null,
      areaId: null,
      attendees: ['bruno@empresa.com', 'caio@empresa.com'],
      syncToGoogle: false,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const rsvp = await service.respondToEvent(
      bruno,
      'default',
      created.value.event.id,
      'maybe',
    );
    expect(rsvp.ok).toBe(true);
    if (rsvp.ok) {
      expect(rsvp.value.event.attendeeStatuses?.['bruno@empresa.com']).toBe(
        'maybe',
      );
    }

    // Remove caio e mantém bruno: RSVP do bruno deve ser preservado
    const updated = await service.updateEvent(
      ana,
      'default',
      created.value.event.id,
      {
        attendees: ['bruno@empresa.com', 'duda@empresa.com'],
      },
    );
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      expect(updated.value.event.attendeeStatuses?.['bruno@empresa.com']).toBe(
        'maybe',
      );
      expect(updated.value.event.attendeeStatuses?.['duda@empresa.com']).toBe(
        'pending',
      );
    }
  });
});
