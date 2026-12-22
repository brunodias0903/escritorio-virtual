/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

type WorkerEvent = {
  data?: { json: () => unknown };
  notification?: { data: unknown; close: () => void };
  waitUntil: (promise: Promise<unknown>) => void;
};

const serviceWorkerSource = readFileSync(
  new URL('../../../public/sw.js', import.meta.url),
  'utf8',
);

function createWorker(clients: {
  matchAll: ReturnType<typeof vi.fn>;
  openWindow: ReturnType<typeof vi.fn>;
}) {
  const listeners = new Map<string, (event: WorkerEvent) => void>();
  const showNotification = vi.fn(async () => undefined);
  const self = {
    addEventListener: (name: string, listener: (event: WorkerEvent) => void) =>
      listeners.set(name, listener),
    skipWaiting: vi.fn(async () => undefined),
    clients,
    registration: { showNotification },
    location: { origin: 'https://office.example' },
  };
  runInNewContext(serviceWorkerSource, { self, URL });
  return { listeners, self, showNotification };
}

describe('Service Worker de notificações Push', () => {
  it('exibe payloads recebidos com dados mínimos e URL interna segura', async () => {
    const worker = createWorker({
      matchAll: vi.fn(async () => []),
      openWindow: vi.fn(),
    });
    let pending: Promise<unknown> | undefined;
    worker.listeners.get('push')?.({
      data: {
        json: () => ({
          title: 'geral',
          body: 'Ana: Oi\nServidor: Produto',
          icon: 'data:image/png;base64,abc',
          image: 'data:image/png;base64,abc',
          tag: 'message-unique',
          data: {
            serverId: 'srv-1',
            channelId: 'chan-1',
            url: '/?serverId=srv-1&channelId=chan-1',
          },
        }),
      },
      waitUntil: (promise) => {
        pending = promise;
      },
    });
    await pending;

    expect(worker.showNotification).toHaveBeenCalledWith(
      'geral',
      expect.objectContaining({
        body: 'Ana: Oi\nServidor: Produto',
        icon: 'data:image/png;base64,abc',
        image: 'data:image/png;base64,abc',
        tag: 'message-unique',
        renotify: false,
        data: {
          serverId: 'srv-1',
          channelId: 'chan-1',
          url: '/?serverId=srv-1&channelId=chan-1',
        },
      }),
    );
  });

  it('usa fallback quando o payload não é JSON', async () => {
    const worker = createWorker({
      matchAll: vi.fn(async () => []),
      openWindow: vi.fn(),
    });
    let pending: Promise<unknown> | undefined;
    worker.listeners.get('push')?.({
      data: {
        json: () => {
          throw new Error('invalid json');
        },
      },
      waitUntil: (promise) => {
        pending = promise;
      },
    });
    await pending;
    expect(worker.showNotification).toHaveBeenCalledWith(
      'Nova mensagem',
      expect.objectContaining({
        body: 'Você recebeu uma mensagem.',
        icon: '/icon-192.png',
      }),
    );
  });

  it('foca e navega uma janela existente ao clicar', async () => {
    const client = {
      url: 'https://office.example/',
      navigate: vi.fn(async () => undefined),
      focus: vi.fn(async () => undefined),
      postMessage: vi.fn(),
    };
    const worker = createWorker({
      matchAll: vi.fn(async () => [client]),
      openWindow: vi.fn(),
    });
    const close = vi.fn();
    let pending: Promise<unknown> | undefined;
    worker.listeners.get('notificationclick')?.({
      notification: {
        data: {
          serverId: 'srv-1',
          channelId: 'chan-1',
          url: '/?serverId=srv-1&channelId=chan-1',
        },
        close,
      },
      waitUntil: (promise) => {
        pending = promise;
      },
    });
    await pending;

    expect(close).toHaveBeenCalledOnce();
    expect(client.navigate).toHaveBeenCalledWith(
      '/?serverId=srv-1&channelId=chan-1',
    );
    expect(client.focus).toHaveBeenCalledOnce();
    expect(client.postMessage).toHaveBeenCalledWith({
      type: 'open-chat-notification',
      serverId: 'srv-1',
      channelId: 'chan-1',
    });
  });

  it('abre uma janela nova e rejeita uma URL externa', async () => {
    const openWindow = vi.fn(async () => undefined);
    const worker = createWorker({
      matchAll: vi.fn(async () => []),
      openWindow,
    });
    let pending: Promise<unknown> | undefined;
    worker.listeners.get('notificationclick')?.({
      notification: {
        data: { url: '//outside.example/' },
        close: vi.fn(),
      },
      waitUntil: (promise) => {
        pending = promise;
      },
    });
    await pending;
    expect(openWindow).toHaveBeenCalledWith('/');
  });
});
