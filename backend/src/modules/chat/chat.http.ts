import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AccountTier } from '../../shared/domain/index.js';
import type { AuthService } from '../auth/auth.service.js';
import {
  ABSOLUTE_MAX_UPLOAD_BYTES,
  type AttachmentService,
} from './attachment.service.js';

const bearer = (authorization: string | undefined): string | null => {
  const match = /^Bearer (\S+)$/.exec(authorization ?? '');
  return match?.[1] ?? null;
};

const sendJson = (res: ServerResponse, status: number, body: unknown): void => {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(body));
};

const readRawBody = (req: IncomingMessage, maxBytes: number): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('payload_too_large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });

const parseOptionalInt = (raw: string | null): number | undefined => {
  if (!raw) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : undefined;
};

const parseWaveform = (raw: string | null): number[] | undefined => {
  if (!raw) return undefined;
  const nums = raw
    .split(',')
    .map((part) => Number(part.trim()))
    .filter((n) => Number.isFinite(n) && n >= 0 && n <= 100)
    .slice(0, 48);
  return nums.length > 0 ? nums : undefined;
};

const parseRange = (
  rangeHeader: string | undefined,
  total: number,
): { start: number; end: number } | null => {
  if (!rangeHeader || !rangeHeader.startsWith('bytes=')) return null;
  const spec = rangeHeader.slice(6).split(',')[0]?.trim();
  if (!spec) return null;
  const [rawStart, rawEnd] = spec.split('-');
  if (rawStart === '' && rawEnd) {
    const suffix = Number(rawEnd);
    if (!Number.isFinite(suffix) || suffix <= 0) return null;
    const start = Math.max(0, total - suffix);
    return { start, end: total - 1 };
  }
  const start = Number(rawStart);
  const end = rawEnd ? Number(rawEnd) : total - 1;
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    start >= total ||
    end < start
  ) {
    return null;
  }
  return { start, end: Math.min(end, total - 1) };
};

export type ChatAttachmentHttpDeps = {
  auth: AuthService;
  attachments: AttachmentService;
  resolveTiers?: (email: string, serverId: string) => Promise<AccountTier[]>;
};

/**
 * Rotas binárias de upload/download de anexos do chat (`/api/chat/attachments`).
 * Retorna `true` se a requisição foi tratada, ou `false` para seguir no fluxo JSON padrão.
 */
export const handleChatAttachmentRequest = async (
  deps: ChatAttachmentHttpDeps,
  req: IncomingMessage,
  res: ServerResponse,
  parsedUrl: URL,
): Promise<boolean> => {
  const path = parsedUrl.pathname;
  if (!path.startsWith('/api/chat/attachments')) return false;

  const method = req.method ?? 'GET';

  if (path === '/api/chat/attachments') {
    if (method !== 'POST') {
      sendJson(res, 405, { error: 'method_not_allowed' });
      return true;
    }
    const token = bearer(req.headers.authorization);
    const claims = token ? await deps.auth.authenticate(token) : null;
    if (!claims) {
      sendJson(res, 401, { error: 'unauthorized' });
      return true;
    }
    const channelId = parsedUrl.searchParams.get('channel')?.trim() ?? '';
    const serverId =
      parsedUrl.searchParams.get('serverId')?.trim() || 'default';
    const name = parsedUrl.searchParams.get('name')?.trim() || 'arquivo';
    const requestedKind =
      parsedUrl.searchParams.get('kind')?.trim() || undefined;
    if (!channelId) {
      sendJson(res, 400, { error: 'invalid_request' });
      return true;
    }

    let data: Buffer;
    try {
      data = await readRawBody(req, ABSOLUTE_MAX_UPLOAD_BYTES);
    } catch (error) {
      const tooLarge =
        error instanceof Error && error.message === 'payload_too_large';
      sendJson(res, tooLarge ? 413 : 400, {
        error: tooLarge ? 'file_too_large' : 'invalid_request',
      });
      return true;
    }

    const tiers = deps.resolveTiers
      ? await deps.resolveTiers(claims.email, serverId)
      : undefined;

    const result = await deps.attachments.upload({
      email: claims.email,
      tiers,
      channelId,
      serverId,
      name,
      mimeType: String(
        req.headers['content-type'] ?? 'application/octet-stream',
      ),
      requestedKind,
      data,
      originalSizeBytes: parseOptionalInt(
        parsedUrl.searchParams.get('originalSize'),
      ),
      width: parseOptionalInt(parsedUrl.searchParams.get('width')),
      height: parseOptionalInt(parsedUrl.searchParams.get('height')),
      durationMs: parseOptionalInt(parsedUrl.searchParams.get('durationMs')),
      waveform: parseWaveform(parsedUrl.searchParams.get('waveform')),
    });

    if (!result.ok) {
      sendJson(res, result.status, { error: result.error });
      return true;
    }
    sendJson(res, 201, { attachment: result.value });
    return true;
  }

  const itemMatch = /^\/api\/chat\/attachments\/([^/]+)$/.exec(path);
  if (itemMatch) {
    if (method !== 'GET' && method !== 'HEAD') {
      sendJson(res, 405, { error: 'method_not_allowed' });
      return true;
    }
    const token =
      bearer(req.headers.authorization) ??
      parsedUrl.searchParams.get('token')?.trim() ??
      null;
    const claims = token ? await deps.auth.authenticate(token) : null;
    if (!claims) {
      sendJson(res, 401, { error: 'unauthorized' });
      return true;
    }
    const id = decodeURIComponent(itemMatch[1]!);
    const forceDownload = parsedUrl.searchParams.get('download') === '1';
    const serverId =
      parsedUrl.searchParams.get('serverId')?.trim() || 'default';
    const tiers = deps.resolveTiers
      ? await deps.resolveTiers(claims.email, serverId)
      : undefined;

    const result = await deps.attachments.download(
      id,
      claims.email,
      tiers,
      forceDownload,
    );
    if (!result.ok) {
      sendJson(res, result.status, { error: result.error });
      return true;
    }

    const { record, data, inline } = result.value;
    const total = data.length;
    const disposition = `${inline ? 'inline' : 'attachment'}; filename="${record.name.replace(/"/g, '')}"`;
    const commonHeaders: Record<string, string | number> = {
      'Content-Type': record.mimeType,
      'Content-Disposition': disposition,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=86400, immutable',
      'X-Content-Type-Options': 'nosniff',
    };

    const range = parseRange(req.headers.range, total);
    if (req.headers.range && !range) {
      res.writeHead(416, {
        'Content-Range': `bytes */${total}`,
      });
      res.end();
      return true;
    }

    if (range) {
      const slice = data.subarray(range.start, range.end + 1);
      res.writeHead(206, {
        ...commonHeaders,
        'Content-Range': `bytes ${range.start}-${range.end}/${total}`,
        'Content-Length': slice.length,
      });
      res.end(method === 'HEAD' ? undefined : slice);
      return true;
    }

    res.writeHead(200, {
      ...commonHeaders,
      'Content-Length': total,
    });
    res.end(method === 'HEAD' ? undefined : data);
    return true;
  }

  sendJson(res, 404, { error: 'not_found' });
  return true;
};
