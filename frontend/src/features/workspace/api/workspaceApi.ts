import { z } from 'zod';

import {
  ACCOUNT_TIERS,
  ApiErrorSchema,
  DEFAULT_SERVER_SETTINGS,
  DeskInfoSchema,
  FeedbackCommentSchema,
  FeedbackItemSchema,
  ManagedAccountSchema,
  ModerateAccountResponseSchema,
  ServerInviteSchema,
  ServerSettingsSchema,
  WorkspaceServerSchema,
  type CreateChannelConfig,
  type CreateFeedback,
  type CreateFeedbackComment,
  type CreateServerInput,
  type CreateServerInviteInput,
  type FeedbackComment,
  type FeedbackItem,
  type ManagedAccount,
  type ModerateAccount,
  type ReorderChannels,
  type ServerInvite,
  type ServerSettings,
  type UpdateAccountRoles,
  type UpdateChannelConfig,
  type UpdateFeedback,
  type UpdateServerSettings,
  type WorkspaceServer,
} from '@/shared/domain';

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string };

export const ManagedChannelSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(['public', 'dm']),
  archived: z.boolean(),
  position: z.number().int().min(0).default(0),
  topic: z.string().default(''),
  viewTiers: z.array(z.enum(ACCOUNT_TIERS)).default([...ACCOUNT_TIERS]),
  writeTiers: z.array(z.enum(ACCOUNT_TIERS)).default([...ACCOUNT_TIERS]),
  allowedEmails: z.array(z.string()).default([]),
  blockedEmails: z.array(z.string()).default([]),
});
export type ManagedChannel = z.infer<typeof ManagedChannelSchema>;

async function request<T>(
  baseUrl: string,
  path: string,
  schema: z.ZodType<T>,
  options: { method?: string; token?: string; body?: unknown } = {},
): Promise<ApiResult<T>> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 15_000);
  try {
    const headers: Record<string, string> = {};
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(`${baseUrl}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body:
        options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
    const raw: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const err = ApiErrorSchema.safeParse(raw);
      return {
        ok: false,
        error: err.success ? err.data.error : 'server_error',
      };
    }
    const parsed = schema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: 'server_error' };
    return { ok: true, data: parsed.data };
  } catch {
    return { ok: false, error: 'network' };
  } finally {
    globalThis.clearTimeout(timer);
  }
}

const withServer = (path: string, serverId?: string): string =>
  serverId && serverId !== 'default'
    ? `${path}${path.includes('?') ? '&' : '?'}serverId=${encodeURIComponent(serverId)}`
    : path;

export function createWorkspaceApi({ baseUrl }: { baseUrl: string }) {
  return {
    getServerSettings: async (serverId?: string): Promise<ServerSettings> => {
      const res = await request(
        baseUrl,
        withServer('/api/server', serverId),
        ServerSettingsSchema,
      );
      return res.ok ? res.data : DEFAULT_SERVER_SETTINGS;
    },

    updateServerSettings: (
      token: string,
      body: UpdateServerSettings,
      serverId?: string,
    ) =>
      request(
        baseUrl,
        withServer('/api/server', serverId),
        ServerSettingsSchema,
        {
          method: 'PUT',
          token,
          body,
        },
      ),

    listChannels: (token: string, serverId?: string) =>
      request(
        baseUrl,
        withServer('/api/server/channels', serverId),
        z.object({ channels: z.array(ManagedChannelSchema) }),
        { token },
      ),

    createChannel: (
      token: string,
      body: CreateChannelConfig,
      serverId?: string,
    ) =>
      request(
        baseUrl,
        withServer('/api/server/channels', serverId),
        z.object({ channel: ManagedChannelSchema }),
        { method: 'POST', token, body },
      ),

    updateChannel: (
      token: string,
      channelId: string,
      body: UpdateChannelConfig,
      serverId?: string,
    ) =>
      request(
        baseUrl,
        withServer(
          `/api/server/channels/${encodeURIComponent(channelId)}`,
          serverId,
        ),
        z.object({ channel: ManagedChannelSchema }),
        { method: 'PUT', token, body },
      ),

    deleteChannel: (token: string, channelId: string, serverId?: string) =>
      request(
        baseUrl,
        withServer(
          `/api/server/channels/${encodeURIComponent(channelId)}`,
          serverId,
        ),
        z.object({ deleted: z.literal(true), id: z.string() }),
        { method: 'DELETE', token },
      ),

    reorderChannels: (
      token: string,
      body: ReorderChannels,
      serverId?: string,
    ) =>
      request(
        baseUrl,
        withServer('/api/server/channels/reorder', serverId),
        z.object({ channels: z.array(ManagedChannelSchema) }),
        { method: 'PUT', token, body },
      ),

    listFeedback: (
      token: string,
      serverId?: string,
      scope?: 'server' | 'all',
    ) => {
      const base = withServer('/api/feedback', serverId);
      const path =
        scope === 'all'
          ? `${base}${base.includes('?') ? '&' : '?'}scope=all`
          : base;
      return request(
        baseUrl,
        path,
        z.object({ items: z.array(FeedbackItemSchema) }),
        { token },
      );
    },

    createFeedback: (token: string, body: CreateFeedback, serverId?: string) =>
      request(
        baseUrl,
        withServer('/api/feedback', serverId),
        z.object({ item: FeedbackItemSchema }),
        { method: 'POST', token, body },
      ),

    updateFeedback: (token: string, id: string, body: UpdateFeedback) =>
      request(
        baseUrl,
        `/api/feedback/${encodeURIComponent(id)}`,
        z.object({ item: FeedbackItemSchema }),
        { method: 'PATCH', token, body },
      ),

    addFeedbackComment: (
      token: string,
      id: string,
      body: CreateFeedbackComment,
    ): Promise<ApiResult<{ comment: FeedbackComment }>> =>
      request(
        baseUrl,
        `/api/feedback/${encodeURIComponent(id)}/comments`,
        z.object({ comment: FeedbackCommentSchema }),
        { method: 'POST', token, body },
      ),

    listAccounts: (token: string, serverId?: string) =>
      request(
        baseUrl,
        withServer('/api/server/accounts', serverId),
        z.object({ accounts: z.array(ManagedAccountSchema) }),
        { token },
      ),

    updateAccountRoles: (
      token: string,
      email: string,
      body: UpdateAccountRoles,
      serverId?: string,
    ) =>
      request(
        baseUrl,
        withServer(
          `/api/server/accounts/${encodeURIComponent(email)}/roles`,
          serverId,
        ),
        z.object({ account: ManagedAccountSchema }),
        { method: 'PUT', token, body },
      ),

    moderateAccount: (token: string, email: string, body: ModerateAccount) =>
      request(
        baseUrl,
        `/api/server/accounts/${encodeURIComponent(email)}/moderate`,
        ModerateAccountResponseSchema,
        { method: 'POST', token, body },
      ),

    releaseAccountDesk: (token: string, email: string, serverId?: string) =>
      request(
        baseUrl,
        withServer(
          `/api/server/accounts/${encodeURIComponent(email)}/desk`,
          serverId,
        ),
        z.object({ desk: DeskInfoSchema }),
        { method: 'DELETE', token },
      ),

    listServers: (token: string) =>
      request(
        baseUrl,
        '/api/servers',
        z.object({ servers: z.array(WorkspaceServerSchema) }),
        { token },
      ),

    createServer: (token: string, body: CreateServerInput) =>
      request(
        baseUrl,
        '/api/servers',
        z.object({ server: WorkspaceServerSchema }),
        { method: 'POST', token, body },
      ),

    joinServerByInvite: (token: string, code: string) =>
      request(
        baseUrl,
        '/api/servers/join',
        z.object({ server: WorkspaceServerSchema }),
        { method: 'POST', token, body: { code } },
      ),

    listServerInvites: (token: string, serverId: string) =>
      request(
        baseUrl,
        `/api/servers/${encodeURIComponent(serverId)}/invites`,
        z.object({ invites: z.array(ServerInviteSchema) }),
        { token },
      ),

    createServerInvite: (
      token: string,
      serverId: string,
      body: CreateServerInviteInput = {
        tier: 'member',
        maxUses: null,
        expiresInHours: 168,
      },
    ) =>
      request(
        baseUrl,
        `/api/servers/${encodeURIComponent(serverId)}/invites`,
        z.object({ invite: ServerInviteSchema }),
        { method: 'POST', token, body },
      ),

    revokeServerInvite: (token: string, serverId: string, code: string) =>
      request(
        baseUrl,
        `/api/servers/${encodeURIComponent(serverId)}/invites/${encodeURIComponent(code)}`,
        z.object({ ok: z.literal(true) }),
        { method: 'DELETE', token },
      ),

    listInvitedEmails: (token: string, serverId: string) =>
      request(
        baseUrl,
        `/api/servers/${encodeURIComponent(serverId)}/email-invites`,
        z.object({
          emails: z.array(
            z.object({
              serverId: z.string(),
              email: z.string(),
              tier: z
                .enum(['admin', 'developer', 'designer', 'tester', 'member'])
                .default('member'),
              invitedBy: z.string(),
              createdAt: z.number(),
            }),
          ),
        }),
        { token },
      ),

    addInvitedEmail: (
      token: string,
      serverId: string,
      email: string,
      tier: 'admin' | 'developer' | 'designer' | 'tester' | 'member' = 'member',
    ) =>
      request(
        baseUrl,
        `/api/servers/${encodeURIComponent(serverId)}/email-invites`,
        z.object({
          invite: z.object({
            serverId: z.string(),
            email: z.string(),
            tier: z
              .enum(['admin', 'developer', 'designer', 'tester', 'member'])
              .default('member'),
            invitedBy: z.string(),
            createdAt: z.number(),
            pending: z.boolean().optional().default(true),
          }),
        }),
        { method: 'POST', token, body: { email, tier } },
      ),

    removeInvitedEmail: (token: string, serverId: string, email: string) =>
      request(
        baseUrl,
        `/api/servers/${encodeURIComponent(serverId)}/email-invites/${encodeURIComponent(email)}`,
        z.object({ ok: z.literal(true) }),
        { method: 'DELETE', token },
      ),

    notifyPendingInvitedEmails: (token: string, serverId: string) =>
      request(
        baseUrl,
        `/api/servers/${encodeURIComponent(serverId)}/email-invites/notify-pending`,
        z.object({ sent: z.number(), failed: z.number() }),
        { method: 'POST', token },
      ),

    addServerMember: (token: string, serverId: string, email: string) =>
      request(
        baseUrl,
        `/api/servers/${encodeURIComponent(serverId)}/members`,
        z.object({ account: ManagedAccountSchema }),
        { method: 'POST', token, body: { email } },
      ),

    removeServerMember: (token: string, serverId: string, email: string) =>
      request(
        baseUrl,
        `/api/servers/${encodeURIComponent(serverId)}/members/${encodeURIComponent(email)}`,
        z.object({ email: z.string(), deskReleased: z.boolean() }),
        { method: 'DELETE', token },
      ),
  };
}

export type WorkspaceApi = ReturnType<typeof createWorkspaceApi>;
export type { FeedbackItem, ManagedAccount, ServerInvite, WorkspaceServer };
