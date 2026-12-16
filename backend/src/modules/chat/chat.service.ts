import { randomUUID } from 'node:crypto';
import {
  ACCOUNT_TIERS,
  CHANNEL_NAME_PATTERN,
  CHAT_HISTORY_LIMIT,
  CHAT_MAX_ATTACHMENTS,
  CHAT_TEXT_MAX_LENGTH,
  canViewChannel,
  canWriteInChannel,
  dmChannelId,
  dmMembers,
  emailHandle,
  extractMentionHandles,
  normalizeEmail,
  type AccountTier,
  type ChannelAccess,
  type ChannelInfo,
  type ChatAttachment,
  type ChatMessage,
  type ChatPoll,
  type CreateChatPollInput,
} from '../../shared/domain/index.js';
import { fail, ok, type Result } from '../../shared/result.js';
import type {
  Profile,
  ProfileRepository,
} from '../office/profile.repository.js';
import { recordToPublicAttachment } from './attachment.service.js';
import type {
  AttachmentRepository,
  ChannelRepository,
  ChannelRow,
  ChatRepository,
  ReadStateRepository,
} from './chat.repository.js';
import { ChatModerator } from './moderation.js';

/** Intervalo mínimo entre duas mensagens da mesma pessoa. */
export const CHAT_MIN_INTERVAL_MS = 300;

type Sender = {
  email: string;
  name: string;
  color: number;
  tier?: AccountTier;
  tiers?: readonly AccountTier[];
};

type Deps = {
  channels: ChannelRepository;
  chat: ChatRepository;
  reads: ReadStateRepository;
  profiles: ProfileRepository;
  attachments?: AttachmentRepository;
  now?: () => number;
  newId?: () => string;
};

/** Regras do chat: quem pode ver e escrever onde, conversas, menções e leitura. */
export class ChatService {
  private readonly deps: Deps;
  private readonly now: () => number;
  private readonly newId: () => string;
  private readonly lastSentAt = new Map<string, number>();
  private readonly moderator = new ChatModerator();

  constructor(deps: Deps) {
    this.deps = deps;
    this.now = deps.now ?? Date.now;
    this.newId = deps.newId ?? randomUUID;
  }

  /** Canais públicos ativos visíveis para os cargos da pessoa e suas conversas diretas, com não lidas. */
  async channelsFor(
    email: string,
    tiers?: readonly AccountTier[],
    serverId = 'default',
  ): Promise<ChannelInfo[]> {
    const [initialPublicRows, directRows, reads] = await Promise.all([
      this.deps.channels.listPublic(serverId),
      this.deps.channels.listDirect(email, serverId),
      this.deps.reads.all(email),
    ]);
    let publicRows = initialPublicRows;
    if (serverId !== 'default' && publicRows.length === 0) {
      await this.deps.channels.create({
        id: `${serverId}:geral`,
        serverId,
        name: 'geral',
        kind: 'public',
        archived: false,
        position: 0,
        topic: 'Canal principal do servidor',
        viewTiers: [...ACCOUNT_TIERS],
        writeTiers: [...ACCOUNT_TIERS],
        allowedEmails: [],
        blockedEmails: [],
        createdBy: email,
        createdAt: this.now(),
      });
      publicRows = await this.deps.channels.listPublic(serverId);
    }
    const visiblePublic = publicRows.filter(
      (c) => !c.archived && (!tiers || canViewChannel(c, tiers, email)),
    );
    const rows = [...visiblePublic, ...directRows];

    // Quem nunca abriu um canal começa "em dia": só o que vier depois conta.
    const now = this.now();
    for (const row of rows) {
      if (!reads.has(row.id)) {
        reads.set(row.id, now);
        await this.deps.reads.set(email, row.id, now);
      }
    }

    return Promise.all(
      rows.map(async (row): Promise<ChannelInfo> => {
        const counts = await this.deps.chat.countSince(
          row.id,
          reads.get(row.id) ?? now,
          email,
        );
        return {
          id: row.id,
          name: row.name,
          kind: row.kind,
          archived: row.archived,
          ...(row.position !== undefined ? { position: row.position } : {}),
          ...(row.topic ? { topic: row.topic } : {}),
          ...(row.viewTiers ? { viewTiers: row.viewTiers } : {}),
          ...(row.writeTiers ? { writeTiers: row.writeTiers } : {}),
          ...(row.allowedEmails?.length
            ? { allowedEmails: row.allowedEmails }
            : {}),
          ...(row.blockedEmails?.length
            ? { blockedEmails: row.blockedEmails }
            : {}),
          members: await this.membersOf(row),
          ...counts,
        };
      }),
    );
  }

  /** Resumo de mensagens não lidas e menções de um usuário em um servidor (sem alterar read-state). */
  async unreadSummary(
    email: string,
    serverId = 'default',
    tiers?: readonly AccountTier[],
    fallbackSinceByChannel?: Readonly<Record<string, number>>,
  ): Promise<{ unread: number; mentions: number }> {
    const [publicRows, directRows, reads] = await Promise.all([
      this.deps.channels.listPublic(serverId),
      this.deps.channels.listDirect(email, serverId),
      this.deps.reads.all(email),
    ]);
    const visiblePublic = publicRows.filter(
      (c) => !c.archived && (!tiers || canViewChannel(c, tiers, email)),
    );
    const rows = [...visiblePublic, ...directRows];
    let unread = 0;
    let mentions = 0;
    await Promise.all(
      rows.map(async (row) => {
        const readAt = reads.get(row.id);
        const fallback = fallbackSinceByChannel?.[row.id];
        const since =
          readAt !== undefined
            ? readAt
            : fallback !== undefined
              ? fallback
              : row.kind === 'dm'
                ? 0
                : undefined;
        if (since === undefined) return;
        const counts = await this.deps.chat.countSince(row.id, since, email);
        unread += counts.unread;
        mentions += counts.mentions;
      }),
    );
    return { unread, mentions };
  }

  /** Metadados do canal após validar o identificador no repositório. */
  channelById(channelId: string): Promise<ChannelRow | undefined> {
    return this.deps.channels.get(channelId);
  }

  /** As últimas mensagens de cada canal que a pessoa vê. */
  async history(
    email: string,
    tiers?: readonly AccountTier[],
    serverId = 'default',
  ): Promise<ChatMessage[]> {
    const channels = await this.channelsFor(email, tiers, serverId);
    return this.deps.chat.recentRoots(
      channels.map((c) => c.id),
      CHAT_HISTORY_LIMIT,
    );
  }

  /**
   * Grava e devolve a mensagem. `emails` lista quem deve recebê-la quando o
   * canal é uma conversa direta; `restrictedAccess` indica que o canal público
   * tem visibilidade restrita a cargos/membros específicos.
   */
  async send(
    sender: Sender,
    channelId: string,
    rawText: string,
    threadId?: string,
    options?: {
      attachmentIds?: readonly string[];
      poll?: CreateChatPollInput;
    },
  ): Promise<
    Result<{
      message: ChatMessage;
      emails?: string[];
      restrictedAccess?: Pick<
        ChannelAccess,
        'viewTiers' | 'allowedEmails' | 'blockedEmails'
      >;
      warning?: string;
    }>
  > {
    const text = rawText.trim().slice(0, CHAT_TEXT_MAX_LENGTH);
    const requestedIds = [...new Set(options?.attachmentIds ?? [])].slice(
      0,
      CHAT_MAX_ATTACHMENTS,
    );
    const hasRichContent = requestedIds.length > 0 || Boolean(options?.poll);
    if (!text && !hasRichContent) return fail('empty');

    const at = this.now();
    const last = this.lastSentAt.get(sender.email);
    if (last !== undefined && at - last < CHAT_MIN_INTERVAL_MS) {
      return fail('rate_limited');
    }

    const senderTiers = sender.tiers ?? (sender.tier ? [sender.tier] : null);
    const access = await this.access(
      sender.email,
      channelId,
      senderTiers ?? undefined,
    );
    if (!access.ok) return access;
    const channel = access.value;
    if (channel.archived) return fail('archived');
    if (
      channel.kind === 'public' &&
      senderTiers &&
      !canWriteInChannel(channel.writeTiers, senderTiers, channel, sender.email)
    ) {
      return fail('channel_read_only');
    }

    if (threadId) {
      const root = await this.deps.chat.byId(threadId);
      if (!root || root.channel !== channelId || root.threadId) {
        return fail('invalid_thread');
      }
    }

    let cleanText = text;
    let modWarning: string | undefined;
    if (text) {
      const mod = this.moderator.evaluate(sender.email, text, at);
      if (!mod.allowed) return fail(mod.code);
      cleanText = mod.text;
      modWarning = mod.warning;
    }

    let attachments: ChatAttachment[] = [];
    if (requestedIds.length > 0) {
      if (!this.deps.attachments) return fail('not_found');
      const records = await this.deps.attachments.listByIds(requestedIds);
      const valid = records.filter(
        (rec) =>
          rec.channelId === channelId &&
          rec.uploaderEmail === sender.email &&
          rec.messageId === null,
      );
      if (valid.length === 0 && !cleanText && !options?.poll) {
        return fail('not_found');
      }
      attachments = valid.map(recordToPublicAttachment);
    }

    const poll: ChatPoll | undefined = options?.poll
      ? {
          question: options.poll.question.trim(),
          multiSelect: Boolean(options.poll.multiSelect),
          options: options.poll.options.map((label, idx) => ({
            id: `opt-${idx + 1}`,
            label: label.trim(),
            votes: [],
          })),
        }
      : undefined;

    this.lastSentAt.set(sender.email, at);

    const members = dmMembers(channel.id);
    const mentions = cleanText
      ? await this.resolveMentions(cleanText, sender.email, members)
      : [];
    const messageId = this.newId();
    const message: ChatMessage = {
      id: messageId,
      channel: channelId,
      authorId: sender.email,
      author: sender.name,
      color: sender.color,
      text: cleanText,
      at,
      ...(threadId ? { threadId } : {}),
      mentions,
      replyCount: 0,
      ...(attachments.length > 0 ? { attachments } : {}),
      ...(poll ? { poll } : {}),
    };
    await this.deps.chat.save(message);
    if (attachments.length > 0 && this.deps.attachments) {
      await this.deps.attachments.bindToMessage(
        attachments.map((a) => a.id),
        messageId,
      );
    }
    await this.deps.reads.set(sender.email, channelId, at);

    const isRestrictedPublic =
      channel.kind === 'public' &&
      ((channel.viewTiers !== undefined &&
        channel.viewTiers.length > 0 &&
        !ACCOUNT_TIERS.every((t) => channel.viewTiers!.includes(t))) ||
        (channel.blockedEmails?.length ?? 0) > 0);

    return ok({
      message,
      ...(members ? { emails: [...members] } : {}),
      ...(isRestrictedPublic
        ? {
            restrictedAccess: {
              viewTiers: channel.viewTiers,
              allowedEmails: channel.allowedEmails,
              blockedEmails: channel.blockedEmails,
            },
          }
        : {}),
      ...(modWarning ? { warning: modWarning } : {}),
    });
  }

  /** A conversa inteira: a mensagem que a abriu e as respostas. */
  async thread(
    email: string,
    threadId: string,
    tiers?: readonly AccountTier[],
  ): Promise<Result<ChatMessage[]>> {
    const root = await this.deps.chat.byId(threadId);
    if (!root || root.threadId) return fail('not_found');
    const access = await this.access(email, root.channel, tiers);
    if (!access.ok) return access;
    const replies = await this.deps.chat.replies(threadId);
    return ok([{ ...root, replyCount: replies.length }, ...replies]);
  }

  async markRead(
    email: string,
    channelId: string,
    tiers?: readonly AccountTier[],
  ): Promise<Result<null>> {
    const access = await this.access(email, channelId, tiers);
    if (!access.ok) return access;
    await this.deps.reads.set(email, channelId, this.now());
    return ok(null);
  }

  async createChannel(
    email: string,
    rawName: string,
    serverId = 'default',
  ): Promise<Result<ChannelInfo>> {
    const name = rawName.trim().toLowerCase();
    if (!CHANNEL_NAME_PATTERN.test(name)) return fail('invalid_name');
    const existingPublic = await this.deps.channels.listPublic(serverId);
    const nextPosition =
      existingPublic.reduce((max, c) => Math.max(max, c.position ?? 0), -1) + 1;
    const id = serverId === 'default' ? name : `${serverId}:${name}`;
    const created = await this.deps.channels.create({
      id,
      serverId,
      name,
      kind: 'public',
      archived: false,
      position: nextPosition,
      viewTiers: [...ACCOUNT_TIERS],
      writeTiers: [...ACCOUNT_TIERS],
      allowedEmails: [],
      blockedEmails: [],
      createdBy: email,
      createdAt: this.now(),
    });
    if (!created) return fail('name_taken');
    await this.deps.reads.set(email, id, this.now());
    return ok({
      id,
      name,
      kind: 'public',
      archived: false,
      position: nextPosition,
      viewTiers: [...ACCOUNT_TIERS],
      writeTiers: [...ACCOUNT_TIERS],
      members: [],
      unread: 0,
      mentions: 0,
    });
  }

  /** Só quem criou o canal ou um administrador arquiva. Em DM, qualquer membro pode fechar/apagar. */
  async archiveChannel(
    email: string,
    channelId: string,
    isAdmin: boolean,
  ): Promise<Result<null>> {
    const channel = await this.deps.channels.get(channelId);
    if (!channel) return fail('not_found');
    if (channel.kind === 'dm') {
      if (!dmMembers(channel.id)?.includes(email)) return fail('forbidden');
      await this.deps.channels.setArchived(channelId, true);
      return ok(null);
    }
    if (!isAdmin && channel.createdBy !== email) return fail('forbidden');
    await this.deps.channels.setArchived(channelId, true);
    return ok(null);
  }

  async editMessage(
    sender: Sender,
    channelId: string,
    messageId: string,
    rawText: string,
  ): Promise<
    Result<{
      message: ChatMessage;
      emails?: string[];
      restrictedAccess?: Pick<
        ChannelAccess,
        'viewTiers' | 'allowedEmails' | 'blockedEmails'
      >;
    }>
  > {
    const text = rawText.trim().slice(0, CHAT_TEXT_MAX_LENGTH);
    if (!text) return fail('empty');
    const existing = await this.deps.chat.byId(messageId);
    if (!existing || existing.channel !== channelId) return fail('not_found');
    if (existing.authorId !== sender.email) return fail('forbidden');
    if (existing.deletedAt) return fail('archived');

    const senderTiers = sender.tiers ?? (sender.tier ? [sender.tier] : null);
    const access = await this.access(
      sender.email,
      channelId,
      senderTiers ?? undefined,
    );
    if (!access.ok) return access;
    const channel = access.value;

    const mod = this.moderator.evaluate(sender.email, text, this.now());
    if (!mod.allowed) return fail(mod.code);

    const members = dmMembers(channel.id);
    const mentions = await this.resolveMentions(
      mod.text,
      sender.email,
      members,
    );
    const updated = await this.deps.chat.updateMessage?.(messageId, {
      text: mod.text,
      mentions,
      editedAt: this.now(),
    });
    if (!updated) return fail('not_found');

    const isRestrictedPublic =
      channel.kind === 'public' &&
      ((channel.viewTiers !== undefined &&
        channel.viewTiers.length > 0 &&
        !ACCOUNT_TIERS.every((t) => channel.viewTiers!.includes(t))) ||
        (channel.blockedEmails?.length ?? 0) > 0);

    return ok({
      message: updated,
      ...(members ? { emails: [...members] } : {}),
      ...(isRestrictedPublic
        ? {
            restrictedAccess: {
              viewTiers: channel.viewTiers,
              allowedEmails: channel.allowedEmails,
              blockedEmails: channel.blockedEmails,
            },
          }
        : {}),
    });
  }

  async deleteMessage(
    sender: Sender,
    channelId: string,
    messageId: string,
  ): Promise<
    Result<{
      message: ChatMessage;
      emails?: string[];
      restrictedAccess?: Pick<
        ChannelAccess,
        'viewTiers' | 'allowedEmails' | 'blockedEmails'
      >;
    }>
  > {
    const existing = await this.deps.chat.byId(messageId);
    if (!existing || existing.channel !== channelId) return fail('not_found');
    if (existing.authorId !== sender.email) return fail('forbidden');

    const senderTiers = sender.tiers ?? (sender.tier ? [sender.tier] : null);
    const access = await this.access(
      sender.email,
      channelId,
      senderTiers ?? undefined,
    );
    if (!access.ok) return access;
    const channel = access.value;

    const updated = await this.deps.chat.updateMessage?.(messageId, {
      text: '',
      mentions: [],
      attachments: [],
      poll: null,
      pinnedAt: null,
      pinnedBy: null,
      deletedAt: this.now(),
    });
    if (!updated) return fail('not_found');

    const members = dmMembers(channel.id);
    const isRestrictedPublic =
      channel.kind === 'public' &&
      ((channel.viewTiers !== undefined &&
        channel.viewTiers.length > 0 &&
        !ACCOUNT_TIERS.every((t) => channel.viewTiers!.includes(t))) ||
        (channel.blockedEmails?.length ?? 0) > 0);

    return ok({
      message: updated,
      ...(members ? { emails: [...members] } : {}),
      ...(isRestrictedPublic
        ? {
            restrictedAccess: {
              viewTiers: channel.viewTiers,
              allowedEmails: channel.allowedEmails,
              blockedEmails: channel.blockedEmails,
            },
          }
        : {}),
    });
  }

  /** Alterna uma reação com emoji do usuário na mensagem. */
  async toggleReaction(
    sender: Sender,
    channelId: string,
    messageId: string,
    rawEmoji: string,
  ): Promise<
    Result<{
      message: ChatMessage;
      emails?: string[];
      restrictedAccess?: Pick<
        ChannelAccess,
        'viewTiers' | 'allowedEmails' | 'blockedEmails'
      >;
    }>
  > {
    const emoji = rawEmoji.trim().slice(0, 16);
    if (!emoji) return fail('empty');
    const existing = await this.deps.chat.byId(messageId);
    if (!existing || existing.channel !== channelId || existing.deletedAt) {
      return fail('not_found');
    }
    const senderTiers = sender.tiers ?? (sender.tier ? [sender.tier] : null);
    const access = await this.access(
      sender.email,
      channelId,
      senderTiers ?? undefined,
    );
    if (!access.ok) return access;
    const channel = access.value;

    const current = (existing.reactions ?? []).map((r) => ({
      emoji: r.emoji,
      users: [...r.users],
    }));
    const idx = current.findIndex((r) => r.emoji === emoji);
    if (idx >= 0) {
      const target = current[idx]!;
      if (target.users.includes(sender.email)) {
        target.users = target.users.filter((u) => u !== sender.email);
        if (target.users.length === 0) current.splice(idx, 1);
      } else {
        target.users.push(sender.email);
      }
    } else if (current.length < 20) {
      current.push({ emoji, users: [sender.email] });
    }

    const updated = await this.deps.chat.updateMessage?.(messageId, {
      reactions: current,
    });
    if (!updated) return fail('not_found');

    const members = dmMembers(channel.id);
    const isRestrictedPublic =
      channel.kind === 'public' &&
      ((channel.viewTiers !== undefined &&
        channel.viewTiers.length > 0 &&
        !ACCOUNT_TIERS.every((t) => channel.viewTiers!.includes(t))) ||
        (channel.blockedEmails?.length ?? 0) > 0);
    return ok({
      message: updated,
      ...(members ? { emails: [...members] } : {}),
      ...(isRestrictedPublic
        ? {
            restrictedAccess: {
              viewTiers: channel.viewTiers,
              allowedEmails: channel.allowedEmails,
              blockedEmails: channel.blockedEmails,
            },
          }
        : {}),
    });
  }

  /** Registra ou remove o voto de um participante em uma enquete do chat. */
  async votePoll(
    sender: Sender,
    channelId: string,
    messageId: string,
    optionId: string,
  ): Promise<
    Result<{
      message: ChatMessage;
      emails?: string[];
      restrictedAccess?: Pick<
        ChannelAccess,
        'viewTiers' | 'allowedEmails' | 'blockedEmails'
      >;
    }>
  > {
    const existing = await this.deps.chat.byId(messageId);
    if (
      !existing ||
      existing.channel !== channelId ||
      existing.deletedAt ||
      !existing.poll
    ) {
      return fail('not_found');
    }
    const senderTiers = sender.tiers ?? (sender.tier ? [sender.tier] : null);
    const access = await this.access(
      sender.email,
      channelId,
      senderTiers ?? undefined,
    );
    if (!access.ok) return access;
    const channel = access.value;

    const targetOpt = existing.poll.options.find((o) => o.id === optionId);
    if (!targetOpt) return fail('not_found');
    const alreadyVoted = targetOpt.votes.includes(sender.email);

    const nextPoll: ChatPoll = {
      ...existing.poll,
      options: existing.poll.options.map((opt) => {
        if (opt.id === optionId) {
          return {
            ...opt,
            votes: alreadyVoted
              ? opt.votes.filter((v) => v !== sender.email)
              : [...opt.votes, sender.email],
          };
        }
        if (!existing.poll!.multiSelect && !alreadyVoted) {
          return {
            ...opt,
            votes: opt.votes.filter((v) => v !== sender.email),
          };
        }
        return { ...opt, votes: [...opt.votes] };
      }),
    };

    const updated = await this.deps.chat.updateMessage?.(messageId, {
      poll: nextPoll,
    });
    if (!updated) return fail('not_found');

    const members = dmMembers(channel.id);
    const isRestrictedPublic =
      channel.kind === 'public' &&
      ((channel.viewTiers !== undefined &&
        channel.viewTiers.length > 0 &&
        !ACCOUNT_TIERS.every((t) => channel.viewTiers!.includes(t))) ||
        (channel.blockedEmails?.length ?? 0) > 0);
    return ok({
      message: updated,
      ...(members ? { emails: [...members] } : {}),
      ...(isRestrictedPublic
        ? {
            restrictedAccess: {
              viewTiers: channel.viewTiers,
              allowedEmails: channel.allowedEmails,
              blockedEmails: channel.blockedEmails,
            },
          }
        : {}),
    });
  }

  /** Fixa ou desafixa uma mensagem importante no canal ou DM. */
  async setPinned(
    sender: Sender,
    channelId: string,
    messageId: string,
    pinned: boolean,
  ): Promise<
    Result<{
      message: ChatMessage;
      emails?: string[];
      restrictedAccess?: Pick<
        ChannelAccess,
        'viewTiers' | 'allowedEmails' | 'blockedEmails'
      >;
    }>
  > {
    const existing = await this.deps.chat.byId(messageId);
    if (!existing || existing.channel !== channelId || existing.deletedAt) {
      return fail('not_found');
    }
    const senderTiers = sender.tiers ?? (sender.tier ? [sender.tier] : null);
    const access = await this.access(
      sender.email,
      channelId,
      senderTiers ?? undefined,
    );
    if (!access.ok) return access;
    const channel = access.value;

    const updated = await this.deps.chat.updateMessage?.(messageId, {
      pinnedAt: pinned ? this.now() : null,
      pinnedBy: pinned ? sender.email : null,
    });
    if (!updated) return fail('not_found');

    const members = dmMembers(channel.id);
    const isRestrictedPublic =
      channel.kind === 'public' &&
      ((channel.viewTiers !== undefined &&
        channel.viewTiers.length > 0 &&
        !ACCOUNT_TIERS.every((t) => channel.viewTiers!.includes(t))) ||
        (channel.blockedEmails?.length ?? 0) > 0);
    return ok({
      message: updated,
      ...(members ? { emails: [...members] } : {}),
      ...(isRestrictedPublic
        ? {
            restrictedAccess: {
              viewTiers: channel.viewTiers,
              allowedEmails: channel.allowedEmails,
              blockedEmails: channel.blockedEmails,
            },
          }
        : {}),
    });
  }

  async typingTargets(
    email: string,
    channelId: string,
    tiers?: readonly AccountTier[],
  ): Promise<
    Result<{
      emails?: string[];
      restrictedAccess?: Pick<
        ChannelAccess,
        'viewTiers' | 'allowedEmails' | 'blockedEmails'
      >;
    }>
  > {
    const access = await this.access(email, channelId, tiers);
    if (!access.ok) return access;
    const channel = access.value;
    const members = dmMembers(channel.id);
    const isRestrictedPublic =
      channel.kind === 'public' &&
      ((channel.viewTiers !== undefined &&
        channel.viewTiers.length > 0 &&
        !ACCOUNT_TIERS.every((t) => channel.viewTiers!.includes(t))) ||
        (channel.blockedEmails?.length ?? 0) > 0);
    return ok({
      ...(members ? { emails: [...members] } : {}),
      ...(isRestrictedPublic
        ? {
            restrictedAccess: {
              viewTiers: channel.viewTiers,
              allowedEmails: channel.allowedEmails,
              blockedEmails: channel.blockedEmails,
            },
          }
        : {}),
    });
  }

  /** Abre (ou reaproveita) a conversa direta com outra pessoa. */
  async openDirect(
    email: string,
    rawOther: string,
    serverId = 'default',
  ): Promise<Result<ChannelInfo>> {
    const other = normalizeEmail(rawOther);
    if (other === email) return fail('invalid_name');
    const profile = await this.deps.profiles.get(other);
    if (!profile) return fail('not_found');

    const id = dmChannelId(email, other, serverId);
    await this.deps.channels.create({
      id,
      serverId,
      name: id,
      kind: 'dm',
      archived: false,
      createdBy: email,
      createdAt: this.now(),
    });
    await this.deps.channels.setArchived(id, false);
    await this.deps.reads.set(email, id, this.now());
    const row = (await this.deps.channels.get(id))!;
    return ok({
      id,
      name: profile.name,
      kind: 'dm',
      archived: false,
      members: await this.membersOf(row),
      unread: 0,
      mentions: 0,
    });
  }

  /** Pessoas que já entraram no app, para escolher com quem conversar. */
  directory(limit = 200): Promise<Profile[]> {
    return this.deps.profiles.directory(limit);
  }

  // --- Internos -----------------------------------------------------------------

  private async access(
    email: string,
    channelId: string,
    tiers?: readonly AccountTier[],
  ): Promise<Result<ChannelRow>> {
    const channel = await this.deps.channels.get(channelId);
    if (!channel) return fail('not_found');
    if (channel.kind === 'dm' && !dmMembers(channel.id)?.includes(email)) {
      return fail('forbidden');
    }
    if (
      channel.kind === 'public' &&
      tiers &&
      !canViewChannel(channel, tiers, email)
    ) {
      return fail('forbidden');
    }
    return ok(channel);
  }

  private async membersOf(
    row: ChannelRow,
  ): Promise<{ email: string; name: string }[]> {
    const members = dmMembers(row.id);
    if (!members) return [];
    return Promise.all(
      members.map(async (email) => ({
        email,
        name: (await this.deps.profiles.get(email))?.name ?? emailHandle(email),
      })),
    );
  }

  private async resolveMentions(
    text: string,
    senderEmail: string,
    members: [string, string] | null,
  ): Promise<string[]> {
    const handles = extractMentionHandles(text);
    if (handles.length === 0) return [];
    const found = await this.deps.profiles.byHandles(handles);
    return found
      .map((p) => p.email)
      .filter((email) => email !== senderEmail)
      .filter((email) => !members || members.includes(email));
  }
}
