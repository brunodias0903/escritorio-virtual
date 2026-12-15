import { z } from 'zod';

import {
  ApiErrorSchema,
  ChatAttachmentSchema,
  type ChatAttachment,
  type ChatAttachmentKind,
} from '@/shared/domain';

export type ChatApiResult<T> =
  { ok: true; data: T } | { ok: false; error: string };

const UploadResponseSchema = z.object({
  attachment: ChatAttachmentSchema,
});

export type UploadAttachmentParams = {
  channel: string;
  serverId?: string;
  name: string;
  mimeType: string;
  kind?: ChatAttachmentKind;
  blob: Blob;
  originalSizeBytes?: number;
  width?: number;
  height?: number;
  durationMs?: number;
  waveform?: number[];
};

export function createChatApi({ baseUrl }: { baseUrl: string }) {
  return {
    uploadAttachment: async (
      token: string,
      params: UploadAttachmentParams,
    ): Promise<ChatApiResult<ChatAttachment>> => {
      const qs = new URLSearchParams({
        channel: params.channel,
        name: params.name,
      });
      if (params.serverId) qs.set('serverId', params.serverId);
      if (params.kind) qs.set('kind', params.kind);
      if (params.originalSizeBytes) {
        qs.set('originalSize', String(params.originalSizeBytes));
      }
      if (params.width) qs.set('width', String(params.width));
      if (params.height) qs.set('height', String(params.height));
      if (params.durationMs !== undefined) {
        qs.set('durationMs', String(Math.round(params.durationMs)));
      }
      if (params.waveform && params.waveform.length > 0) {
        qs.set('waveform', params.waveform.join(','));
      }

      const controller = new AbortController();
      const timer = globalThis.setTimeout(() => controller.abort(), 90_000);
      try {
        const res = await fetch(
          `${baseUrl}/api/chat/attachments?${qs.toString()}`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': params.mimeType || 'application/octet-stream',
            },
            body: params.blob,
            signal: controller.signal,
          },
        );
        const raw: unknown = await res.json().catch(() => null);
        if (!res.ok) {
          const err = ApiErrorSchema.safeParse(raw);
          return {
            ok: false,
            error: err.success ? err.data.error : 'server_error',
          };
        }
        const parsed = UploadResponseSchema.safeParse(raw);
        if (!parsed.success) return { ok: false, error: 'server_error' };
        return { ok: true, data: parsed.data.attachment };
      } catch {
        return { ok: false, error: 'network' };
      } finally {
        globalThis.clearTimeout(timer);
      }
    },

    attachmentUrl: (
      relativeUrl: string,
      token: string,
      options?: { download?: boolean; serverId?: string },
    ): string => {
      const full = relativeUrl.startsWith('http')
        ? relativeUrl
        : `${baseUrl}${relativeUrl}`;
      const sep = full.includes('?') ? '&' : '?';
      const qs = new URLSearchParams({ token });
      if (options?.download) qs.set('download', '1');
      if (options?.serverId) qs.set('serverId', options.serverId);
      return `${full}${sep}${qs.toString()}`;
    },
  };
}

export type ChatApi = ReturnType<typeof createChatApi>;
