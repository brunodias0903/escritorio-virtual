import type {
  AttachmentRecord,
  AttachmentRepository,
  ChatRepository,
} from '../../../modules/chat/chat.repository.js';
import type {
  ChatAttachment,
  ChatMessage,
  ChatPoll,
  ChatReaction,
} from '../../../shared/domain/index.js';

export class MemoryChatRepository implements ChatRepository {
  private readonly messages: ChatMessage[] = [];

  async save(message: ChatMessage) {
    if (this.messages.some((m) => m.id === message.id)) return;
    this.messages.push(message);
  }

  async byId(id: string) {
    return this.messages.find((m) => m.id === id);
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
    const idx = this.messages.findIndex((m) => m.id === id);
    if (idx < 0) return undefined;
    const prev = this.messages[idx]!;
    const next: ChatMessage = {
      ...prev,
      ...(patch.text !== undefined ? { text: patch.text } : {}),
      ...(patch.mentions !== undefined ? { mentions: patch.mentions } : {}),
      ...(patch.attachments !== undefined
        ? { attachments: patch.attachments }
        : {}),
      ...(patch.reactions !== undefined ? { reactions: patch.reactions } : {}),
      ...(patch.editedAt !== undefined ? { editedAt: patch.editedAt } : {}),
      ...(patch.deletedAt !== undefined ? { deletedAt: patch.deletedAt } : {}),
    };
    if (patch.poll === null) {
      delete next.poll;
    } else if (patch.poll !== undefined) {
      next.poll = patch.poll;
    }
    if (patch.pinnedAt === null) {
      delete next.pinnedAt;
    } else if (patch.pinnedAt !== undefined) {
      next.pinnedAt = patch.pinnedAt;
    }
    if (patch.pinnedBy === null) {
      delete next.pinnedBy;
    } else if (patch.pinnedBy !== undefined) {
      next.pinnedBy = patch.pinnedBy;
    }
    this.messages[idx] = next;
    return { ...next };
  }

  async recentRoots(channels: string[], limit: number) {
    return channels.flatMap((channel) =>
      this.messages
        .filter((m) => m.channel === channel && !m.threadId)
        .slice(-limit)
        .map((m) => ({
          ...m,
          replyCount: this.messages.filter((r) => r.threadId === m.id).length,
        })),
    );
  }

  async replies(threadId: string) {
    return this.messages.filter((m) => m.threadId === threadId);
  }

  async countSince(channel: string, since: number, email: string) {
    const fresh = this.messages.filter(
      (m) =>
        m.channel === channel &&
        m.at > since &&
        m.authorId !== email &&
        !m.deletedAt,
    );
    return {
      unread: fresh.length,
      mentions: fresh.filter((m) => m.mentions.includes(email)).length,
    };
  }
}

export class MemoryAttachmentRepository implements AttachmentRepository {
  private readonly records = new Map<string, AttachmentRecord>();

  async create(record: AttachmentRecord): Promise<void> {
    this.records.set(record.id, { ...record });
  }

  async get(id: string): Promise<AttachmentRecord | null> {
    const found = this.records.get(id);
    return found ? { ...found } : null;
  }

  async findBySha256(sha256: string): Promise<AttachmentRecord | null> {
    for (const rec of this.records.values()) {
      if (rec.sha256 === sha256) return { ...rec };
    }
    return null;
  }

  async listByIds(ids: readonly string[]): Promise<AttachmentRecord[]> {
    const out: AttachmentRecord[] = [];
    for (const id of ids) {
      const rec = this.records.get(id);
      if (rec) out.push({ ...rec });
    }
    return out;
  }

  async bindToMessage(
    ids: readonly string[],
    messageId: string,
  ): Promise<void> {
    for (const id of ids) {
      const rec = this.records.get(id);
      if (rec) {
        this.records.set(id, { ...rec, messageId });
      }
    }
  }
}
