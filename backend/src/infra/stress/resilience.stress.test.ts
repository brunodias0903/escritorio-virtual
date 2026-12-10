import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { newDb } from 'pg-mem';
import { describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import {
  MemoryRateLimiter,
  MemoryRevocations,
} from '../persistence/memory/index.js';
import { MemoryBus, MemoryPresence } from '../redis/index.js';
import {
  PgChatRepository,
  PgChannelRepository,
  PgDeskRepository,
  PgFeedbackRepository,
  PgLocalAccountRepository,
  PgProfileRepository,
  PgReadStateRepository,
  PgServerInviteRepository,
  PgServerRepository,
  PgServerSettingsRepository,
} from '../persistence/postgres/index.js';
import { loadMigrations, runMigrations } from '../database/migrate.js';
import type { SqlClient } from '../database/sql-client.js';
import { AuthService } from '../../modules/auth/auth.service.js';
import { ChatService } from '../../modules/chat/chat.service.js';
import { DeskService } from '../../modules/desks/desks.service.js';
import { MediaService } from '../../modules/media/media.service.js';
import { OfficeService } from '../../modules/office/office.service.js';
import { Cluster } from '../../modules/realtime/cluster.js';
import { WorkspaceService } from '../../modules/workspace/workspace.service.js';
import { createHttpHandler } from '../../transport/http/handler.js';
import { WsGateway } from '../../transport/ws/gateway.js';

const MIGRATIONS_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../migrations',
);

const createPgMemClient = async (): Promise<SqlClient> => {
  const mem = newDb({ autoCreateForeignKeyIndices: true });
  const { Pool } = mem.adapters.createPg();
  const pool = new Pool() as unknown as SqlClient;
  await runMigrations(pool, loadMigrations(MIGRATIONS_DIR), { lock: false });
  return pool;
};

describe('Backend & DB Stress / Chaos Resilience', () => {
  it('suporta carga concorrente no Postgres (migrations 001..029), HTTP e WebSocket com quedas abruptas', async () => {
    const db = await createPgMemClient();
    const accounts = new PgLocalAccountRepository(db);
    const channels = new PgChannelRepository(db);
    const chatRepo = new PgChatRepository(db);
    const reads = new PgReadStateRepository(db);
    const profiles = new PgProfileRepository(db);
    const deskRepo = new PgDeskRepository(db);
    const serverSettings = new PgServerSettingsRepository(db);
    const feedbackRepo = new PgFeedbackRepository(db);
    const serverRepo = new PgServerRepository(db);
    const serverInviteRepo = new PgServerInviteRepository(db);

    const revocations = new MemoryRevocations();
    const loginLimiter = new MemoryRateLimiter(100, 60_000);
    const auth = new AuthService({
      accounts,
      secret: 'stress-secret-with-at-least-32-chars!',
      revocations,
      loginLimiter,
      adminEmails: ['admin@stress.test'],
      access: { domains: [], emails: [] },
      allowRegistration: true,
      codes: null,
    });

    const desks = new DeskService(deskRepo);
    const media = new MediaService({
      url: '',
      apiKey: '',
      apiSecret: '',
    });
    const office = new OfficeService();
    const chat = new ChatService({
      channels,
      chat: chatRepo,
      reads,
      profiles,
    });
    const workspace = new WorkspaceService({
      settings: serverSettings,
      feedback: feedbackRepo,
      channels,
      accounts,
      servers: serverRepo,
      invites: serverInviteRepo,
      desks,
      adminEmails: ['admin@stress.test'],
      getOnlinePlayers: () => office.everyone(),
    });

    const errors: unknown[] = [];
    const gateway = new WsGateway({
      office,
      auth,
      chat,
      desks,
      media,
      profiles,
      accounts,
      servers: serverRepo,
      allowedOrigins: ['*'],
      onError: (err) => {
        console.error('[stress-ws-err]', err);
        errors.push(err);
      },
    });
    const cluster = new Cluster({
      origin: 'stress-1',
      bus: new MemoryBus(),
      presence: new MemoryPresence(),
      deliver: gateway.deliverLocal,
      onRemote: (message) => office.applyRemote(message),
    });

    const httpServer = createServer(
      createHttpHandler({
        auth,
        workspace,
        allowedOrigins: ['*'],
        trustProxy: true,
        onError: (err) => {
          console.error('[stress-http-err]', err);
          errors.push(err);
        },
      }),
    );
    gateway.attach(httpServer, cluster);

    await new Promise<void>((resolveListen) =>
      httpServer.listen(0, '127.0.0.1', resolveListen),
    );
    const addr = httpServer.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;
    const wsUrl = `ws://127.0.0.1:${port}`;

    try {
      // 1. Burst concorrente de registros + logins + leituras de servidor (20 usuários)
      const userCount = 20;
      const sessions = await Promise.all(
        Array.from({ length: userCount }, async (_, idx) => {
          const email = `user${idx}@stress.test`;
          const regRes = await fetch(`${baseUrl}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email,
              nickname: `user${idx}`,
              fullName: `Stress User ${idx}`,
              role: 'Dev',
              password: 'StrongPassword123!',
              acceptedTerms: true,
              emailMarketingOptIn: false,
            }),
          });
          expect(regRes.status).toBe(201);

          const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              login: `user${idx}`,
              password: 'StrongPassword123!',
            }),
          });
          expect(loginRes.status).toBe(200);
          const json = (await loginRes.json()) as { token: string };
          return { email, token: json.token };
        }),
      );

      // 2. 40 requisições HTTP simultâneas em /api/server e /api/feedback
      const httpBurst = await Promise.all(
        sessions.flatMap((s) => [
          fetch(`${baseUrl}/api/server`),
          fetch(`${baseUrl}/api/feedback`, {
            headers: { Authorization: `Bearer ${s.token}` },
          }),
        ]),
      );
      expect(httpBurst.every((r) => r.status === 200)).toBe(true);

      // 3. Tempestade de WebSockets: 20 conexões simultâneas, movimento, JSON inválido e terminate() abrupto
      const sockets = await Promise.all(
        sessions.map(
          (s) =>
            new Promise<WebSocket>((resolveWs, rejectWs) => {
              const ws = new WebSocket(wsUrl);
              ws.once('open', () => {
                ws.send(JSON.stringify({ type: 'join', token: s.token }));
                ws.send('{{invalid-json-payload');
                ws.send(JSON.stringify({ type: 'move', x: 496, y: 560 }));
                resolveWs(ws);
              });
              ws.once('error', rejectWs);
            }),
        ),
      );

      await new Promise((r) => setTimeout(r, 150));
      expect(office.everyone().length).toBeGreaterThan(0);

      // Derruba metade abruptamente com terminate() e metade com close() + logout simultâneo
      await Promise.all([
        ...sockets.slice(0, 10).map(async (ws) => {
          ws.terminate();
        }),
        ...sockets.slice(10).map(
          (ws) =>
            new Promise<void>((resolveClose) => {
              ws.once('close', () => resolveClose());
              ws.close();
            }),
        ),
        ...sessions.slice(0, 10).map((s) =>
          fetch(`${baseUrl}/api/auth/logout`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${s.token}` },
          }),
        ),
      ]);

      await new Promise((r) => setTimeout(r, 150));
      // Após todas as desconexões, não podem restar jogadores fantasmas na instância
      expect(office.everyone()).toEqual([]);

      // 4. Saúde do servidor permanece intacta após a tempestade
      const health = await fetch(`${baseUrl}/healthz`);
      expect(health.status).toBe(200);
      expect(errors).toEqual([]);

      // 5. Burst concorrente de escrita em feedback com sessões ativas (10 criações simultâneas no Postgres)
      const fbWrites = await Promise.all(
        sessions.slice(10, 20).map((s, idx) =>
          fetch(`${baseUrl}/api/feedback`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${s.token}`,
            },
            body: JSON.stringify({
              kind: 'suggestion',
              title: `Sugestão ${idx}`,
              description: `Descrição concorrente ${idx}`,
            }),
          }),
        ),
      );
      expect(fbWrites.every((r) => r.status === 201)).toBe(true);

      // Sessão que fez logout continua revogada (401)
      const revokedRes = await fetch(`${baseUrl}/api/feedback`, {
        headers: { Authorization: `Bearer ${sessions[0]!.token}` },
      });
      expect(revokedRes.status).toBe(401);
    } finally {
      gateway.close();
      await new Promise<void>((resolveClose) =>
        httpServer.close(() => resolveClose()),
      );
    }
  }, 20_000);
});
