import type {
  AccountTier,
  ChatAttachment,
  ChatAttachmentKind,
  ChatMessage,
  ChatPoll,
  ChatReaction,
} from '../../shared/domain/index.js';

export type AttachmentRecord = {
  id: string;
  serverId: string;
  channelId: string;
  messageId: string | null;
  uploaderEmail: string;
  kind: ChatAttachmentKind;
  name: string;
  mimeType: string;
  sizeBytes: number;
  originalSizeBytes: number;
  storedSizeBytes: number;
  contentEncoding: 'identity' | 'gzip';
  sha256: string;
  storageKey: string;
  width?: number;
  height?: number;
  durationMs?: number;
  waveform?: number[];
  createdAt: number;
};

export interface AttachmentRepository {
  create(record: AttachmentRecord): Promise<void>;
  get(id: string): Promise<AttachmentRecord | null>;
  findBySha256(sha256: string): Promise<AttachmentRecord | null>;
  listByIds(ids: readonly string[]): Promise<AttachmentRecord[]>;
  bindToMessage(ids: readonly string[], messageId: string): Promise<void>;
}

export type ChannelRow = {
  id: string;
  serverId?: string;
  name: string;
  kind: 'public' | 'dm';
  archived: boolean;
  position?: number;
  topic?: string;
  viewTiers?: AccountTier[];
  writeTiers?: AccountTier[];
  allowedEmails?: string[];
  blockedEmails?: string[];
  createdBy: string | null;
  createdAt: number;
};

/** Canais públicos e conversas diretas. */
export interface ChannelRepository {
  get(id: string): Promise<ChannelRow | undefined>;
  /** Canais públicos (inclusive arquivados). Conversas diretas ficam de fora. */
  listPublic(serverId?: string): Promise<ChannelRow[]>;
  /** Conversas diretas que têm este e-mail como uma das pessoas. */
  listDirect(email: string, serverId?: string): Promise<ChannelRow[]>;
  /** Cria o canal. Devolve false se o id ou o nome já existe. */
  create(channel: ChannelRow): Promise<boolean>;
  setArchived(id: string, archived: boolean): Promise<boolean>;
  updateConfig?(
    id: string,
    patch: {
      topic?: string;
      viewTiers?: AccountTier[];
      writeTiers?: AccountTier[];
      allowedEmails?: string[];
      blockedEmails?: string[];
      archived?: boolean;
    },
  ): Promise<boolean>;
  reorder?(orderedIds: string[], serverId?: string): Promise<void>;
  delete?(id: string): Promise<boolean>;
}

/** Histórico de mensagens do chat. */
export interface ChatRepository {
  /** Grava a mensagem. Gravar o mesmo id duas vezes não duplica. */
  save(message: ChatMessage): Promise<void>;
  byId(id: string): Promise<ChatMessage | undefined>;
  updateMessage?(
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
  ): Promise<ChatMessage | undefined>;
  /**
   * As últimas `limit` mensagens que abrem conversa em cada canal, da mais
   * antiga para a mais nova, já com o número de respostas.
   */
  recentRoots(channels: string[], limit: number): Promise<ChatMessage[]>;
  /** Respostas de uma conversa, da mais antiga para a mais nova. */
  replies(threadId: string): Promise<ChatMessage[]>;
  /** Mensagens de outras pessoas depois de `since`, e quantas citam `email`. */
  countSince(
    channel: string,
    since: number,
    email: string,
  ): Promise<{ unread: number; mentions: number }>;
}

/** Até onde cada pessoa leu cada canal. */
export interface ReadStateRepository {
  all(email: string): Promise<Map<string, number>>;
  set(email: string, channel: string, readAt: number): Promise<void>;
}
