import type {
  AttachmentRecord,
  AttachmentRepository,
  ChatRepository,
} from '../../../modules/chat/chat.repository.js';
import {
  ChatAttachmentSchema,
  ChatPollSchema,
  ChatReactionSchema,
  type ChatAttachment,
  type ChatAttachmentKind,
  type ChatMessage,
  type ChatPoll,
  type ChatReaction,
} from '../../../shared/domain/index.js';
import type { SqlClient } from '../../database/sql-client.js';

type ChatRow = {
  id: string;
  channel: string;
  author_id: string;
  author: string;
  color: number;
  text: string;
  at: string | number;
  thread_id: string | null;
  mentions: string;
  attachments?: string | null;
  reactions?: string | null;
  poll?: string | null;
  pinned_at?: string | number | null;
  pinned_by?: string | null;
  reply_count?: string | number;
  edited_at?: string | number | null;
  deleted_at?: string | number | null;
};

const CHAT_COLUMNS =
  'id, channel, author_id, author, color, text, at, thread_id, mentions, attachments, reactions, poll, pinned_at, pinned_by, edited_at, deleted_at';

const parseMentions = (raw: string): string[] => {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
};

const parseAttachments = (raw?: string | null): ChatAttachment[] => {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const list: ChatAttachment[] = [];
    for (const item of parsed) {
      const res = ChatAttachmentSchema.safeParse(item);
      if (res.success) list.push(res.data);
    }
    return list;
  } catch {
    return [];
  }
};

const parseReactions = (raw?: string | null): ChatReaction[] => {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const list: ChatReaction[] = [];
    for (const item of parsed) {
      const res = ChatReactionSchema.safeParse(item);
      if (res.success) list.push(res.data);
    }
    return list;
  } catch {
    return [];
  }
};

const parsePoll = (raw?: string | null): ChatPoll | undefined => {
  if (!raw) return undefined;
  try {
    const parsed = ChatPollSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
};

const toMessage = (row: ChatRow): ChatMessage => {
  const attachments = parseAttachments(row.attachments);
  const reactions = parseReactions(row.reactions);
  const poll = parsePoll(row.poll);
  return {
    id: row.id,
    channel: row.channel,
    authorId: row.author_id,
    author: row.author,
    color: row.color,
    text: row.text,
    at: Number(row.at),
    ...(row.thread_id ? { threadId: row.thread_id } : {}),
    mentions: parseMentions(row.mentions),
    replyCount: Number(row.reply_count ?? 0),
    ...(attachments.length > 0 ? { attachments } : {}),
    ...(reactions.length > 0 ? { reactions } : {}),
    ...(poll ? { poll } : {}),
    ...(row.pinned_at ? { pinnedAt: Number(row.pinned_at) } : {}),
    ...(row.pinned_by ? { pinnedBy: row.pinned_by } : {}),
    ...(row.edited_at ? { editedAt: Number(row.edited_at) } : {}),
    ...(row.deleted_at ? { deletedAt: Number(row.deleted_at) } : {}),
  };
};

export class PgChatRepository implements ChatRepository {
  private readonly db: SqlClient;

  constructor(db: SqlClient) {
    this.db = db;
  }

  async save(message: ChatMessage) {
    await this.db.query(
      `INSERT INTO chat_messages (
         id, channel, author_id, author, color, text, at, thread_id, mentions,
         attachments, reactions, poll, pinned_at, pinned_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       ON CONFLICT (id) DO NOTHING`,
      [
        message.id,
        message.channel,
        message.authorId,
        message.author,
        message.color,
        message.text,
        message.at,
        message.threadId ?? null,
        JSON.stringify(message.mentions),
        JSON.stringify(message.attachments ?? []),
        JSON.stringify(message.reactions ?? []),
        message.poll ? JSON.stringify(message.poll) : null,
        message.pinnedAt ?? null,
        message.pinnedBy ?? null,
      ],
    );
  }

  async byId(id: string) {
    const { rows } = await this.db.query(
      `SELECT ${CHAT_COLUMNS} FROM chat_messages WHERE id = $1`,
      [id],
    );
    return rows[0] ? toMessage(rows[0] as ChatRow) : undefined;
  }

  async updateMessage(
    id: string,
    patch: {
      text?: string;
      mentions?: string[];
      attachments?: ChatAttachment[];
      reactions?: ChatReaction[];
      poll?: ChatPoll | null;
      pinnedAt?: number | null;
      pinnedBy?: string | null;
      editedAt?: number;
      deletedAt?: number;
    },
  ) {
    const existing = await this.byId(id);
    if (!existing) return undefined;
    const text = patch.text ?? existing.text;
    const mentions = patch.mentions ?? existing.mentions;
    const attachments = patch.attachments ?? existing.attachments ?? [];
    const reactions = patch.reactions ?? existing.reactions ?? [];
    const poll =
      patch.poll === null ? null : (patch.poll ?? existing.poll ?? null);
    const pinnedAt =
      patch.pinnedAt === null
        ? null
        : (patch.pinnedAt ?? existing.pinnedAt ?? null);
    const pinnedBy =
      patch.pinnedBy === null
        ? null
        : (patch.pinnedBy ?? existing.pinnedBy ?? null);
    const editedAt = patch.editedAt ?? existing.editedAt ?? null;
    const deletedAt = patch.deletedAt ?? existing.deletedAt ?? null;
    await this.db.query(
      `UPDATE chat_messages
       SET text = $2,
           mentions = $3,
           attachments = $4,
           reactions = $5,
           poll = $6,
           pinned_at = $7,
           pinned_by = $8,
           edited_at = $9,
           deleted_at = $10
       WHERE id = $1`,
      [
        id,
        text,
        JSON.stringify(mentions),
        JSON.stringify(attachments),
        JSON.stringify(reactions),
        poll ? JSON.stringify(poll) : null,
        pinnedAt,
        pinnedBy,
        editedAt,
        deletedAt,
      ],
    );
    const next: ChatMessage = {
      ...existing,
      text,
      mentions,
      ...(attachments.length > 0 ? { attachments } : {}),
      ...(reactions.length > 0 ? { reactions } : {}),
      ...(poll ? { poll } : {}),
      ...(pinnedAt !== null ? { pinnedAt } : {}),
      ...(pinnedBy !== null ? { pinnedBy } : {}),
      ...(editedAt !== null ? { editedAt } : {}),
      ...(deletedAt !== null ? { deletedAt } : {}),
    };
    if (attachments.length === 0) delete next.attachments;
    if (reactions.length === 0) delete next.reactions;
    if (!poll) delete next.poll;
    if (pinnedAt === null) delete next.pinnedAt;
    if (pinnedBy === null) delete next.pinnedBy;
    return next;
  }

  async recentRoots(channels: string[], limit: number) {
    const perChannel = await Promise.all(
      channels.map(async (channel) => {
        const { rows } = await this.db.query(
          `SELECT ${CHAT_COLUMNS} FROM chat_messages
           WHERE channel = $1 AND thread_id IS NULL
           ORDER BY at DESC, id DESC LIMIT $2`,
          [channel, limit],
        );
        const roots = (rows as ChatRow[]).reverse();
        if (roots.length === 0) return [];
        const ids = roots.map((row) => row.id);
        const placeholders = ids.map((_, index) => `$${index + 1}`).join(', ');
        const { rows: replyRows } = await this.db.query(
          `SELECT thread_id FROM chat_messages WHERE thread_id IN (${placeholders})`,
          ids,
        );
        const counts = new Map<string, number>();
        for (const reply of replyRows) {
          const threadId = reply.thread_id as string;
          counts.set(threadId, (counts.get(threadId) ?? 0) + 1);
        }
        return roots.map((row) =>
          toMessage({ ...row, reply_count: counts.get(row.id) ?? 0 }),
        );
      }),
    );
    return perChannel.flat();
  }

  async replies(threadId: string) {
    const { rows } = await this.db.query(
      `SELECT ${CHAT_COLUMNS} FROM chat_messages WHERE thread_id = $1 ORDER BY at, id`,
      [threadId],
    );
    return (rows as ChatRow[]).map(toMessage);
  }

  async countSince(channel: string, since: number, email: string) {
    const { rows } = await this.db.query(
      `SELECT ${CHAT_COLUMNS} FROM chat_messages
       WHERE channel = $1 AND at > $2 AND author_id <> $3 AND deleted_at IS NULL`,
      [channel, since, email],
    );
    const fresh = (rows as ChatRow[]).map(toMessage);
    return {
      unread: fresh.length,
      mentions: fresh.filter((m) => m.mentions.includes(email)).length,
    };
  }
}

const rowToAttachment = (row: Record<string, unknown>): AttachmentRecord => {
  let waveform: number[] | undefined;
  if (typeof row.waveform === 'string' && row.waveform) {
    try {
      const parsed: unknown = JSON.parse(row.waveform);
      if (Array.isArray(parsed)) {
        waveform = parsed.filter((n): n is number => typeof n === 'number');
      }
    } catch {
      waveform = undefined;
    }
  }
  return {
    id: String(row.id),
    serverId: String(row.server_id ?? 'default'),
    channelId: String(row.channel_id),
    messageId: row.message_id ? String(row.message_id) : null,
    uploaderEmail: String(row.uploader_email),
    kind: String(row.kind) as ChatAttachmentKind,
    name: String(row.name),
    mimeType: String(row.mime_type),
    sizeBytes: Number(row.size_bytes ?? 0),
    originalSizeBytes: Number(row.original_size_bytes ?? 0),
    storedSizeBytes: Number(row.stored_size_bytes ?? 0),
    contentEncoding: row.content_encoding === 'gzip' ? 'gzip' : 'identity',
    sha256: String(row.sha256),
    storageKey: String(row.storage_key),
    ...(row.width ? { width: Number(row.width) } : {}),
    ...(row.height ? { height: Number(row.height) } : {}),
    ...(row.duration_ms !== null && row.duration_ms !== undefined
      ? { durationMs: Number(row.duration_ms) }
      : {}),
    ...(waveform?.length ? { waveform } : {}),
    createdAt: Number(row.created_at ?? 0),
  };
};

export class PgAttachmentRepository implements AttachmentRepository {
  private readonly db: SqlClient;

  constructor(db: SqlClient) {
    this.db = db;
  }

  async create(record: AttachmentRecord): Promise<void> {
    await this.db.query(
      `INSERT INTO chat_attachments (
         id, server_id, channel_id, message_id, uploader_email, kind, name,
         mime_type, size_bytes, original_size_bytes, stored_size_bytes,
         content_encoding, sha256, storage_key, width, height, duration_ms,
         waveform, created_at
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
      [
        record.id,
        record.serverId,
        record.channelId,
        record.messageId,
        record.uploaderEmail,
        record.kind,
        record.name,
        record.mimeType,
        record.sizeBytes,
        record.originalSizeBytes,
        record.storedSizeBytes,
        record.contentEncoding,
        record.sha256,
        record.storageKey,
        record.width ?? null,
        record.height ?? null,
        record.durationMs ?? null,
        record.waveform ? JSON.stringify(record.waveform) : null,
        record.createdAt,
      ],
    );
  }

  async get(id: string): Promise<AttachmentRecord | null> {
    const { rows } = await this.db.query(
      'SELECT * FROM chat_attachments WHERE id = $1',
      [id],
    );
    return rows[0] ? rowToAttachment(rows[0]) : null;
  }

  async findBySha256(sha256: string): Promise<AttachmentRecord | null> {
    const { rows } = await this.db.query(
      'SELECT * FROM chat_attachments WHERE sha256 = $1 LIMIT 1',
      [sha256],
    );
    return rows[0] ? rowToAttachment(rows[0]) : null;
  }

  async listByIds(ids: readonly string[]): Promise<AttachmentRecord[]> {
    if (ids.length === 0) return [];
    const placeholders = ids.map((_, i) => `$${i + 1}`).join(', ');
    const { rows } = await this.db.query(
      `SELECT * FROM chat_attachments WHERE id IN (${placeholders})`,
      [...ids],
    );
    const byId = new Map(
      rows.map((r) => {
        const rec = rowToAttachment(r);
        return [rec.id, rec] as const;
      }),
    );
    return ids
      .map((id) => byId.get(id))
      .filter((r): r is AttachmentRecord => Boolean(r));
  }

  async bindToMessage(
    ids: readonly string[],
    messageId: string,
  ): Promise<void> {
    if (ids.length === 0) return;
    const placeholders = ids.map((_, i) => `$${i + 2}`).join(', ');
    await this.db.query(
      `UPDATE chat_attachments SET message_id = $1 WHERE id IN (${placeholders})`,
      [messageId, ...ids],
    );
  }
}
