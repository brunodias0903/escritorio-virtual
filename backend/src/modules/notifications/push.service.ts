import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { sendNotification, setVapidDetails } from 'web-push';
import {
  HAIR_COLORS,
  SHIRT_COLORS,
  SKIN_TONES,
  type Appearance,
} from '../../shared/domain/index.js';
import type {
  NewPushSubscription,
  PushNotifyMode,
  PushSubscription,
  PushSubscriptionRepository,
} from './push.repository.js';

export type PushConfig = {
  publicKey: string;
  privateKey: string;
  subject: string;
};

export type PushSubscriptionInput = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

export type ChatPushInput = {
  recipients: readonly string[];
  senderEmail: string;
  senderName: string;
  senderAppearance?: Appearance | null;
  serverId: string;
  serverName: string;
  channelId: string;
  channelName: string;
  channelKind: 'public' | 'dm';
  messageId: string;
  text: string;
  mentions?: readonly string[];
};

export type PushPayload = {
  title: string;
  body: string;
  icon: string;
  image?: string;
  tag: string;
  data: { serverId: string; channelId: string; url: string };
};

type WebPushClient = {
  setVapidDetails: typeof setVapidDetails;
  sendNotification: typeof sendNotification;
};

const MAX_PREVIEW_LENGTH = 180;
const MAX_AVATAR_DATA_URL_LENGTH = 2000;

const cleanPreview = (raw: string): string =>
  raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_PREVIEW_LENGTH);

const pngChunk = (name: string, data: Buffer): Buffer => {
  const type = Buffer.from(name);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksumInput = Buffer.concat([type, data]);
  let checksum = 0xffffffff;
  for (const byte of checksumInput) {
    checksum ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      checksum = (checksum >>> 1) ^ (0xedb88320 & -(checksum & 1));
    }
  }
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE((checksum ^ 0xffffffff) >>> 0);
  return Buffer.concat([length, type, data, crc]);
};

const colorBytes = (hex: string): [number, number, number, number] => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
  255,
];

/** Ícone PNG pixelado derivado do personagem, pequeno o bastante para Push. */
export const makeCharacterNotificationIcon = (
  appearance?: Appearance | null,
): string => {
  const skin = colorBytes(SKIN_TONES[appearance?.skin ?? 0] ?? SKIN_TONES[0]);
  const hair = colorBytes(HAIR_COLORS[appearance?.hair ?? 0] ?? HAIR_COLORS[0]);
  const shirt = colorBytes(
    SHIRT_COLORS[appearance?.shirt ?? 0] ?? SHIRT_COLORS[0],
  );
  const background = colorBytes('#20232b');
  const width = 16;
  const height = 16;
  const pixels = Buffer.alloc(width * height * 4);
  const paint = (x: number, y: number, rgba: number[]) => {
    const offset = (y * width + x) * 4;
    for (let channel = 0; channel < 4; channel += 1) {
      pixels[offset + channel] = rgba[channel] ?? 0;
    }
  };

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const roundedCorner = (x < 3 || x > 12) && (y < 3 || y > 12);
      if (roundedCorner) continue;
      let color: number[] = background;
      const hairPixel =
        (y >= 2 && y <= 4 && x >= 4 && x <= 11) ||
        (y >= 4 && y <= 8 && (x === 3 || x === 12)) ||
        (y === 5 && (x === 5 || x === 10));
      const facePixel = y >= 5 && y <= 9 && x >= 5 && x <= 10;
      const shirtPixel = y >= 11 && x >= 3 && x <= 12;
      if (shirtPixel) color = shirt;
      if (facePixel) color = skin;
      if (hairPixel) color = hair;
      if ((x === 6 || x === 9) && y === 7) color = [35, 29, 27, 255];
      paint(x, y, color);
    }
  }

  const scanlines = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * (width * 4 + 1);
    scanlines[rowOffset] = 0;
    pixels.copy(scanlines, rowOffset + 1, y * width * 4, (y + 1) * width * 4);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(scanlines)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${png.toString('base64')}`;
};

export const pushModeAllows = (
  mode: PushNotifyMode,
  isDirect: boolean,
  isMention: boolean,
): boolean => {
  switch (mode) {
    case 'muted':
      return false;
    case 'mentions_only':
      return isMention;
    case 'dms_only':
      return isDirect;
    case 'mentions_and_dms':
      return isDirect || isMention;
    case 'all':
      return true;
  }
};

export const buildChatPushPayload = (input: ChatPushInput): PushPayload => {
  const text = cleanPreview(input.text) || 'Enviou uma mensagem';
  const isDirect = input.channelKind === 'dm';
  const title = isDirect ? input.senderName : input.channelName;
  const messageLine = isDirect ? text : `${input.senderName}: ${text}`;
  const body = `${messageLine}\nServidor: ${input.serverName}`;
  const customPhoto =
    input.senderAppearance?.notificationPhoto ?? input.senderAppearance?.photo;
  const avatar =
    customPhoto && customPhoto.length <= MAX_AVATAR_DATA_URL_LENGTH
      ? customPhoto
      : makeCharacterNotificationIcon(input.senderAppearance);
  const params = new URLSearchParams({
    serverId: input.serverId,
    channelId: input.channelId,
  });

  return {
    title: title.slice(0, 80),
    body: body.slice(0, 280),
    icon: avatar,
    image: avatar,
    tag: `chat-${createHash('sha256')
      .update(`${input.serverId}:${input.channelId}:${input.messageId}`)
      .digest('hex')
      .slice(0, 32)}`,
    data: {
      serverId: input.serverId,
      channelId: input.channelId,
      url: `/?${params.toString()}`,
    },
  };
};

export class PushNotificationService {
  private readonly client: WebPushClient;
  private readonly enabled: boolean;
  private readonly publicKey: string | null;
  private readonly repo: PushSubscriptionRepository;
  private readonly now: () => number;

  constructor(
    repo: PushSubscriptionRepository,
    config: PushConfig | null,
    options: { client?: WebPushClient; now?: () => number } = {},
  ) {
    this.repo = repo;
    this.client = options.client ?? { setVapidDetails, sendNotification };
    this.now = options.now ?? Date.now;
    this.enabled = Boolean(
      config?.publicKey && config.privateKey && config.subject,
    );
    this.publicKey = this.enabled ? config!.publicKey : null;
    if (this.enabled && config) {
      this.client.setVapidDetails(
        config.subject,
        config.publicKey,
        config.privateKey,
      );
    }
  }

  getConfig(): { enabled: boolean; publicKey: string | null } {
    return { enabled: this.enabled, publicKey: this.publicKey };
  }

  async subscribe(
    userEmail: string,
    input: PushSubscriptionInput,
    notifyMode: PushNotifyMode,
  ): Promise<PushSubscription> {
    if (!this.enabled) throw new Error('push_unavailable');
    const record: NewPushSubscription = {
      userEmail: userEmail.toLowerCase(),
      endpoint: input.endpoint,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      notifyMode,
      visible: false,
      lastActiveAt: this.now(),
      updatedAt: this.now(),
    };
    return this.repo.upsert(record);
  }

  async unsubscribe(userEmail: string, endpoint: string): Promise<boolean> {
    return this.repo.remove(userEmail, endpoint);
  }

  async isSubscribed(userEmail: string): Promise<boolean> {
    return (await this.repo.listForUsers([userEmail])).length > 0;
  }

  async updatePresence(
    userEmail: string,
    endpoint: string,
    visible: boolean,
  ): Promise<boolean> {
    return this.repo.updatePresence(userEmail, endpoint, visible, this.now());
  }

  async sendChat(input: ChatPushInput): Promise<void> {
    if (!this.enabled || input.recipients.length === 0) return;
    const recipients = [
      ...new Set(
        input.recipients
          .map((email) => email.toLowerCase())
          .filter((email) => email !== input.senderEmail.toLowerCase()),
      ),
    ];
    if (recipients.length === 0) return;

    const mentionSet = new Set(
      (input.mentions ?? []).map((email) => email.toLowerCase()),
    );
    const subscriptions = await this.repo.listForUsers(recipients);
    const payloadByMode = new Map<PushNotifyMode, string>();
    const work = subscriptions.filter(
      (subscription) =>
        pushModeAllows(
          subscription.notifyMode,
          input.channelKind === 'dm',
          mentionSet.has(subscription.userEmail.toLowerCase()),
        ) &&
        !(
          subscription.visible &&
          this.now() - subscription.lastActiveAt < 75_000
        ),
    );

    for (let offset = 0; offset < work.length; offset += 20) {
      const batch = work.slice(offset, offset + 20);
      await Promise.all(
        batch.map(async (subscription) => {
          try {
            let payload = payloadByMode.get(subscription.notifyMode);
            if (!payload) {
              payload = JSON.stringify(buildChatPushPayload(input));
              payloadByMode.set(subscription.notifyMode, payload);
            }
            await this.client.sendNotification(
              {
                endpoint: subscription.endpoint,
                keys: { p256dh: subscription.p256dh, auth: subscription.auth },
              },
              payload,
              { TTL: 60 * 60 },
            );
          } catch (error) {
            const statusCode =
              typeof error === 'object' &&
              error !== null &&
              'statusCode' in error
                ? Number((error as { statusCode?: unknown }).statusCode)
                : 0;
            if (statusCode === 404 || statusCode === 410) {
              try {
                await this.repo.removeByEndpoint(subscription.endpoint);
              } catch {
                // A limpeza não deve interromper o envio para outros dispositivos.
              }
            }
          }
        }),
      );
    }
  }
}
