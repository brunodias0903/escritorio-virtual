import { describe, expect, it, vi } from 'vitest';
import { MemoryPushSubscriptionRepository } from '../../infra/persistence/memory/push.repository.js';
import { defaultAppearance } from '../../shared/domain/index.js';
import {
  buildChatPushPayload,
  makeCharacterNotificationIcon,
  PushNotificationService,
  pushModeAllows,
} from './push.service.js';

const config = {
  publicKey: 'public-vapid-key',
  privateKey: 'private-vapid-key',
  subject: 'mailto:push@empresa.com',
};

const message = {
  recipients: ['ana@empresa.com'],
  senderEmail: 'bruno@empresa.com',
  senderName: 'Bruno Dias',
  senderAppearance: defaultAppearance('bruno@empresa.com'),
  serverId: 'produto',
  serverName: 'Produto',
  channelId: 'produto:geral',
  channelName: 'geral',
  channelKind: 'public' as const,
  messageId: 'message-1',
  text: ' mensagemkkkkkk ',
  mentions: [],
};

describe('push.service', () => {
  it('formata mensagem de grupo com remetente e servidor', () => {
    const payload = buildChatPushPayload(message);
    expect(payload.title).toBe('geral');
    expect(payload.body).toBe('Bruno Dias: mensagemkkkkkk\nServidor: Produto');
    expect(payload.data).toMatchObject({
      serverId: 'produto',
      channelId: 'produto:geral',
    });
    expect(payload.icon).toContain('data:image/png;base64,');
  });

  it('formata DM com título do remetente e prefere foto curta', () => {
    const payload = buildChatPushPayload({
      ...message,
      channelKind: 'dm',
      senderAppearance: {
        ...message.senderAppearance,
        photo: 'data:image/png;base64,abc',
      },
    });
    expect(payload.title).toBe('Bruno Dias');
    expect(payload.body).toBe('mensagemkkkkkk\nServidor: Produto');
    expect(payload.icon).toBe('data:image/png;base64,abc');
  });

  it('separa contexto entre servidores e gera tags distintas por mensagem', async () => {
    const first = buildChatPushPayload(message);
    const second = buildChatPushPayload({
      ...message,
      serverId: 'vendas',
      serverName: 'Vendas',
      channelId: 'vendas:geral',
      messageId: 'message-2',
    });
    expect(first.data.serverId).toBe('produto');
    expect(second.data.serverId).toBe('vendas');
    expect(second.body).toContain('Servidor: Vendas');
    expect(first.tag).not.toBe(second.tag);

    const repo = new MemoryPushSubscriptionRepository();
    const deliveries: string[] = [];
    const service = new PushNotificationService(repo, config, {
      client: {
        setVapidDetails: vi.fn(),
        sendNotification: vi.fn(async (_subscription, payload: string) => {
          deliveries.push(JSON.parse(payload).data.serverId);
        }),
      } as never,
    });
    await service.subscribe(
      'ana@empresa.com',
      {
        endpoint: 'https://push.example/ana',
        keys: { p256dh: 'public-key-value-123456', auth: 'auth-value-1234' },
      },
      'all',
    );
    await service.sendChat({ ...message, recipients: ['ana@empresa.com'] });
    await service.sendChat({
      ...message,
      serverId: 'vendas',
      serverName: 'Vendas',
      channelId: 'vendas:geral',
      channelName: 'geral',
      messageId: 'message-2',
      recipients: ['ana@empresa.com', 'ana@empresa.com'],
    });
    expect(deliveries).toEqual(['produto', 'vendas']);
  });

  it('gera fallback de personagem compacto sem foto', () => {
    const icon = makeCharacterNotificationIcon(defaultAppearance('ana'));
    expect(icon).toContain('data:image/png;base64,');
    expect(icon.length).toBeLessThan(1500);
  });

  it('aplica os modos de notificação do chat', () => {
    expect(pushModeAllows('all', false, false)).toBe(true);
    expect(pushModeAllows('mentions_and_dms', false, false)).toBe(false);
    expect(pushModeAllows('mentions_and_dms', true, false)).toBe(true);
    expect(pushModeAllows('mentions_only', true, false)).toBe(false);
    expect(pushModeAllows('mentions_only', false, true)).toBe(true);
    expect(pushModeAllows('dms_only', false, true)).toBe(false);
    expect(pushModeAllows('muted', true, true)).toBe(false);
  });

  it('envia para os inscritos elegíveis, exclui o remetente e não duplica foreground ativo', async () => {
    const repo = new MemoryPushSubscriptionRepository();
    const sent: { endpoint: string; body: string }[] = [];
    const client = {
      setVapidDetails: vi.fn(),
      sendNotification: vi.fn(async (subscription, body: string) => {
        sent.push({ endpoint: subscription.endpoint, body });
      }),
    };
    let now = 100_000;
    const service = new PushNotificationService(repo, config, {
      client: client as never,
      now: () => now,
    });
    const subscribe = async (email: string, mode: 'all' | 'mentions_only') => {
      await service.subscribe(
        email,
        {
          endpoint: `https://push.example/${email}`,
          keys: { p256dh: 'public-key-value-123456', auth: 'auth-value-1234' },
        },
        mode,
      );
    };
    await subscribe('bruno@empresa.com', 'all');
    await subscribe('ana@empresa.com', 'all');
    await subscribe('bia@empresa.com', 'mentions_only');
    await service.updatePresence(
      'ana@empresa.com',
      'https://push.example/ana@empresa.com',
      true,
    );

    await service.sendChat({
      ...message,
      recipients: ['bruno@empresa.com', 'ana@empresa.com', 'bia@empresa.com'],
      mentions: ['bia@empresa.com'],
    });

    expect(sent).toHaveLength(1);
    expect(sent[0]?.endpoint).toBe('https://push.example/bia@empresa.com');
    expect(JSON.parse(sent[0]!.body).body).toContain('Servidor: Produto');

    now += 80_000;
    await service.sendChat({
      ...message,
      recipients: ['ana@empresa.com'],
    });
    expect(sent).toHaveLength(2);
    expect(sent[1]?.endpoint).toBe('https://push.example/ana@empresa.com');
  });

  it('não envia sem destinatários válidos ou apenas para o remetente', async () => {
    const repo = new MemoryPushSubscriptionRepository();
    const sendNotification = vi.fn();
    const service = new PushNotificationService(repo, config, {
      client: { setVapidDetails: vi.fn(), sendNotification } as never,
    });
    await service.subscribe(
      'bruno@empresa.com',
      {
        endpoint: 'https://push.example/bruno',
        keys: { p256dh: 'public-key-value-123456', auth: 'auth-value-1234' },
      },
      'all',
    );
    await service.sendChat({ ...message, recipients: [] });
    await service.sendChat({ ...message, recipients: ['bruno@empresa.com'] });
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it('remove endpoints expirados e isola falhas do provedor', async () => {
    const repo = new MemoryPushSubscriptionRepository();
    const sendNotification = vi.fn(
      async (subscription: { endpoint: string }) => {
        if (subscription.endpoint.endsWith('/gone-404')) {
          throw Object.assign(new Error('gone'), { statusCode: 404 });
        }
        if (subscription.endpoint.endsWith('/gone-410')) {
          throw Object.assign(new Error('expired'), { statusCode: 410 });
        }
        throw new Error('falha temporária');
      },
    );
    const service = new PushNotificationService(repo, config, {
      client: { setVapidDetails: vi.fn(), sendNotification } as never,
    });
    for (const recipient of ['gone-404', 'gone-410', 'temporary']) {
      await service.subscribe(
        `${recipient}@empresa.com`,
        {
          endpoint: `https://push.example/${recipient}`,
          keys: { p256dh: 'public-key-value-123456', auth: 'auth-value-1234' },
        },
        'all',
      );
    }

    await expect(
      service.sendChat({
        ...message,
        recipients: [
          'gone-404@empresa.com',
          'gone-410@empresa.com',
          'temporary@empresa.com',
        ],
      }),
    ).resolves.toBeUndefined();
    const remaining = await repo.listForUsers([
      'gone-404@empresa.com',
      'gone-410@empresa.com',
      'temporary@empresa.com',
    ]);
    expect(remaining.map((subscription) => subscription.endpoint)).toEqual([
      'https://push.example/temporary',
    ]);
  });

  it('não tenta enviar quando VAPID está desativado', async () => {
    const sendNotification = vi.fn();
    const service = new PushNotificationService(
      new MemoryPushSubscriptionRepository(),
      null,
      { client: { setVapidDetails: vi.fn(), sendNotification } as never },
    );
    expect(service.getConfig()).toEqual({ enabled: false, publicKey: null });
    await service.sendChat(message);
    expect(sendNotification).not.toHaveBeenCalled();
  });
});
