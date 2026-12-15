import { createHash, randomUUID } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import {
  canViewChannel,
  canWriteInChannel,
  dmMembers,
  type AccountTier,
  type ChatAttachment,
  type ChatAttachmentKind,
} from '../../shared/domain/index.js';
import { httpFail, ok, type HttpResult } from '../../shared/result.js';
import type { AttachmentStorage } from './attachment.storage.js';
import type {
  AttachmentRecord,
  AttachmentRepository,
  ChannelRepository,
} from './chat.repository.js';

export const ATTACHMENT_MAX_BYTES: Record<ChatAttachmentKind, number> = {
  image: 8 * 1024 * 1024, // 8 MB (imagens comprimidas em WebP costumam ficar < 400 KB)
  audio: 10 * 1024 * 1024, // 10 MB (~40 min de voz em Opus 32-48 kbps)
  file: 15 * 1024 * 1024, // 15 MB (documentos corporativos)
  video: 20 * 1024 * 1024, // 20 MB (vídeos curtos / gravações de tela)
};

export const ABSOLUTE_MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

const BLOCKED_EXTENSIONS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.com',
  '.msi',
  '.dll',
  '.scr',
  '.pif',
  '.vbs',
  '.ps1',
  '.sh',
  '.html',
  '.htm',
  '.xhtml',
  '.svg',
]);

const IMAGE_MIMES = new Set([
  'image/webp',
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/avif',
]);

const VIDEO_MIMES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);

const AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
  'audio/aac',
  'audio/x-m4a',
]);

const COMPRESSIBLE_DOC_MIMES = new Set([
  'text/plain',
  'text/csv',
  'text/markdown',
  'text/xml',
  'application/json',
  'application/xml',
  'application/pdf',
  'application/rtf',
  'application/sql',
  'application/x-yaml',
  'text/yaml',
  'application/msword',
  'application/vnd.ms-excel',
  'application/vnd.ms-powerpoint',
]);

const INLINE_SAFE_MIMES = new Set([
  ...IMAGE_MIMES,
  ...VIDEO_MIMES,
  ...AUDIO_MIMES,
  'application/pdf',
]);

const normalizeMime = (raw: string): string =>
  (raw.split(';')[0] ?? '').trim().toLowerCase() || 'application/octet-stream';

export const sanitizeAttachmentName = (raw: string): string => {
  const cleaned = raw
    .replace(/[/\\?%*:|"<>]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
  return cleaned || 'arquivo';
};

const extensionOf = (name: string): string => {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx).toLowerCase() : '';
};

/** Valida assinaturas mágicas para tipos binários conhecidos (evita MIME spoofing). */
export const verifyMagicBytes = (
  kind: ChatAttachmentKind,
  mime: string,
  data: Buffer,
): boolean => {
  if (data.length < 4) return kind === 'file';
  if (kind === 'image') {
    if (mime === 'image/png') {
      return (
        data[0] === 0x89 &&
        data[1] === 0x50 &&
        data[2] === 0x4e &&
        data[3] === 0x47
      );
    }
    if (mime === 'image/jpeg') {
      return data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
    }
    if (mime === 'image/gif') {
      const sig = data.subarray(0, 4).toString('ascii');
      return sig === 'GIF8';
    }
    if (mime === 'image/webp') {
      return (
        data.length >= 12 &&
        data.subarray(0, 4).toString('ascii') === 'RIFF' &&
        data.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    }
    if (mime === 'image/avif') {
      return (
        data.length >= 12 && data.subarray(4, 8).toString('ascii') === 'ftyp'
      );
    }
    return false;
  }
  if (kind === 'video') {
    if (mime === 'video/webm') {
      return (
        data[0] === 0x1a &&
        data[1] === 0x45 &&
        data[2] === 0xdf &&
        data[3] === 0xa3
      );
    }
    if (mime === 'video/mp4' || mime === 'video/quicktime') {
      return (
        data.length >= 12 && data.subarray(4, 8).toString('ascii') === 'ftyp'
      );
    }
    return false;
  }
  if (kind === 'audio') {
    if (mime === 'audio/webm') {
      return (
        data[0] === 0x1a &&
        data[1] === 0x45 &&
        data[2] === 0xdf &&
        data[3] === 0xa3
      );
    }
    if (mime === 'audio/ogg') {
      return data.subarray(0, 4).toString('ascii') === 'OggS';
    }
    if (mime === 'audio/mp4' || mime === 'audio/x-m4a') {
      return (
        data.length >= 12 && data.subarray(4, 8).toString('ascii') === 'ftyp'
      );
    }
    if (mime === 'audio/wav') {
      return (
        data.length >= 12 &&
        data.subarray(0, 4).toString('ascii') === 'RIFF' &&
        data.subarray(8, 12).toString('ascii') === 'WAVE'
      );
    }
    if (mime === 'audio/mpeg' || mime === 'audio/aac') {
      return (
        data.subarray(0, 3).toString('ascii') === 'ID3' ||
        (data[0] === 0xff && (data[1]! & 0xe0) === 0xe0)
      );
    }
    return false;
  }
  if (mime === 'application/pdf') {
    return data.subarray(0, 4).toString('ascii') === '%PDF';
  }
  return true;
};

export const inferAttachmentKind = (
  mime: string,
  requested?: string,
): ChatAttachmentKind => {
  if (requested === 'audio' && AUDIO_MIMES.has(mime)) return 'audio';
  if (IMAGE_MIMES.has(mime)) return 'image';
  if (VIDEO_MIMES.has(mime)) return 'video';
  if (AUDIO_MIMES.has(mime)) return 'audio';
  return 'file';
};

export const recordToPublicAttachment = (
  rec: AttachmentRecord,
): ChatAttachment => ({
  id: rec.id,
  kind: rec.kind,
  name: rec.name,
  mimeType: rec.mimeType,
  sizeBytes: rec.sizeBytes,
  ...(rec.originalSizeBytes && rec.originalSizeBytes > rec.sizeBytes
    ? { originalSizeBytes: rec.originalSizeBytes }
    : {}),
  url: `/api/chat/attachments/${encodeURIComponent(rec.id)}`,
  ...(rec.width ? { width: rec.width } : {}),
  ...(rec.height ? { height: rec.height } : {}),
  ...(rec.durationMs !== undefined ? { durationMs: rec.durationMs } : {}),
  ...(rec.waveform?.length ? { waveform: rec.waveform } : {}),
});

export type UploadAttachmentInput = {
  email: string;
  tiers?: readonly AccountTier[];
  channelId: string;
  serverId?: string;
  name: string;
  mimeType: string;
  requestedKind?: string;
  data: Buffer;
  originalSizeBytes?: number;
  width?: number;
  height?: number;
  durationMs?: number;
  waveform?: number[];
};

export type AttachmentDownloadPayload = {
  record: AttachmentRecord;
  data: Buffer;
  inline: boolean;
};

type Deps = {
  attachments: AttachmentRepository;
  channels: ChannelRepository;
  storage: AttachmentStorage;
  now?: () => number;
  newId?: () => string;
};

/**
 * Gerencia upload, validação de tipo/tamanho, compressão lossless (gzip para docs),
 * deduplicação por SHA-256 e download autorizado de anexos do chat.
 */
export class AttachmentService {
  private readonly deps: Deps;
  private readonly now: () => number;
  private readonly newId: () => string;

  constructor(deps: Deps) {
    this.deps = deps;
    this.now = deps.now ?? Date.now;
    this.newId = deps.newId ?? randomUUID;
  }

  async upload(
    input: UploadAttachmentInput,
  ): Promise<HttpResult<ChatAttachment>> {
    const channel = await this.deps.channels.get(input.channelId);
    if (!channel) return httpFail(404, 'not_found');
    if (channel.archived) return httpFail(400, 'archived');

    if (channel.kind === 'dm') {
      if (!dmMembers(channel.id)?.includes(input.email)) {
        return httpFail(403, 'forbidden');
      }
    } else if (
      input.tiers &&
      !canWriteInChannel(channel.writeTiers, input.tiers, channel, input.email)
    ) {
      return httpFail(403, 'channel_read_only');
    }

    if (input.data.length === 0) {
      return httpFail(400, 'empty_file');
    }

    const name = sanitizeAttachmentName(input.name);
    const ext = extensionOf(name);
    if (BLOCKED_EXTENSIONS.has(ext)) {
      return httpFail(400, 'unsupported_file_type');
    }

    const mimeType = normalizeMime(input.mimeType);
    if (mimeType === 'text/html' || mimeType === 'image/svg+xml') {
      return httpFail(400, 'unsupported_file_type');
    }

    const kind = inferAttachmentKind(mimeType, input.requestedKind);
    const maxBytes = ATTACHMENT_MAX_BYTES[kind];
    if (input.data.length > maxBytes) {
      return httpFail(413, 'file_too_large');
    }

    if (!verifyMagicBytes(kind, mimeType, input.data)) {
      return httpFail(400, 'invalid_file_content');
    }

    // Compressão lossless server-side (gzip) para documentos compressíveis (poupa 60-90% em disco)
    let storedBytes = input.data;
    let contentEncoding: 'identity' | 'gzip' = 'identity';
    if (
      kind === 'file' &&
      input.data.length >= 512 &&
      (COMPRESSIBLE_DOC_MIMES.has(mimeType) || mimeType.startsWith('text/'))
    ) {
      const zipped = gzipSync(input.data, { level: 6 });
      if (zipped.length < input.data.length * 0.95) {
        storedBytes = zipped;
        contentEncoding = 'gzip';
      }
    }

    const sha256 = createHash('sha256').update(storedBytes).digest('hex');
    const storageKey = `${sha256.slice(0, 2)}/${sha256}${contentEncoding === 'gzip' ? '.gz' : ''}`;

    const existing = await this.deps.attachments.findBySha256(sha256);
    if (!existing) {
      await this.deps.storage.put(storageKey, storedBytes);
    }

    const record: AttachmentRecord = {
      id: this.newId(),
      serverId: input.serverId ?? channel.serverId ?? 'default',
      channelId: channel.id,
      messageId: null,
      uploaderEmail: input.email,
      kind,
      name,
      mimeType,
      sizeBytes: input.data.length,
      originalSizeBytes:
        input.originalSizeBytes && input.originalSizeBytes > input.data.length
          ? input.originalSizeBytes
          : input.data.length,
      storedSizeBytes: storedBytes.length,
      contentEncoding,
      sha256,
      storageKey: existing?.storageKey ?? storageKey,
      ...(input.width && input.width > 0 ? { width: input.width } : {}),
      ...(input.height && input.height > 0 ? { height: input.height } : {}),
      ...(input.durationMs !== undefined && input.durationMs >= 0
        ? { durationMs: input.durationMs }
        : {}),
      ...(input.waveform?.length
        ? {
            waveform: input.waveform
              .slice(0, 48)
              .map((n) => Math.max(0, Math.min(100, Math.round(n)))),
          }
        : {}),
      createdAt: this.now(),
    };

    await this.deps.attachments.create(record);
    return ok(recordToPublicAttachment(record));
  }

  async download(
    id: string,
    email: string,
    tiers?: readonly AccountTier[],
    forceDownload = false,
  ): Promise<HttpResult<AttachmentDownloadPayload>> {
    const record = await this.deps.attachments.get(id);
    if (!record) return httpFail(404, 'not_found');

    const channel = await this.deps.channels.get(record.channelId);
    if (channel) {
      if (channel.kind === 'dm') {
        if (!dmMembers(channel.id)?.includes(email)) {
          return httpFail(403, 'forbidden');
        }
      } else if (tiers && !canViewChannel(channel, tiers, email)) {
        return httpFail(403, 'forbidden');
      }
    }

    const raw = await this.deps.storage.get(record.storageKey);
    if (!raw) return httpFail(404, 'not_found');

    const data = record.contentEncoding === 'gzip' ? gunzipSync(raw) : raw;
    const inline = !forceDownload && INLINE_SAFE_MIMES.has(record.mimeType);

    return ok({ record, data, inline });
  }
}
