import { z } from 'zod';
import { AppearanceSchema, EmoteSchema, StatusSchema } from './appearance.js';
import { ACCOUNT_TIERS } from './auth.js';
import { MeetingChatMessageSchema } from './calendar.js';
import { DeskConfigSchema, DeskInfoSchema } from './desks.js';
import { MapIdSchema } from './maps.js';
import { PersonSchema } from './people.js';

/** O nome que aparece é o completo (nome e sobrenome). */
export const NAME_MAX_LENGTH = 40;
export const DEFAULT_NAME = 'Anônimo';

/** Remove caracteres fora de letras, números, espaço, ".", "_" e "-" (o nickname pode ter ponto). */
export const sanitizeName = (raw: string): string =>
  raw
    .replace(/[^\p{L}\p{N} ._-]/gu, '')
    .trim()
    .slice(0, NAME_MAX_LENGTH) || DEFAULT_NAME;

export const PlayerSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: z.number().int().min(0).max(0xffffff),
  x: z.number(),
  y: z.number(),
  map: MapIdSchema,
  status: StatusSchema,
  appearance: AppearanceSchema,
  /** E-mail da pessoa: liga o avatar à mesinha que ela adotou. */
  email: z.string().optional(),
});
export type Player = z.infer<typeof PlayerSchema>;

// --- Chat -----------------------------------------------------------------------

export const DEFAULT_CHANNEL = 'geral';
/** Canais públicos criados na primeira subida (veja as migrações). */
export const SEED_CHANNELS = ['geral', 'projetos', 'aleatorio'] as const;
export const CHAT_TEXT_MAX_LENGTH = 4000;
export const CHAT_HISTORY_LIMIT = 100; // mensagens carregadas por canal
export const CHAT_MAX_ATTACHMENTS = 5;
export const CHANNEL_NAME_PATTERN = /^[a-z0-9][a-z0-9-]{1,29}$/;

export const CHAT_CODE_LANGUAGES = [
  'plaintext',
  'typescript',
  'javascript',
  'tsx',
  'python',
  'sql',
  'json',
  'html',
  'css',
  'bash',
  'go',
  'java',
  'csharp',
  'rust',
  'php',
  'yaml',
  'markdown',
] as const;
export type ChatCodeLanguage = (typeof CHAT_CODE_LANGUAGES)[number];

export const ChannelIdSchema = z.string().min(1).max(520);

export const ChatAttachmentKindSchema = z.enum([
  'image',
  'video',
  'audio',
  'file',
]);
export type ChatAttachmentKind = z.infer<typeof ChatAttachmentKindSchema>;

export const ChatAttachmentSchema = z.object({
  id: z.string(),
  kind: ChatAttachmentKindSchema,
  name: z.string().min(1).max(200),
  mimeType: z.string().min(1).max(120),
  sizeBytes: z.number().int().min(0),
  originalSizeBytes: z.number().int().min(0).optional(),
  url: z.string().min(1).max(500),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  durationMs: z.number().int().min(0).optional(),
  waveform: z.array(z.number().int().min(0).max(100)).max(48).optional(),
});
export type ChatAttachment = z.infer<typeof ChatAttachmentSchema>;

export const ChatReactionSchema = z.object({
  emoji: z.string().min(1).max(16),
  users: z.array(z.string()),
});
export type ChatReaction = z.infer<typeof ChatReactionSchema>;

export const ChatPollOptionSchema = z.object({
  id: z.string().min(1).max(40),
  label: z.string().trim().min(1).max(120),
  votes: z.array(z.string()).default([]),
});
export type ChatPollOption = z.infer<typeof ChatPollOptionSchema>;

export const ChatPollSchema = z.object({
  question: z.string().trim().min(1).max(200),
  multiSelect: z.boolean().default(false),
  options: z.array(ChatPollOptionSchema).min(2).max(6),
  closedAt: z.number().optional(),
});
export type ChatPoll = z.infer<typeof ChatPollSchema>;

export const CreateChatPollInputSchema = z.object({
  question: z.string().trim().min(2).max(200),
  multiSelect: z.boolean().optional().default(false),
  options: z.array(z.string().trim().min(1).max(120)).min(2).max(6),
});
export type CreateChatPollInput = z.infer<typeof CreateChatPollInputSchema>;

export const ChatMessageSchema = z.object({
  id: z.string(),
  channel: ChannelIdSchema,
  authorId: z.string(),
  author: z.string(),
  color: z.number().int().min(0).max(0xffffff),
  text: z.string(),
  at: z.number(), // milissegundos desde 1970
  /** Quando é resposta, o id da mensagem que abriu a conversa. */
  threadId: z.string().optional(),
  /** E-mails das pessoas mencionadas com @. */
  mentions: z.array(z.string()).default([]),
  /** Só nas mensagens que abrem conversa: quantas respostas têm. */
  replyCount: z.number().int().min(0).default(0),
  /** Anexos de imagem, vídeo, áudio ou documento. */
  attachments: z.array(ChatAttachmentSchema).optional(),
  /** Reações com emoji agrupadas por emoji. */
  reactions: z.array(ChatReactionSchema).optional(),
  /** Enquete interativa corporativa vinculada à mensagem. */
  poll: ChatPollSchema.optional(),
  /** Timestamp em que a mensagem foi fixada no canal/DM. */
  pinnedAt: z.number().optional(),
  /** E-mail de quem fixou a mensagem. */
  pinnedBy: z.string().optional(),
  /** Timestamp da última edição da mensagem. */
  editedAt: z.number().optional(),
  /** Timestamp de exclusão ("apagar para todos"). */
  deletedAt: z.number().optional(),
});
export type ChatMessage = z.infer<typeof ChatMessageSchema>;

export const ChannelInfoSchema = z.object({
  id: ChannelIdSchema,
  name: z.string(),
  kind: z.enum(['public', 'dm']),
  archived: z.boolean(),
  position: z.number().int().min(0).optional(),
  topic: z.string().optional(),
  viewTiers: z.array(z.enum(ACCOUNT_TIERS)).optional(),
  writeTiers: z.array(z.enum(ACCOUNT_TIERS)).optional(),
  allowedEmails: z.array(z.string()).optional(),
  blockedEmails: z.array(z.string()).optional(),
  /** Nas conversas diretas, as duas pessoas. */
  members: z.array(z.object({ email: z.string(), name: z.string() })),
  unread: z.number().int().min(0),
  mentions: z.number().int().min(0),
});
export type ChannelInfo = z.infer<typeof ChannelInfoSchema>;

// --- Cliente -> servidor ----------------------------------------------------------

export const ClientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('join'),
    token: z.string().max(2048),
    serverId: z.string().max(64).optional().default('default'),
  }),
  z.object({ type: z.literal('move'), x: z.number(), y: z.number() }),
  z.object({
    type: z.literal('chat'),
    channel: ChannelIdSchema,
    text: z.string(),
    threadId: z.string().max(80).optional(),
    attachmentIds: z
      .array(z.string().min(1).max(80))
      .max(CHAT_MAX_ATTACHMENTS)
      .optional(),
    poll: CreateChatPollInputSchema.optional(),
  }),
  z.object({
    type: z.literal('editChat'),
    channel: ChannelIdSchema,
    messageId: z.string().max(80),
    text: z.string(),
  }),
  z.object({
    type: z.literal('deleteChat'),
    channel: ChannelIdSchema,
    messageId: z.string().max(80),
  }),
  z.object({
    type: z.literal('reactChat'),
    channel: ChannelIdSchema,
    messageId: z.string().max(80),
    emoji: z.string().min(1).max(16),
  }),
  z.object({
    type: z.literal('votePoll'),
    channel: ChannelIdSchema,
    messageId: z.string().max(80),
    optionId: z.string().min(1).max(40),
  }),
  z.object({
    type: z.literal('pinChat'),
    channel: ChannelIdSchema,
    messageId: z.string().max(80),
    pinned: z.boolean(),
  }),
  z.object({
    type: z.literal('typing'),
    channel: ChannelIdSchema,
    typing: z.boolean(),
  }),
  z.object({ type: z.literal('status'), status: StatusSchema }),
  z.object({ type: z.literal('emote'), emote: EmoteSchema }),
  z.object({ type: z.literal('appearance'), appearance: AppearanceSchema }),
  /** Pede acesso à chamada da zona onde a pessoa está. */
  z.object({ type: z.literal('media') }),
  z.object({ type: z.literal('markRead'), channel: ChannelIdSchema }),
  z.object({ type: z.literal('thread'), threadId: z.string().max(80) }),
  /** Adota a mesinha em que a pessoa está. */
  z.object({ type: z.literal('deskAdopt'), deskId: z.string().max(40) }),
  /** Devolve a mesinha (só quem adotou, ou um administrador). */
  z.object({ type: z.literal('deskRelease'), deskId: z.string().max(40) }),
  /** Muda a decoração da mesinha (só quem adotou). */
  z.object({
    type: z.literal('deskConfig'),
    deskId: z.string().max(40),
    config: DeskConfigSchema,
  }),
  /** Move a própria mesinha para outra posição livre da sala (só quem adotou). */
  z.object({
    type: z.literal('deskMove'),
    deskId: z.string().max(40),
    col: z.number().int().min(0).max(60),
    row: z.number().int().min(0).max(60),
  }),
  /** Pede a lista de canais e conversas (com não lidas). */
  z.object({ type: z.literal('channels') }),
  z.object({ type: z.literal('createChannel'), name: z.string().max(60) }),
  z.object({ type: z.literal('archiveChannel'), id: ChannelIdSchema }),
  /** Abre (ou reaproveita) a conversa direta com outra pessoa. */
  z.object({ type: z.literal('openDm'), email: z.string().max(254) }),
  /** Pede a lista de pessoas para escolher com quem conversar. */
  z.object({ type: z.literal('directory') }),
  /** Pede a lista de pessoas: todas que já entraram, com o status de cada uma. */
  z.object({ type: z.literal('people') }),
  /** Assume o acesso ativo da conta neste dispositivo quando deslocado por outro. */
  z.object({ type: z.literal('takeover') }),
  /** Cutuca outro usuário online (da aba Pessoas ou da mesa bloqueada com o dono nela). */
  z.object({
    type: z.literal('nudge'),
    email: z.string().max(254),
    source: z.enum(['desk', 'people']).optional().default('people'),
  }),
  /** Reação ao vivo estilo Google Meet durante uma chamada de voz/vídeo. */
  z.object({
    type: z.literal('callReaction'),
    emoji: z.string().min(1).max(16),
  }),
]);
export type ClientMessage = z.infer<typeof ClientMessageSchema>;

// --- Servidor -> cliente ----------------------------------------------------------

export const ServerMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('init'),
    id: z.string(),
    map: MapIdSchema,
    players: z.array(PlayerSchema),
  }),
  z.object({ type: z.literal('joined'), player: PlayerSchema }),
  z.object({
    type: z.literal('moved'),
    id: z.string(),
    x: z.number(),
    y: z.number(),
  }),
  z.object({ type: z.literal('left'), id: z.string() }),
  z.object({ type: z.literal('correct'), x: z.number(), y: z.number() }),
  /** Mudança de sala (porta): a nova sala, a posição e quem está nela. */
  z.object({
    type: z.literal('map'),
    map: MapIdSchema,
    x: z.number(),
    y: z.number(),
    players: z.array(PlayerSchema),
  }),
  z.object({ type: z.literal('status'), id: z.string(), status: StatusSchema }),
  z.object({ type: z.literal('emote'), id: z.string(), emote: EmoteSchema }),
  z.object({
    type: z.literal('appearance'),
    id: z.string(),
    appearance: AppearanceSchema,
  }),
  z.object({ type: z.literal('chat'), message: ChatMessageSchema }),
  z.object({ type: z.literal('chatUpdated'), message: ChatMessageSchema }),
  z.object({
    type: z.literal('typing'),
    channel: ChannelIdSchema,
    userId: z.string(),
    name: z.string(),
    typing: z.boolean(),
  }),
  z.object({
    type: z.literal('history'),
    messages: z.array(ChatMessageSchema),
  }),
  z.object({
    type: z.literal('channels'),
    channels: z.array(ChannelInfoSchema),
  }),
  z.object({
    type: z.literal('thread'),
    threadId: z.string(),
    messages: z.array(ChatMessageSchema),
  }),
  z.object({
    type: z.literal('media'),
    /** Zona de chamada em que a pessoa está (ex.: "mesa-1"). */
    zone: z.string(),
    url: z.string(),
    token: z.string(),
  }),
  /** A pessoa está na estrada (fora de qualquer zona): não há chamada. */
  z.object({ type: z.literal('mediaNone') }),
  z.object({ type: z.literal('mediaUnavailable') }),
  /** A lista de canais mudou: peça de novo com `channels`. */
  z.object({ type: z.literal('channelsChanged') }),
  /** Atualização de mensagens não lidas em outro servidor onde o usuário é membro. */
  z.object({
    type: z.literal('serverUnread'),
    serverId: z.string(),
    unread: z.number().int().min(0),
    mentions: z.number().int().min(0),
  }),
  /** Eventos do calendário deste servidor mudaram: atualize a janela ativa. */
  z.object({
    type: z.literal('calendarChanged'),
    action: z
      .enum(['created', 'updated', 'cancelled', 'synced', 'rsvp'])
      .optional(),
    eventId: z.string().optional(),
    title: z.string().optional(),
    startsAt: z.number().int().optional(),
    endsAt: z.number().int().optional(),
    map: MapIdSchema.nullable().optional(),
    areaId: z.string().nullable().optional(),
    organizerEmail: z.string().optional(),
    actorEmail: z.string().optional(),
    affectedEmails: z.array(z.string()).optional(),
    newInvitees: z.array(z.string()).optional(),
    spaceName: z.string().nullable().optional(),
  }),
  /** Nova mensagem ou atualização de reação no chat persistido de uma reunião. */
  z.object({
    type: z.literal('meetingChat'),
    serverId: z.string(),
    eventId: z.string(),
    message: MeetingChatMessageSchema,
  }),
  /** Reação flutuante estilo Google Meet em uma chamada ativa. */
  z.object({
    type: z.literal('callReaction'),
    id: z.string(),
    from: z.string(),
    author: z.string(),
    emoji: z.string(),
    at: z.number().int(),
  }),
  z.object({ type: z.literal('channelOpened'), channel: ChannelInfoSchema }),
  z.object({
    type: z.literal('directory'),
    people: z.array(z.object({ email: z.string(), name: z.string() })),
  }),
  /** Algo que a pessoa pediu não pôde ser feito. `code` é um dos códigos de erro do app. */
  z.object({ type: z.literal('chatError'), code: z.string() }),
  /** Todas as mesinhas com dono, ao entrar. */
  z.object({ type: z.literal('desks'), desks: z.array(DeskInfoSchema) }),
  /** Uma mesinha mudou (adotada, decorada ou devolvida). */
  z.object({ type: z.literal('desk'), desk: DeskInfoSchema }),
  z.object({ type: z.literal('deskError'), code: z.string() }),
  /** A pessoa tentou entrar numa mesinha cheia. */
  z.object({ type: z.literal('zoneFull'), zone: z.string() }),
  /** A pessoa tentou entrar numa mesinha bloqueada pelo dono. */
  z.object({ type: z.literal('zoneLocked'), zone: z.string() }),
  /** A pessoa tentou entrar numa sala/mesa reservada para uma reunião da qual não participa. */
  z.object({
    type: z.literal('zoneReserved'),
    zone: z.string(),
    title: z.string().optional(),
    organizerEmail: z.string().optional(),
    endsAt: z.number().int().optional(),
  }),
  /** Todas as pessoas que já entraram, com o status de cada uma. */
  z.object({ type: z.literal('people'), people: z.array(PersonSchema) }),
  /** A conta foi assumida por outro dispositivo: pausa este dispositivo com opção de reassumir. */
  z.object({
    type: z.literal('sessionDisplaced'),
    reason: z.literal('other_device'),
  }),
  /** Aviso não bloqueante no novo dispositivo informando que a conta também está aberta em outro. */
  z.object({
    type: z.literal('multiDeviceNotice'),
    activeElsewhere: z.boolean(),
  }),
  /** A conta sofreu ação de moderação (banida, kickada, restringida ou removida) e foi desconectada. */
  z.object({
    type: z.literal('accountModerated'),
    action: z.enum(['banned', 'kicked', 'restricted', 'removed']),
    reason: z.string().optional(),
  }),
  /** Cargos/acessos da conta foram atualizados em tempo real no painel administrativo. */
  z.object({
    type: z.literal('accountUpdated'),
    tier: z.enum(ACCOUNT_TIERS),
    secondaryTiers: z.array(z.enum(ACCOUNT_TIERS)),
    admin: z.boolean(),
    role: z.string(),
  }),
  /** Outro usuário cutucou você para chamar atenção (mesa bloqueada ou aba Pessoas). */
  z.object({
    type: z.literal('nudged'),
    fromEmail: z.string(),
    fromName: z.string(),
    source: z.enum(['desk', 'people']),
  }),
  /** Confirmação ou recusa (offline/cooldown) enviada a quem cutucou. */
  z.object({
    type: z.literal('nudgeResult'),
    ok: z.boolean(),
    targetEmail: z.string().optional(),
    targetName: z.string().optional(),
    retryAfterMs: z.number().int().nonnegative().optional(),
    reason: z
      .enum(['sent', 'offline', 'cooldown', 'desk_not_ready'])
      .optional(),
  }),
]);
export type ServerMessage = z.infer<typeof ServerMessageSchema>;
