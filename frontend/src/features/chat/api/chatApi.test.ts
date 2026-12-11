import { afterEach, describe, expect, it, vi } from 'vitest';
import { createChatApi } from './chatApi';

describe('createChatApi', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('envia anexo com query params completos e valida resposta', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          attachment: {
            id: 'att-1',
            kind: 'audio',
            name: 'voz.webm',
            mimeType: 'audio/webm',
            sizeBytes: 1200,
            originalSizeBytes: 2400,
            url: '/api/chat/attachments/att-1',
            durationMs: 4200,
            waveform: [20, 80],
          },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const api = createChatApi({ baseUrl: 'http://localhost:5001' });
    const res = await api.uploadAttachment('tok-123', {
      channel: 'geral',
      serverId: 'srv-1',
      name: 'voz.webm',
      mimeType: 'audio/webm',
      kind: 'audio',
      blob: new Blob(['abc'], { type: 'audio/webm' }),
      originalSizeBytes: 2400,
      width: 640,
      height: 480,
      durationMs: 4200,
      waveform: [20, 80],
    });

    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data.id).toBe('att-1');
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain('channel=geral');
    expect(String(url)).toContain('serverId=srv-1');
    expect(String(url)).toContain('waveform=20%2C80');
    expect((init?.headers as Record<string, string>).Authorization).toBe(
      'Bearer tok-123',
    );
  });

  it('retorna erros de API, payload inválido e erro de rede', async () => {
    const api = createChatApi({ baseUrl: 'http://localhost:5001' });

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'file_too_large' }), {
        status: 413,
      }),
    );
    const tooLarge = await api.uploadAttachment('tok', {
      channel: 'geral',
      name: 'a.bin',
      mimeType: '',
      blob: new Blob(['x']),
    });
    expect(tooLarge).toEqual({ ok: false, error: 'file_too_large' });

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('not json', { status: 500 }),
    );
    const serverErr = await api.uploadAttachment('tok', {
      channel: 'geral',
      name: 'a.bin',
      mimeType: 'application/octet-stream',
      blob: new Blob(['x']),
    });
    expect(serverErr).toEqual({ ok: false, error: 'server_error' });

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ unexpected: true }), { status: 201 }),
    );
    const badSchema = await api.uploadAttachment('tok', {
      channel: 'geral',
      name: 'a.bin',
      mimeType: 'application/octet-stream',
      blob: new Blob(['x']),
    });
    expect(badSchema).toEqual({ ok: false, error: 'server_error' });

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('offline'));
    const netErr = await api.uploadAttachment('tok', {
      channel: 'geral',
      name: 'a.bin',
      mimeType: 'application/octet-stream',
      blob: new Blob(['x']),
    });
    expect(netErr).toEqual({ ok: false, error: 'network' });
  });

  it('monta URL autenticada de download com opções de download e serverId', () => {
    const api = createChatApi({ baseUrl: 'http://localhost:5001' });
    expect(api.attachmentUrl('/api/chat/attachments/1', 't1')).toBe(
      'http://localhost:5001/api/chat/attachments/1?token=t1',
    );
    expect(
      api.attachmentUrl('https://cdn.example.com/a?x=1', 't1', {
        download: true,
        serverId: 's2',
      }),
    ).toBe('https://cdn.example.com/a?x=1&token=t1&download=1&serverId=s2');
  });
});
