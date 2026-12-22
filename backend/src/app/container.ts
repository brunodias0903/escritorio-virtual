import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Redis } from 'ioredis';
import pg from 'pg';
import type { AppConfig } from '../config/env.js';
import { loadMigrations, runMigrations } from '../infra/database/migrate.js';
import {
  MemoryAttachmentRepository,
  MemoryCalendarRepository,
  MemoryChannelRepository,
  MemoryChatRepository,
  MemoryDeskRepository,
  MemoryEmailCodeRepository,
  MemoryFeedbackRepository,
  MemoryLocalAccountRepository,
  MemoryProfileRepository,
  MemoryPushSubscriptionRepository,
  MemoryRateLimiter,
  MemoryReadStateRepository,
  MemoryRevocations,
  MemoryServerInviteRepository,
  MemoryServerRepository,
  MemoryServerSettingsRepository,
} from '../infra/persistence/memory/index.js';
import {
  PgAttachmentRepository,
  PgCalendarRepository,
  PgChannelRepository,
  PgChatRepository,
  PgDeskRepository,
  PgEmailCodeRepository,
  PgFeedbackRepository,
  PgLocalAccountRepository,
  PgProfileRepository,
  PgPushSubscriptionRepository,
  PgReadStateRepository,
  PgServerInviteRepository,
  PgServerRepository,
  PgServerSettingsRepository,
} from '../infra/persistence/postgres/index.js';
import {
  MemoryBus,
  MemoryPresence,
  RedisBus,
  RedisPresence,
  RedisRateLimiter,
  RedisRevocations,
} from '../infra/redis/index.js';
import type {
  EmailCodeRepository,
  LocalAccountRepository,
  RateLimit,
  Revocations,
} from '../modules/auth/auth.repository.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { CodeService } from '../modules/auth/codes.service.js';
import { ConsoleMailer, SmtpMailer } from '../modules/auth/mailer.js';
import type { CalendarRepository } from '../modules/calendar/calendar.repository.js';
import { CalendarService } from '../modules/calendar/calendar.service.js';
import { HttpGoogleCalendarClient } from '../modules/calendar/google-calendar.client.js';
import { AttachmentService } from '../modules/chat/attachment.service.js';
import {
  LocalDiskAttachmentStorage,
  MemoryAttachmentStorage,
} from '../modules/chat/attachment.storage.js';
import type {
  AttachmentRepository,
  ChannelRepository,
  ChatRepository,
  ReadStateRepository,
} from '../modules/chat/chat.repository.js';
import { ChatService } from '../modules/chat/chat.service.js';
import type { PushSubscriptionRepository } from '../modules/notifications/push.repository.js';
import { PushNotificationService } from '../modules/notifications/push.service.js';
import { effectiveTiersOf, type AccountTier } from '../shared/domain/index.js';
import type { DeskRepository } from '../modules/desks/desks.repository.js';
import { DeskService } from '../modules/desks/desks.service.js';
import { MediaService } from '../modules/media/media.service.js';
import { OfficeService } from '../modules/office/office.service.js';
import type { ProfileRepository } from '../modules/office/profile.repository.js';
import type { Bus, Presence } from '../modules/realtime/cluster.ports.js';
import { Cluster } from '../modules/realtime/cluster.js';
import type {
  FeedbackRepository,
  ServerInviteRepository,
  ServerRepository,
  ServerSettingsRepository,
} from '../modules/workspace/workspace.repository.js';
import { WorkspaceService } from '../modules/workspace/workspace.service.js';
import { WsGateway } from '../transport/ws/gateway.js';

const MIGRATIONS_DIR = fileURLToPath(
  new URL('../../migrations', import.meta.url),
);

const LOGIN_RATE_LIMIT = 10;
const LOGIN_RATE_WINDOW_MS = 15 * 60 * 1000;

export type AppContainer = {
  instanceId: string;
  config: AppConfig;
  auth: AuthService;
  chat: ChatService;
  desks: DeskService;
  media: MediaService;
  office: OfficeService;
  workspace: WorkspaceService;
  calendar: CalendarService;
  push: PushNotificationService;
  attachments: AttachmentService;
  resolveUserTiers: (email: string, serverId: string) => Promise<AccountTier[]>;
  cluster: Cluster;
  wsGateway: WsGateway;
  close: () => Promise<void>;
};

const connectRedis = (url: string): Redis =>
  new Redis(url, {
    maxRetriesPerRequest: 2,
    connectTimeout: 5_000,
    commandTimeout: 5_000,
  });

/**
 * Composition Root: inicializa banco/migrações (ou memória), Redis/Valkey (ou
 * memória), instancia os serviços de domínio e prepara o cluster.
 */
export const createContainer = async (
  config: AppConfig,
): Promise<AppContainer> => {
  const closers: Array<() => Promise<unknown>> = [];

  let channels: ChannelRepository = new MemoryChannelRepository();
  let chatRepo: ChatRepository = new MemoryChatRepository();
  let attachmentRepo: AttachmentRepository = new MemoryAttachmentRepository();
  let reads: ReadStateRepository = new MemoryReadStateRepository();
  let profiles: ProfileRepository = new MemoryProfileRepository();
  let deskRepo: DeskRepository = new MemoryDeskRepository();
  let accounts: LocalAccountRepository = new MemoryLocalAccountRepository();
  let emailCodes: EmailCodeRepository = new MemoryEmailCodeRepository();
  let serverSettings: ServerSettingsRepository =
    new MemoryServerSettingsRepository();
  let feedbackRepo: FeedbackRepository = new MemoryFeedbackRepository();
  let serverRepo: ServerRepository = new MemoryServerRepository();
  let serverInviteRepo: ServerInviteRepository =
    new MemoryServerInviteRepository();
  let calendarRepo: CalendarRepository = new MemoryCalendarRepository();
  let pushRepo: PushSubscriptionRepository =
    new MemoryPushSubscriptionRepository();

  if (config.databaseUrl) {
    const pool = new pg.Pool({
      connectionString: config.databaseUrl,
      max: 25,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 30_000,
      statement_timeout: 10_000,
      query_timeout: 10_000,
    });
    pool.on('error', (error) => console.error('[postgres]', error.message));
    closers.push(() => pool.end());

    // Migração com uma conexão só: transação e advisory lock dependem disso.
    const client = await pool.connect();
    try {
      const applied = await runMigrations(
        client,
        loadMigrations(MIGRATIONS_DIR),
      );
      if (applied.length > 0) {
        console.log(`[banco] migrações aplicadas: ${applied.join(', ')}`);
      }
    } finally {
      client.release();
    }

    channels = new PgChannelRepository(pool);
    chatRepo = new PgChatRepository(pool);
    attachmentRepo = new PgAttachmentRepository(pool);
    reads = new PgReadStateRepository(pool);
    profiles = new PgProfileRepository(pool);
    deskRepo = new PgDeskRepository(pool);
    accounts = new PgLocalAccountRepository(pool);
    emailCodes = new PgEmailCodeRepository(pool);
    serverSettings = new PgServerSettingsRepository(pool);
    feedbackRepo = new PgFeedbackRepository(pool);
    serverRepo = new PgServerRepository(pool);
    serverInviteRepo = new PgServerInviteRepository(pool);
    calendarRepo = new PgCalendarRepository(pool);
    pushRepo = new PgPushSubscriptionRepository(pool);
  }

  let loginLimiter: RateLimit = new MemoryRateLimiter(
    LOGIN_RATE_LIMIT,
    LOGIN_RATE_WINDOW_MS,
  );
  let revocations: Revocations = new MemoryRevocations();
  let bus: Bus = new MemoryBus();
  let presence: Presence = new MemoryPresence();

  if (config.redisUrl) {
    const commands = connectRedis(config.redisUrl);
    const publisher = connectRedis(config.redisUrl);
    const subscriber = connectRedis(config.redisUrl);
    for (const connection of [commands, publisher, subscriber]) {
      connection.on('error', (error) =>
        console.error('[redis]', error.message),
      );
    }
    loginLimiter = new RedisRateLimiter(
      commands,
      'virtual-office:rl:login:',
      LOGIN_RATE_LIMIT,
      LOGIN_RATE_WINDOW_MS,
    );
    revocations = new RedisRevocations(commands);
    bus = new RedisBus(publisher, subscriber);
    presence = new RedisPresence(commands);
    closers.push(async () => commands.quit());
  }

  const instanceId = randomUUID();

  const mailer = config.smtp
    ? new SmtpMailer(config.smtp)
    : new ConsoleMailer();
  const codeService = new CodeService({
    codes: emailCodes,
    mailer,
    secret: config.sessionSecret,
  });

  const desks = new DeskService(deskRepo);
  const media = new MediaService(config.media);
  const office = new OfficeService();
  let clusterRef: Cluster | null = null;

  const broadcastDeskChange = async (
    desk: Awaited<ReturnType<DeskService['list']>>[number],
  ) => {
    office.setDeskLock(desk);
    await clusterRef?.dispatch(instanceId, [
      { to: 'all', message: { type: 'desk', desk } },
    ]);
  };

  const kickUser = async (
    email: string,
    action: 'banned' | 'kicked' | 'restricted' | 'removed',
    reason?: string,
  ) => {
    await clusterRef?.dispatch(instanceId, [
      {
        to: 'all',
        emails: [email],
        message: {
          type: 'accountModerated',
          action,
          ...(reason ? { reason } : {}),
        },
      },
    ]);
  };

  const appUrl =
    config.allowedOrigins.find(
      (origin) => origin.startsWith('http') && !origin.includes('*'),
    ) ?? '';

  const googleClient = config.googleCalendar
    ? new HttpGoogleCalendarClient(config.googleCalendar)
    : null;
  const googleTokenSecret =
    config.googleCalendar?.encryptionKey ?? config.sessionSecret;
  let calendarRef: CalendarService | null = null;

  const auth = new AuthService({
    accounts,
    secret: config.sessionSecret,
    adminEmails: config.adminEmails,
    access: config.access,
    loginLimiter,
    revocations,
    allowRegistration: config.allowRegistration,
    isEmailInvited: (email) =>
      serverInviteRepo.isEmailInvited
        ? serverInviteRepo.isEmailInvited(email)
        : Promise.resolve(false),
    onRegistered: async (email) => {
      const entries = serverInviteRepo.invitedServerEntriesForEmail
        ? await serverInviteRepo.invitedServerEntriesForEmail(email)
        : ((await serverInviteRepo.invitedServersForEmail?.(email)) ?? []).map(
            (serverId) => ({ serverId, tier: 'member' as const }),
          );
      for (const { serverId: sid, tier } of entries) {
        const role = tier === 'admin' ? 'owner' : 'member';
        await serverRepo.addMember(sid, email, role, Date.now());
        if (serverRepo.setMemberRoles && tier !== 'member') {
          await serverRepo.setMemberRoles(sid, email, {
            tier,
            secondaryTiers: [],
          });
        }
        await serverInviteRepo.removeInvitedEmail?.(sid, email);
      }
    },
    isPublicRegistrationOpen: async () =>
      (await serverSettings.get()).allowPublicRegistration,
    codes: config.emailCodes ? codeService : null,
    verifyCodes: codeService,
    onAccountDeleted: async (email) => {
      const freed = await desks.releaseByOwner(email);
      if (freed) await broadcastDeskChange(freed);
      await kickUser(email, 'removed');
    },
    googleClient,
    googleTokenSecret,
    appUrl,
    onGoogleCalendarConnect: async (email, tokens) =>
      calendarRef
        ? calendarRef.saveGoogleConnectionFromOAuth(email, tokens)
        : false,
  });

  const attachmentStorage = config.uploadDir
    ? new LocalDiskAttachmentStorage(config.uploadDir)
    : new MemoryAttachmentStorage();
  const attachments = new AttachmentService({
    attachments: attachmentRepo,
    channels,
    storage: attachmentStorage,
  });

  const resolveUserTiers = async (
    email: string,
    serverId: string,
  ): Promise<AccountTier[]> => {
    const account = await accounts.byEmail(email);
    const primary = account?.tier ?? 'member';
    if (serverId !== 'default') {
      const roles = await serverRepo.getMemberRoles?.(serverId, email);
      if (roles) return effectiveTiersOf(roles.tier, roles.secondaryTiers);
    }
    return effectiveTiersOf(primary, account?.secondaryTiers);
  };

  const chat = new ChatService({
    channels,
    chat: chatRepo,
    reads,
    profiles,
    attachments: attachmentRepo,
  });
  const push = new PushNotificationService(pushRepo, config.push);

  const wsGateway = new WsGateway({
    office,
    auth,
    chat,
    desks,
    media,
    profiles,
    accounts,
    servers: serverRepo,
    pushChat: (input) => push.sendChat(input),
    allowedOrigins: config.allowedOrigins,
  });

  const cluster = new Cluster({
    origin: instanceId,
    bus,
    presence,
    deliver: wsGateway.deliverLocal,
    onRemote: (message) => office.applyRemote(message),
  });
  clusterRef = cluster;

  await cluster.start();
  office.replaceRemote(await cluster.remotePlayers());
  office.syncDesks(await desks.list());

  const workspace = new WorkspaceService({
    settings: serverSettings,
    feedback: feedbackRepo,
    channels,
    accounts,
    servers: serverRepo,
    invites: serverInviteRepo,
    desks,
    mailer,
    appUrl,
    adminEmails: config.adminEmails,
    getOnlinePlayers: () => office.everyone(),
    getServerUnread: (email, serverId, tiers) =>
      chat.unreadSummary(email, serverId, tiers),
    onChannelsChanged: (serverId) => {
      void cluster.dispatch(instanceId, [
        {
          to: 'all',
          ...(serverId ? { serverId } : {}),
          message: { type: 'channelsChanged' },
        },
      ]);
    },
    onDeskChanged: broadcastDeskChange,
    onAccountRolesChanged: async (email, update, serverId) => {
      await cluster.dispatch(instanceId, [
        {
          to: 'all',
          ...(serverId ? { serverId } : {}),
          emails: [email],
          message: {
            type: 'accountUpdated',
            tier: update.tier,
            secondaryTiers: update.secondaryTiers,
            admin: update.admin,
            role: update.role,
          },
        },
      ]);
    },
    onUserModerated: kickUser,
  });

  const calendar = new CalendarService({
    repo: calendarRepo,
    servers: serverRepo,
    accounts,
    mailer,
    googleClient,
    tokenSecret: googleTokenSecret,
    appUrl,
    onGoogleAuthCallback: (code) => auth.handleGoogleAuthCallback(code),
    onCalendarChanged: (notice) => {
      void cluster.dispatch(instanceId, [
        {
          to: 'all',
          serverId: notice.serverId,
          message: {
            type: 'calendarChanged',
            action: notice.action,
            eventId: notice.eventId,
            title: notice.title,
            ...(notice.startsAt !== undefined
              ? { startsAt: notice.startsAt }
              : {}),
            ...(notice.endsAt !== undefined ? { endsAt: notice.endsAt } : {}),
            ...(notice.map !== undefined ? { map: notice.map } : {}),
            ...(notice.areaId !== undefined ? { areaId: notice.areaId } : {}),
            ...(notice.organizerEmail
              ? { organizerEmail: notice.organizerEmail }
              : {}),
            actorEmail: notice.actorEmail,
            affectedEmails: notice.affectedEmails,
            ...(notice.newInvitees ? { newInvitees: notice.newInvitees } : {}),
            spaceName: notice.spaceName,
          },
        },
      ]);
    },
    onUserCalendarSynced: (email, serverId) => {
      void cluster.dispatch(instanceId, [
        {
          to: 'all',
          serverId,
          emails: [email],
          message: { type: 'calendarChanged', action: 'synced' },
        },
      ]);
    },
    onMeetingChatMessage: (notice) => {
      void cluster.dispatch(instanceId, [
        {
          to: 'all',
          serverId: notice.serverId,
          message: {
            type: 'meetingChat',
            serverId: notice.serverId,
            eventId: notice.eventId,
            message: notice.message,
          },
        },
      ]);
    },
  });
  calendarRef = calendar;

  office.setReservationLookup((serverId, map, areaId, nowMs) =>
    calendar.getActiveSpaceReservation(serverId, map, areaId, nowMs),
  );
  await calendar.refreshSpaceReservations('default');

  return {
    instanceId,
    config,
    auth,
    chat,
    desks,
    media,
    office,
    workspace,
    calendar,
    push,
    attachments,
    resolveUserTiers,
    cluster,
    wsGateway,
    close: async () => {
      await cluster.close();
      await Promise.allSettled(closers.map((close) => close()));
    },
  };
};
