import { mkdtemp, rm } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { newDb } from 'pg-mem';
import { describe, expect, it } from 'vitest';
import { loadMigrations, runMigrations } from '../../infra/database/migrate.js';
import type { SqlClient } from '../../infra/database/sql-client.js';
import {
  MemoryAttachmentRepository,
  MemoryChannelRepository,
  MemoryLocalAccountRepository,
  MemoryRateLimiter,
  MemoryRevocations,
} from '../../infra/persistence/memory/index.js';
import {
  PgAttachmentRepository,
  PgChannelRepository,
  PgChatRepository,
  PgProfileRepository,
  PgReadStateRepository,
} from '../../infra/persistence/postgres/index.js';
import { parseAccountAccess } from '../../shared/domain/index.js';
import { AuthService } from '../auth/auth.service.js';
import { AttachmentService, verifyMagicBytes } from './attachment.service.js';
import {
  LocalDiskAttachmentStorage,
  MemoryAttachmentStorage,
} from './attachment.storage.js';
import { handleChatAttachmentRequest } from './chat.http.js';
import { ChatService } from './chat.service.js';

const TEST_SIGNING_KEY = 'unit-test-key-'.repeat(4);
const WEBP_BYTES = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.alloc(4),
  Buffer.from('WEBP'),
  Buffer.from('VP8 '),
  Buffer.alloc(16),
]);
const WEBM_BYTES = Buffer.concat([
  Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
  Buffer.alloc(32),
]);
const MP4_BYTES = Buffer.concat([
  Buffer.alloc(4),
  Buffer.from('ftypisom'),
  Buffer.alloc(32),
]);

describe('AttachmentService & LocalDiskAttachmentStorage', () => {
  it('valida magic bytes, bloqueia executáveis, comprime docs com gzip e deduplica por SHA-256', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ev-uploads-'));
    try {
      const storage = new LocalDiskAttachmentStorage(dir);
      const channels = new MemoryChannelRepository();
      const attachments = new MemoryAttachmentRepository();
      const service = new AttachmentService({ attachments, channels, storage });

      // Bloqueia extensões perigosas e HTML/SVG
      const blocked = await service.upload({
        email: 'ana@empresa.com',
        channelId: 'geral',
        name: 'virus.exe',
        mimeType: 'application/octet-stream',
        data: Buffer.from('MZ123456'),
      });
      expect(blocked).toEqual({
        ok: false,
        status: 400,
        error: 'unsupported_file_type',
      });

      const badMagic = await service.upload({
        email: 'ana@empresa.com',
        channelId: 'geral',
        name: 'fake.png',
        mimeType: 'image/png',
        data: Buffer.from('nao-e-png-de-verdade'),
      });
      expect(badMagic).toEqual({
        ok: false,
        status: 400,
        error: 'invalid_file_content',
      });

      // Documento grande em texto/JSON é comprimido com gzip e descomprimido no download
      const bigJson = Buffer.from(
        JSON.stringify({
          rows: Array.from({ length: 200 }, (_, i) => ({
            i,
            label: 'relatorio-empresarial',
          })),
        }),
      );
      const doc1 = await service.upload({
        email: 'ana@empresa.com',
        channelId: 'geral',
        name: 'relatorio.json',
        mimeType: 'application/json',
        data: bigJson,
      });
      expect(doc1.ok).toBe(true);
      if (!doc1.ok) return;
      const savedRec = await attachments.get(doc1.value.id);
      expect(savedRec?.contentEncoding).toBe('gzip');
      expect(savedRec!.storedSizeBytes).toBeLessThan(bigJson.length * 0.4);

      // Segundo upload idêntico reutiliza a mesma storageKey (deduplicação SHA-256)
      const doc2 = await service.upload({
        email: 'bia@empresa.com',
        channelId: 'geral',
        name: 'copia.json',
        mimeType: 'application/json',
        data: bigJson,
      });
      expect(doc2.ok).toBe(true);
      if (!doc2.ok) return;
      const savedRec2 = await attachments.get(doc2.value.id);
      expect(savedRec2?.storageKey).toBe(savedRec?.storageKey);

      const downloaded = await service.download(
        doc1.value.id,
        'bia@empresa.com',
      );
      expect(downloaded.ok).toBe(true);
      if (downloaded.ok) {
        expect(downloaded.value.data.equals(bigJson)).toBe(true);
        expect(downloaded.value.inline).toBe(false);
      }

      // Imagem WebP válida e áudio Opus WebM com waveform
      const img = await service.upload({
        email: 'ana@empresa.com',
        channelId: 'geral',
        name: 'foto.webp',
        mimeType: 'image/webp',
        data: WEBP_BYTES,
        originalSizeBytes: 500_000,
        width: 1280,
        height: 720,
      });
      expect(img.ok).toBe(true);
      if (img.ok) {
        expect(img.value.kind).toBe('image');
        expect(img.value.originalSizeBytes).toBe(500_000);
      }

      const voice = await service.upload({
        email: 'ana@empresa.com',
        channelId: 'geral',
        name: 'audio.webm',
        mimeType: 'audio/webm;codecs=opus',
        requestedKind: 'audio',
        data: WEBM_BYTES,
        durationMs: 12_400,
        waveform: [15, 40, 80, 30],
      });
      expect(voice.ok).toBe(true);
      if (voice.ok) {
        expect(voice.value.kind).toBe('audio');
        expect(voice.value.durationMs).toBe(12_400);
        expect(voice.value.waveform).toEqual([15, 40, 80, 30]);
      }

      expect(verifyMagicBytes('video', 'video/mp4', MP4_BYTES)).toBe(true);
      expect(verifyMagicBytes('video', 'video/quicktime', MP4_BYTES)).toBe(
        true,
      );
      expect(verifyMagicBytes('video', 'video/webm', WEBM_BYTES)).toBe(true);
      expect(
        verifyMagicBytes('audio', 'audio/ogg', Buffer.from('OggS1234')),
      ).toBe(true);
      expect(
        verifyMagicBytes('audio', 'audio/mpeg', Buffer.from('ID3\x03\x00\x00')),
      ).toBe(true);
      expect(
        verifyMagicBytes('audio', 'audio/wav', Buffer.from('RIFF1234WAVE')),
      ).toBe(true);
      expect(
        verifyMagicBytes(
          'image',
          'image/png',
          Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        ),
      ).toBe(true);
      expect(
        verifyMagicBytes(
          'image',
          'image/jpeg',
          Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
        ),
      ).toBe(true);
      expect(
        verifyMagicBytes('image', 'image/gif', Buffer.from('GIF89a1234')),
      ).toBe(true);
      expect(
        verifyMagicBytes('file', 'application/pdf', Buffer.from('%PDF-1.7')),
      ).toBe(true);
      expect(
        verifyMagicBytes(
          'file',
          'application/zip',
          Buffer.from([0x50, 0x4b, 0x03, 0x04]),
        ),
      ).toBe(true);
      expect(verifyMagicBytes('file', 'text/plain', Buffer.from('hello'))).toBe(
        true,
      );

      // Rejeita arquivo vazio, tipo HTML/SVG e canal privado sem acesso
      const empty = await service.upload({
        email: 'ana@empresa.com',
        channelId: 'geral',
        name: 'vazio.txt',
        mimeType: 'text/plain',
        data: Buffer.alloc(0),
      });
      expect(empty).toEqual({ ok: false, status: 400, error: 'empty_file' });

      const svgBlocked = await service.upload({
        email: 'ana@empresa.com',
        channelId: 'geral',
        name: 'xss.svg',
        mimeType: 'image/svg+xml',
        data: Buffer.from('<svg></svg>'),
      });
      expect(svgBlocked).toEqual({
        ok: false,
        status: 400,
        error: 'unsupported_file_type',
      });

      const dmBiaCarlosId = 'dm:bia@empresa.com|carlos@empresa.com';
      await channels.create({
        id: dmBiaCarlosId,
        name: dmBiaCarlosId,
        kind: 'dm',
        archived: false,
        createdBy: 'bia@empresa.com',
        createdAt: Date.now(),
      });
      const forbiddenDm = await service.upload({
        email: 'ana@empresa.com',
        channelId: dmBiaCarlosId,
        name: 'doc.txt',
        mimeType: 'text/plain',
        data: Buffer.from('oi'),
      });
      expect(forbiddenDm).toEqual({
        ok: false,
        status: 403,
        error: 'forbidden',
      });

      const dmAnaBiaId = 'dm:ana@empresa.com|bia@empresa.com';
      await channels.create({
        id: dmAnaBiaId,
        name: dmAnaBiaId,
        kind: 'dm',
        archived: false,
        createdBy: 'ana@empresa.com',
        createdAt: Date.now(),
      });
      const allowedDm = await service.upload({
        email: 'ana@empresa.com',
        channelId: dmAnaBiaId,
        name: 'nota.txt',
        mimeType: 'text/plain',
        data: Buffer.from('mensagem privada'),
      });
      expect(allowedDm.ok).toBe(true);
      if (allowedDm.ok) {
        const deniedDownload = await service.download(
          allowedDm.value.id,
          'carlos@empresa.com',
        );
        expect(deniedDownload).toEqual({
          ok: false,
          status: 403,
          error: 'forbidden',
        });
      }

      expect(await storage.get('inexistente/chave')).toBeNull();
      await storage.delete('inexistente/chave');
      await storage.delete(savedRec!.storageKey);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('suporta upload e download HTTP com streaming Range 206 para áudio/vídeo', async () => {
    const auth = new AuthService({
      accounts: new MemoryLocalAccountRepository(),
      secret: TEST_SIGNING_KEY,
      adminEmails: [],
      access: parseAccountAccess('empresa.com', ''),
      loginLimiter: new MemoryRateLimiter(10, 60_000),
      revocations: new MemoryRevocations(),
      codes: null,
    });
    const reg = await auth.register(
      {
        email: 'ana@empresa.com',
        fullName: 'Ana Silva',
        nickname: 'ana',
        role: 'Dev',
        password: 'Password123!',
        acceptedTerms: true,
      },
      '127.0.0.1',
    );
    if (!reg.ok) throw new Error('register failed');

    const attachments = new AttachmentService({
      attachments: new MemoryAttachmentRepository(),
      channels: new MemoryChannelRepository(),
      storage: new MemoryAttachmentStorage(),
    });

    const invokeHttp = async (
      method: string,
      path: string,
      headers: Record<string, string> = {},
      body?: Buffer,
    ) => {
      const reqStream = new PassThrough();
      const req = Object.assign(reqStream, {
        method,
        url: path,
        headers,
      }) as unknown as IncomingMessage;
      let status = 200;
      let resHeaders: Record<string, string | number> = {};
      let resBody: Buffer = Buffer.alloc(0);
      const res = {
        writeHead: (code: number, hdrs?: Record<string, string | number>) => {
          status = code;
          if (hdrs) resHeaders = { ...hdrs };
          return res;
        },
        end: (chunk?: string | Buffer) => {
          if (typeof chunk === 'string') resBody = Buffer.from(chunk);
          else if (Buffer.isBuffer(chunk)) resBody = Buffer.from(chunk);
          return res;
        },
      } as unknown as ServerResponse;

      if (body !== undefined) reqStream.end(body);
      else reqStream.end();

      const handled = await handleChatAttachmentRequest(
        {
          auth,
          attachments,
          resolveTiers: async () => ['member'],
        },
        req,
        res,
        new URL(path, 'http://127.0.0.1'),
      );
      return { handled, status, headers: resHeaders, body: resBody };
    };

    // Rota não relacionada retorna false
    const unrelated = await invokeHttp('GET', '/api/health');
    expect(unrelated.handled).toBe(false);

    // Método não permitido e sem autorização
    expect((await invokeHttp('GET', '/api/chat/attachments')).status).toBe(405);
    expect((await invokeHttp('POST', '/api/chat/attachments')).status).toBe(
      401,
    );
    expect(
      (
        await invokeHttp('POST', '/api/chat/attachments', {
          authorization: `Bearer ${reg.value.token}`,
        })
      ).status,
    ).toBe(400);

    // Upload binário com sucesso
    const uploadRes = await invokeHttp(
      'POST',
      '/api/chat/attachments?channel=geral&name=voice.webm&kind=audio&durationMs=5000&waveform=20,60,90',
      {
        authorization: `Bearer ${reg.value.token}`,
        'content-type': 'audio/webm',
      },
      WEBM_BYTES,
    );
    expect(uploadRes.handled).toBe(true);
    expect(uploadRes.status).toBe(201);
    const uploaded = JSON.parse(uploadRes.body.toString('utf8')) as {
      attachment: { id: string; url: string };
    };

    // Download completo + HEAD + Range 206 + Range sufixo + Range inválido 416 + 401/405/404
    const fullRes = await invokeHttp(
      'GET',
      `${uploaded.attachment.url}?token=${encodeURIComponent(reg.value.token)}`,
    );
    expect(fullRes.status).toBe(200);
    expect(fullRes.body.equals(WEBM_BYTES)).toBe(true);

    const headRes = await invokeHttp(
      'HEAD',
      `${uploaded.attachment.url}?token=${encodeURIComponent(reg.value.token)}`,
    );
    expect(headRes.status).toBe(200);
    expect(headRes.body.length).toBe(0);

    const rangeRes = await invokeHttp(
      'GET',
      `${uploaded.attachment.url}?token=${encodeURIComponent(reg.value.token)}`,
      { range: 'bytes=0-15' },
    );
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers['Content-Range']).toBe(
      `bytes 0-15/${WEBM_BYTES.length}`,
    );
    expect(rangeRes.body.length).toBe(16);

    const suffixRangeRes = await invokeHttp(
      'GET',
      `${uploaded.attachment.url}?token=${encodeURIComponent(reg.value.token)}`,
      { range: 'bytes=-8' },
    );
    expect(suffixRangeRes.status).toBe(206);
    expect(suffixRangeRes.body.length).toBe(8);

    const badRange = await invokeHttp(
      'GET',
      `${uploaded.attachment.url}?token=${encodeURIComponent(reg.value.token)}`,
      { range: 'bytes=9999-10000' },
    );
    expect(badRange.status).toBe(416);

    expect((await invokeHttp('DELETE', uploaded.attachment.url)).status).toBe(
      405,
    );
    expect((await invokeHttp('GET', uploaded.attachment.url)).status).toBe(401);
    expect(
      (
        await invokeHttp(
          'GET',
          `/api/chat/attachments/nao-existe?token=${encodeURIComponent(reg.value.token)}`,
        )
      ).status,
    ).toBe(404);
    expect(
      (await invokeHttp('GET', '/api/chat/attachments/a/b/c')).status,
    ).toBe(404);
  });

  it('persiste anexos, reações, enquetes e mensagens fixadas no Postgres (pg-mem)', async () => {
    const mem = newDb();
    const { Pool } = mem.adapters.createPg();
    const pool = new Pool() as unknown as SqlClient;
    await runMigrations(
      pool,
      loadMigrations(join(import.meta.dirname, '../../../migrations')),
      { lock: false },
    );

    const channels = new PgChannelRepository(pool);
    const chatRepo = new PgChatRepository(pool);
    const attachmentRepo = new PgAttachmentRepository(pool);
    const reads = new PgReadStateRepository(pool);
    const profiles = new PgProfileRepository(pool);
    const storage = new MemoryAttachmentStorage();
    const attachmentSvc = new AttachmentService({
      attachments: attachmentRepo,
      channels,
      storage,
    });
    const chat = new ChatService({
      channels,
      chat: chatRepo,
      reads,
      profiles,
      attachments: attachmentRepo,
    });

    const ana = { email: 'ana@empresa.com', name: 'Ana', color: 1 };
    const bia = { email: 'bia@empresa.com', name: 'Bia', color: 2 };

    const up = await attachmentSvc.upload({
      email: ana.email,
      channelId: 'geral',
      name: 'print.webp',
      mimeType: 'image/webp',
      data: WEBP_BYTES,
    });
    expect(up.ok).toBe(true);
    if (!up.ok) return;

    const sent = await chat.send(ana, 'geral', '', undefined, {
      attachmentIds: [up.value.id],
      poll: {
        question: 'Horário da daily?',
        multiSelect: false,
        options: ['09:30', '10:00'],
      },
    });
    expect(sent.ok).toBe(true);
    if (!sent.ok) return;
    expect(sent.value.message.attachments).toHaveLength(1);
    expect(sent.value.message.poll?.options).toHaveLength(2);

    const reacted = await chat.toggleReaction(
      bia,
      'geral',
      sent.value.message.id,
      '👍',
    );
    expect(reacted.ok).toBe(true);
    if (reacted.ok) {
      expect(reacted.value.message.reactions).toEqual([
        { emoji: '👍', users: ['bia@empresa.com'] },
      ]);
    }

    const voted = await chat.votePoll(
      bia,
      'geral',
      sent.value.message.id,
      'opt-2',
    );
    expect(voted.ok).toBe(true);
    if (voted.ok) {
      expect(voted.value.message.poll?.options[1]?.votes).toEqual([
        'bia@empresa.com',
      ]);
    }

    const pinned = await chat.setPinned(
      ana,
      'geral',
      sent.value.message.id,
      true,
    );
    expect(pinned.ok).toBe(true);
    if (pinned.ok) {
      expect(pinned.value.message.pinnedBy).toBe('ana@empresa.com');
    }

    const reloaded = await chatRepo.byId(sent.value.message.id);
    expect(reloaded?.attachments).toHaveLength(1);
    expect(reloaded?.reactions).toHaveLength(1);
    expect(reloaded?.poll?.options[1]?.votes).toEqual(['bia@empresa.com']);
    expect(reloaded?.pinnedBy).toBe('ana@empresa.com');

    const unpinned = await chat.setPinned(
      ana,
      'geral',
      sent.value.message.id,
      false,
    );
    expect(unpinned.ok).toBe(true);
    if (unpinned.ok) {
      expect(unpinned.value.message.pinnedAt).toBeUndefined();
    }

    // Remover reação (toggle-off) e trocar voto / remover voto
    const unReacted = await chat.toggleReaction(
      bia,
      'geral',
      sent.value.message.id,
      '👍',
    );
    expect(unReacted.ok).toBe(true);
    if (unReacted.ok) {
      expect(unReacted.value.message.reactions ?? []).toEqual([]);
    }

    const switchVote = await chat.votePoll(
      bia,
      'geral',
      sent.value.message.id,
      'opt-1',
    );
    expect(switchVote.ok).toBe(true);
    if (switchVote.ok) {
      expect(switchVote.value.message.poll?.options[0]?.votes).toEqual([
        'bia@empresa.com',
      ]);
      expect(switchVote.value.message.poll?.options[1]?.votes).toEqual([]);
    }

    const removeVote = await chat.votePoll(
      bia,
      'geral',
      sent.value.message.id,
      'opt-1',
    );
    expect(removeVote.ok).toBe(true);
    if (removeVote.ok) {
      expect(removeVote.value.message.poll?.options[0]?.votes).toEqual([]);
    }

    // Enquete multiSelect
    const multiSent = await chat.send(
      bia,
      'geral',
      'Escolha várias',
      undefined,
      {
        poll: {
          question: 'Temas da sprint?',
          multiSelect: true,
          options: ['Perf', 'UI', 'Docs'],
        },
      },
    );
    expect(multiSent.ok).toBe(true);
    if (multiSent.ok) {
      await chat.votePoll(ana, 'geral', multiSent.value.message.id, 'opt-1');
      const v2 = await chat.votePoll(
        ana,
        'geral',
        multiSent.value.message.id,
        'opt-2',
      );
      expect(v2.ok).toBe(true);
      if (v2.ok) {
        expect(v2.value.message.poll?.options[0]?.votes).toEqual([
          'ana@empresa.com',
        ]);
        expect(v2.value.message.poll?.options[1]?.votes).toEqual([
          'ana@empresa.com',
        ]);
      }
      // Apagar mensagem limpa anexos/enquete/pin
      const del = await chat.deleteMessage(
        bia,
        'geral',
        multiSent.value.message.id,
      );
      expect(del.ok).toBe(true);
      if (del.ok) {
        expect(del.value.message.poll).toBeUndefined();
      }
    }

    // Storage em memória delete
    await storage.put('k1', Buffer.from('abc'));
    expect(await storage.get('k1')).not.toBeNull();
    await storage.delete('k1');
    expect(await storage.get('k1')).toBeNull();
  });
});
