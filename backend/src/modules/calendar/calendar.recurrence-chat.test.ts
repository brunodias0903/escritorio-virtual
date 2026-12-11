import { join } from 'node:path';
import { newDb } from 'pg-mem';
import { describe, expect, it, vi } from 'vitest';
import { loadMigrations, runMigrations } from '../../infra/database/migrate.js';
import type { SqlClient } from '../../infra/database/sql-client.js';
import {
  MemoryCalendarRepository,
  MemoryLocalAccountRepository,
  MemoryRateLimiter,
  MemoryRevocations,
} from '../../infra/persistence/memory/index.js';
import { PgCalendarRepository } from '../../infra/persistence/postgres/index.js';
import {
  MEETING_CHAT_RETENTION_DAYS,
  formatRecurrenceSummary,
  parseAccountAccess,
  toIcsRrule,
} from '../../shared/domain/index.js';
import { AuthService } from '../auth/auth.service.js';
import type { SessionClaims } from '../auth/token.js';
import { handleCalendarRoutes } from './calendar.http.js';
import type { CalendarRepository } from './calendar.repository.js';
import { CalendarService } from './calendar.service.js';

const TEST_TOKEN_KEY = 'unit-test-key-'.repeat(4);

const ana: SessionClaims = {
  email: 'ana@empresa.com',
  name: 'Ana Silva',
  nickname: 'ana',
  role: 'Dev',
  kind: 'company',
  admin: false,
  jti: 'jti-ana',
  exp: 9_999_999_999,
};
const bia: SessionClaims = {
  email: 'bia@empresa.com',
  name: 'Bia Costa',
  nickname: 'bia',
  role: 'QA',
  kind: 'company',
  admin: false,
  jti: 'jti-bia',
  exp: 9_999_999_999,
};

const DAY_MS = 24 * 60 * 60 * 1000;
// Segunda-feira 2026-06-01 08:30 BRT (= 11:30 UTC)
const MON_0830 = Date.UTC(2026, 5, 1, 11, 30, 0);

const setupRepos = (): Array<[string, () => Promise<CalendarRepository>]> => [
  ['memory', async () => new MemoryCalendarRepository()],
  [
    'postgres',
    async () => {
      const { Pool } = newDb().adapters.createPg();
      const pool = new Pool() as unknown as SqlClient;
      await runMigrations(
        pool,
        loadMigrations(join(import.meta.dirname, '../../../migrations')),
        { lock: false },
      );
      return new PgCalendarRepository(pool);
    },
  ],
];

describe.each(setupRepos())(
  'Calendário recorrente, remoto/presencial e chat de reunião (%s)',
  (_kind, makeRepo) => {
    it('cria reunião recorrente, expande ocorrências, impede double-booking e suporta modo presencial', async () => {
      const repo = await makeRepo();
      let now = MON_0830 - 60_000;
      const sentMails: Array<{ subject: string; ics?: string }> = [];
      const service = new CalendarService({
        repo,
        googleClient: null,
        tokenSecret: TEST_TOKEN_KEY,
        mailer: {
          send: async (msg) => {
            sentMails.push({
              subject: msg.subject,
              ics: msg.icalEvent?.content,
            });
          },
        },
        now: () => now,
      });

      // 1. Reunião recorrente remota (Daily Seg-Sex às 08:30)
      const daily = await service.createEvent(ana, 'default', {
        title: 'Daily Engenharia',
        description: 'Alinhamento diário',
        startsAt: MON_0830,
        endsAt: MON_0830 + 30 * 60_000,
        meetingMode: 'remote',
        inPersonLocation: null,
        recurrence: {
          freq: 'weekly',
          byDay: [1, 2, 3, 4, 5],
          tzOffsetMin: -180,
        },
        map: 'lobby',
        areaId: 'sala-reuniao',
        attendees: [bia.email],
        syncToGoogle: false,
      });
      expect(daily.ok).toBe(true);
      if (!daily.ok) return;
      expect(daily.value.event.meetingMode).toBe('remote');
      expect(daily.value.event.recurrence?.byDay).toEqual([1, 2, 3, 4, 5]);
      expect(toIcsRrule(daily.value.event.recurrence)).toBe(
        'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
      );
      expect(formatRecurrenceSummary(daily.value.event.recurrence)).toBe(
        'Seg–Sex (dias úteis)',
      );
      expect(sentMails.at(-1)?.ics).toContain(
        'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
      );

      // Listagem de 1 semana retorna 5 ocorrências (Seg..Sex)
      const listed = await service.listEvents(
        ana,
        'default',
        MON_0830 - 3600_000,
        MON_0830 + 7 * DAY_MS,
      );
      expect(listed.ok).toBe(true);
      if (listed.ok) {
        const occs = listed.value.events.filter(
          (e) => e.id === daily.value.event.id,
        );
        expect(occs).toHaveLength(5);
      }

      // Na quarta-feira às 08:30 a sala de reunião está ocupada pela Daily recorrente
      const wedConflict = await service.createEvent(bia, 'default', {
        title: 'Conflito na quarta',
        description: '',
        startsAt: MON_0830 + 2 * DAY_MS,
        endsAt: MON_0830 + 2 * DAY_MS + 30 * 60_000,
        meetingMode: 'remote',
        inPersonLocation: null,
        recurrence: null,
        map: 'lobby',
        areaId: 'sala-reuniao',
        attendees: [],
        syncToGoogle: false,
      });
      expect(wedConflict.ok).toBe(false);
      if (!wedConflict.ok) expect(wedConflict.error).toBe('space_unavailable');

      // 2. Reunião presencial ignora sala online e salva nome do local presencial
      const inPerson = await service.createEvent(ana, 'default', {
        title: 'Workshop Trimestral',
        description: '',
        startsAt: MON_0830 + 2 * DAY_MS,
        endsAt: MON_0830 + 2 * DAY_MS + 60 * 60_000,
        meetingMode: 'in_person',
        inPersonLocation: 'Sala Rio Madeira',
        recurrence: null,
        map: 'lobby',
        areaId: 'sala-reuniao',
        attendees: [bia.email],
        syncToGoogle: false,
      });
      expect(inPerson.ok).toBe(true);
      if (!inPerson.ok) return;
      expect(inPerson.value.event.meetingMode).toBe('in_person');
      expect(inPerson.value.event.inPersonLocation).toBe('Sala Rio Madeira');
      expect(inPerson.value.event.map).toBeNull();
      expect(inPerson.value.event.areaId).toBeNull();
      expect(sentMails.at(-1)?.ics).toContain('Presencial — Sala Rio Madeira');

      // Atualizar de presencial para remoto ou alterar recorrência
      const updated = await service.updateEvent(
        ana,
        'default',
        inPerson.value.event.id,
        {
          inPersonLocation: 'Sala Rio Madeira · 3º andar',
        },
      );
      expect(updated.ok).toBe(true);
      if (updated.ok) {
        expect(updated.value.event.inPersonLocation).toBe(
          'Sala Rio Madeira · 3º andar',
        );
      }

      // 3. Chat persistido da reunião com GIF, reações e expiração automática após 30 dias
      const chatBroadcasts: string[] = [];
      const svcWithCb = new CalendarService({
        repo,
        googleClient: null,
        tokenSecret: TEST_TOKEN_KEY,
        onMeetingChatMessage: (n) => chatBroadcasts.push(n.message.id),
        now: () => now,
      });

      const msg1 = await svcWithCb.sendMeetingMessage(
        ana,
        'default',
        daily.value.event.id,
        { text: 'Pauta de hoje: release 2.0' },
      );
      expect(msg1.ok).toBe(true);
      if (!msg1.ok) return;
      expect(msg1.value.retentionDays).toBe(MEETING_CHAT_RETENTION_DAYS);

      const msgGif = await svcWithCb.sendMeetingMessage(
        bia,
        'default',
        daily.value.event.id,
        {
          text: '',
          gifUrl: 'https://media.example.com/party.gif',
          gifTitle: 'Parabéns',
        },
      );
      expect(msgGif.ok).toBe(true);

      const reacted = await svcWithCb.reactMeetingMessage(
        bia,
        'default',
        daily.value.event.id,
        msg1.value.message.id,
        '🎉',
      );
      expect(reacted.ok).toBe(true);
      if (reacted.ok) {
        expect(reacted.value.message.reactions).toEqual([
          { emoji: '🎉', users: [bia.email] },
        ]);
      }
      // Toggle off reação
      const unReacted = await svcWithCb.reactMeetingMessage(
        bia,
        'default',
        daily.value.event.id,
        msg1.value.message.id,
        '🎉',
      );
      expect(unReacted.ok).toBe(true);
      if (unReacted.ok) {
        expect(unReacted.value.message.reactions).toEqual([]);
      }
      expect(chatBroadcasts.length).toBeGreaterThanOrEqual(3);

      const history = await svcWithCb.listMeetingMessages(
        ana,
        'default',
        daily.value.event.id,
      );
      expect(history.ok).toBe(true);
      if (history.ok) {
        expect(history.value.messages).toHaveLength(2);
        expect(history.value.retentionDays).toBe(30);
      }

      // Avança 31 dias -> mensagens expiradas são removidas automaticamente
      now += 31 * DAY_MS;
      const afterExpire = await svcWithCb.listMeetingMessages(
        ana,
        'default',
        daily.value.event.id,
      );
      expect(afterExpire.ok).toBe(true);
      if (afterExpire.ok) {
        expect(afterExpire.value.messages).toHaveLength(0);
      }
      await repo.pruneExpiredMeetingMessages(now);
    });
  },
);

describe('HTTP routes do chat de reunião', () => {
  it('suporta GET/POST /messages e POST /messages/:id/react', async () => {
    const auth = new AuthService({
      accounts: new MemoryLocalAccountRepository(),
      secret: TEST_TOKEN_KEY,
      adminEmails: [],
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

    const calendar = new CalendarService({
      repo: new MemoryCalendarRepository(),
      googleClient: null,
      tokenSecret: TEST_TOKEN_KEY,
    });

    const createRes = await handleCalendarRoutes(auth, calendar, {
      method: 'POST',
      path: '/api/calendar/events',
      authorization: `Bearer ${reg.value.token}`,
      ip: '127.0.0.1',
      body: {
        title: 'Daily',
        startsAt: MON_0830,
        endsAt: MON_0830 + 30 * 60_000,
        meetingMode: 'in_person',
        inPersonLocation: 'Sala Rio Madeira',
      },
    });
    expect(createRes?.status).toBe(201);
    const eventId = (createRes?.body as { event: { id: string } }).event.id;

    const badPost = await handleCalendarRoutes(auth, calendar, {
      method: 'POST',
      path: `/api/calendar/events/${eventId}/messages`,
      authorization: `Bearer ${reg.value.token}`,
      ip: '127.0.0.1',
      body: { text: '' },
    });
    expect(badPost?.status).toBe(400);

    const postMsg = await handleCalendarRoutes(auth, calendar, {
      method: 'POST',
      path: `/api/calendar/events/${eventId}/messages`,
      authorization: `Bearer ${reg.value.token}`,
      ip: '127.0.0.1',
      body: { text: 'Ata da reunião' },
    });
    expect(postMsg?.status).toBe(201);
    const messageId = (postMsg?.body as { message: { id: string } }).message.id;

    const reactRes = await handleCalendarRoutes(auth, calendar, {
      method: 'POST',
      path: `/api/calendar/events/${eventId}/messages/${messageId}/react`,
      authorization: `Bearer ${reg.value.token}`,
      ip: '127.0.0.1',
      body: { emoji: '👍' },
    });
    expect(reactRes?.status).toBe(200);

    const listRes = await handleCalendarRoutes(auth, calendar, {
      method: 'GET',
      path: `/api/calendar/events/${eventId}/messages`,
      authorization: `Bearer ${reg.value.token}`,
      ip: '127.0.0.1',
      body: undefined,
    });
    expect(listRes?.status).toBe(200);
    expect(
      (listRes?.body as { messages: unknown[]; retentionDays: number })
        .messages,
    ).toHaveLength(1);

    const badMethod = await handleCalendarRoutes(auth, calendar, {
      method: 'DELETE',
      path: `/api/calendar/events/${eventId}/messages`,
      authorization: `Bearer ${reg.value.token}`,
      ip: '127.0.0.1',
      body: undefined,
    });
    expect(badMethod?.status).toBe(405);
    vi.restoreAllMocks();
  });
});
