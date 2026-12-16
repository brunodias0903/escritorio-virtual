import { beforeEach, describe, expect, it, vi } from 'vitest';

describe('pushApi', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal('window', {
      location: {
        hostname: 'localhost',
        protocol: 'http:',
        origin: 'http://localhost:5173',
      },
    });
  });

  it('decodifica chaves VAPID em Base64 e Base64 URL-safe', async () => {
    const { decodeVapidKey } = await import('./pushApi');
    expect([...decodeVapidKey('AQID')]).toEqual([1, 2, 3]);
    expect([...decodeVapidKey('_w')]).toEqual([255]);
  });

  it('envia token, modo e subscription para a API', async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ ok: true }), { status: 201 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { pushApi } = await import('./pushApi');
    const subscription = {
      endpoint: 'https://push.example/device',
      keys: { p256dh: 'public-key-value-123456', auth: 'auth-value-1234' },
    };

    await expect(
      pushApi.saveSubscription('token-secreto', subscription, 'mentions_only'),
    ).resolves.toEqual({ ok: true, data: { ok: true } });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:5001/api/push/subscription',
      expect.objectContaining({
        method: 'POST',
        headers: {
          Authorization: 'Bearer token-secreto',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ subscription, notifyMode: 'mentions_only' }),
      }),
    );
  });

  it('converte falhas HTTP e de rede em resultado controlado', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ error: 'subscription_conflict' }), {
            status: 409,
          }),
        )
        .mockRejectedValueOnce(new Error('offline')),
    );
    const { pushApi } = await import('./pushApi');

    await expect(pushApi.getState('token-secreto')).resolves.toEqual({
      ok: false,
      error: 'subscription_conflict',
    });
    await expect(pushApi.getConfig()).resolves.toEqual({
      ok: false,
      error: 'network_error',
    });
  });
});
