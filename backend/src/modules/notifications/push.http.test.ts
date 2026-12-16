import { describe, expect, it, vi } from 'vitest';
import type { AuthService } from '../auth/auth.service.js';
import { MemoryPushSubscriptionRepository } from '../../infra/persistence/memory/push.repository.js';
import { PushNotificationService } from './push.service.js';
import { handlePushRoutes } from './push.http.js';

const tokenClaims = { email: 'ana@empresa.com' };
const auth = {
  authenticate: vi.fn(async (token: string) =>
    token === 'valid' ? tokenClaims : null,
  ),
} as unknown as AuthService;
const push = new PushNotificationService(
  new MemoryPushSubscriptionRepository(),
  {
    publicKey: 'public-vapid-key',
    privateKey: 'private-vapid-key',
    subject: 'mailto:push@empresa.com',
  },
  {
    client: {
      setVapidDetails: vi.fn(),
      sendNotification: vi.fn(),
    } as never,
  },
);

const request = (
  method: string,
  path: string,
  token?: string,
  body?: unknown,
) =>
  handlePushRoutes(auth, push, {
    method,
    path,
    authorization: token ? `Bearer ${token}` : undefined,
    body,
    ip: '127.0.0.1',
  });

describe('push.http', () => {
  it('expõe apenas a configuração pública sem autenticação', async () => {
    await expect(request('GET', '/api/push/config')).resolves.toEqual({
      status: 200,
      body: { enabled: true, publicKey: 'public-vapid-key' },
    });
  });

  it('exige sessão para registrar e ler subscriptions', async () => {
    await expect(
      request('GET', '/api/push/subscription'),
    ).resolves.toMatchObject({
      status: 401,
    });
    await expect(
      request('POST', '/api/push/subscription', 'invalid', {}),
    ).resolves.toMatchObject({
      status: 401,
    });
  });

  it('registra subscription, informa estado e atualiza presença autenticada', async () => {
    const body = {
      subscription: {
        endpoint: 'https://push.example/endpoint-1',
        keys: {
          p256dh: 'public-key-value-123456',
          auth: 'auth-value-1234',
        },
      },
      notifyMode: 'mentions_and_dms',
    };
    await expect(
      request('POST', '/api/push/subscription', 'valid', body),
    ).resolves.toMatchObject({ status: 201, body: { ok: true } });
    await expect(
      request('GET', '/api/push/subscription', 'valid'),
    ).resolves.toMatchObject({
      status: 200,
      body: { subscribed: true },
    });
    await expect(
      request('POST', '/api/push/presence', 'valid', {
        endpoint: body.subscription.endpoint,
        visible: true,
      }),
    ).resolves.toMatchObject({ status: 200, body: { ok: true } });
  });

  it('valida o payload e só remove a subscription do usuário autenticado', async () => {
    await expect(
      request('POST', '/api/push/subscription', 'valid', {
        subscription: { endpoint: 'javascript:alert(1)', keys: {} },
      }),
    ).resolves.toMatchObject({ status: 400 });
    for (const endpoint of [
      'http://push.example/endpoint',
      'https://localhost/endpoint',
      'https://127.0.0.1/endpoint',
      'https://[::1]/endpoint',
    ]) {
      await expect(
        request('POST', '/api/push/subscription', 'valid', {
          subscription: {
            endpoint,
            keys: {
              p256dh: 'public-key-value-123456',
              auth: 'auth-value-1234',
            },
          },
          notifyMode: 'all',
        }),
      ).resolves.toMatchObject({ status: 400 });
    }
    await request('POST', '/api/push/subscription', 'valid', {
      subscription: {
        endpoint: 'https://push.example/endpoint-2',
        keys: {
          p256dh: 'public-key-value-123456',
          auth: 'auth-value-1234',
        },
      },
      notifyMode: 'all',
    });
    await expect(
      request('DELETE', '/api/push/subscription', 'valid', {
        endpoint: 'https://push.example/endpoint-2',
      }),
    ).resolves.toMatchObject({ status: 200 });
    await push.subscribe(
      'outra@empresa.com',
      {
        endpoint: 'https://push.example/owned',
        keys: { p256dh: 'public-key-value-123456', auth: 'auth-value-1234' },
      },
      'all',
    );
    await expect(
      request('POST', '/api/push/subscription', 'valid', {
        subscription: {
          endpoint: 'https://push.example/owned',
          keys: {
            p256dh: 'public-key-value-123456',
            auth: 'auth-value-1234',
          },
        },
        notifyMode: 'all',
      }),
    ).resolves.toMatchObject({
      status: 409,
      body: { error: 'subscription_conflict' },
    });
    await expect(
      request('PATCH', '/api/push/subscription', 'valid'),
    ).resolves.toMatchObject({
      status: 405,
    });
    await expect(
      request('GET', '/api/push/unknown', 'valid'),
    ).resolves.toMatchObject({
      status: 404,
    });
  });
});
