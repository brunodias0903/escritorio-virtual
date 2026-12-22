import { randomUUID } from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { isOriginAllowed } from '../../config/origin.js';
import type { LocalAccountRepository } from '../../modules/auth/auth.repository.js';
import type { AuthService } from '../../modules/auth/auth.service.js';
import type { ChatService } from '../../modules/chat/chat.service.js';
import type { ChatPushInput } from '../../modules/notifications/push.service.js';
import type { DeskService } from '../../modules/desks/desks.service.js';
import type { MediaService } from '../../modules/media/media.service.js';
import type {
  OfficeService,
  Outgoing,
} from '../../modules/office/office.service.js';
import type { ProfileRepository } from '../../modules/office/profile.repository.js';
import type { Cluster } from '../../modules/realtime/cluster.js';
import { Connection } from '../../modules/realtime/connection.js';
import type { ServerRepository } from '../../modules/workspace/workspace.repository.js';
import type { ServerMessage } from '../../shared/domain/index.js';

const MAX_WS_PAYLOAD_BYTES = 65_536;
const JOIN_TIMEOUT_MS = 5_000;
const WS_HEARTBEAT_MS = 30_000;

export type WsGatewayDeps = {
  office: OfficeService;
  auth: AuthService;
  chat: ChatService;
  desks: DeskService;
  media: MediaService;
  profiles: ProfileRepository;
  accounts: LocalAccountRepository;
  servers?: ServerRepository;
  pushChat?: (input: ChatPushInput) => Promise<void>;
  allowedOrigins: readonly string[];
  onError?: (error: unknown) => void;
};

const send = (socket: WebSocket, message: ServerMessage): void => {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
};

/**
 * Camada de transporte WebSocket: gerencia os sockets ativos desta instância,
 * entrega mensagens filtradas por sala/e-mail e delega eventos à `Connection`.
 */
export class WsGateway {
  private readonly sockets = new Map<string, WebSocket>();
  private readonly activeByEmail = new Map<
    string,
    {
      id: string;
      displace: () => Promise<void>;
      kick: (
        action: 'banned' | 'kicked' | 'restricted' | 'removed',
        reason?: string,
      ) => Promise<void>;
    }
  >();
  private readonly deps: WsGatewayDeps;
  private readonly onError: (error: unknown) => void;
  private wss: WebSocketServer | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;

  constructor(deps: WsGatewayDeps) {
    this.deps = deps;
    this.onError = deps.onError ?? ((error) => console.error('[erro]', error));
  }

  /** Entrega aos sockets desta instância que devem receber a mensagem. */
  deliverLocal = (sender: string, outgoing: Outgoing): void => {
    if (outgoing.message.type === 'accountModerated' && outgoing.emails) {
      const { action, reason } = outgoing.message;
      for (const email of outgoing.emails) {
        const active = this.activeByEmail.get(email);
        if (active) {
          void active.kick(action, reason).catch(this.onError);
        }
      }
      return;
    }
    const { office } = this.deps;
    const targetServerId = outgoing.serverId ?? office.serverIdOf(sender);
    for (const [id, socket] of this.sockets) {
      if (outgoing.to === 'self' && id !== sender) continue;
      if (outgoing.to === 'others' && id === sender) continue;
      if (
        outgoing.to !== 'self' &&
        !outgoing.crossServer &&
        office.serverIdOf(id) !== targetServerId
      ) {
        continue;
      }
      if (outgoing.map && office.players.get(id)?.map !== outgoing.map) {
        continue;
      }
      if (outgoing.emails) {
        const email = office.emailOf(id);
        if (!email || !outgoing.emails.includes(email)) continue;
      }
      send(socket, outgoing.message);
    }
  };

  /** Liga o servidor WebSocket ao servidor HTTP e ao cluster. */
  attach(server: HttpServer, cluster: Cluster): void {
    const wss = new WebSocketServer({
      server,
      maxPayload: MAX_WS_PAYLOAD_BYTES,
      verifyClient: ({ origin }: { origin: string }) =>
        isOriginAllowed(origin, this.deps.allowedOrigins),
    });

    const alive = new WeakMap<WebSocket, boolean>();

    wss.on('connection', (socket) => {
      alive.set(socket, true);
      socket.on('pong', () => {
        alive.set(socket, true);
      });
      const id = randomUUID();
      const connection = new Connection({
        id,
        office: this.deps.office,
        cluster,
        auth: this.deps.auth,
        chat: this.deps.chat,
        desks: this.deps.desks,
        media: this.deps.media,
        profiles: this.deps.profiles,
        accounts: this.deps.accounts,
        ...(this.deps.servers ? { servers: this.deps.servers } : {}),
        ...(this.deps.pushChat ? { pushChat: this.deps.pushChat } : {}),
        send: (message) => send(socket, message),
        close: (code, reason) => socket.close(code, reason),
        attach: () => this.sockets.set(id, socket),
        detach: () => this.sockets.delete(id),
        claimSession: async (email) => {
          const prev = this.activeByEmail.get(email);
          const hadOther = prev !== undefined && prev.id !== id;
          if (hadOther) {
            await prev.displace();
          }
          this.activeByEmail.set(email, {
            id,
            displace: () => connection.displace(),
            kick: (action, reason) => connection.kick(action, reason),
          });
          return hadOther;
        },
        releaseSession: (email) => {
          if (this.activeByEmail.get(email)?.id === id) {
            this.activeByEmail.delete(email);
          }
        },
      });

      // Quem não se identifica logo é desconectado.
      const timer = setTimeout(() => {
        if (!connection.started) socket.close(4401, 'join_timeout');
      }, JOIN_TIMEOUT_MS);

      socket.on('message', (raw) => {
        let data: unknown;
        try {
          data = JSON.parse(raw.toString());
        } catch {
          return;
        }
        connection.handle(data).catch(this.onError);
      });

      socket.on('close', () => {
        clearTimeout(timer);
        connection.dispose().catch(this.onError);
      });

      socket.on('error', this.onError);
    });

    wss.on('error', this.onError);
    this.heartbeatTimer = setInterval(() => {
      for (const socket of this.sockets.values()) {
        if (alive.get(socket) === false) {
          socket.terminate();
          continue;
        }
        alive.set(socket, false);
        socket.ping();
      }
    }, WS_HEARTBEAT_MS);
    this.heartbeatTimer.unref();
    this.wss = wss;
  }

  /** Encerra novas conexões e fecha os sockets abertos com código 1001. */
  close(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    this.wss?.close();
    for (const socket of this.sockets.values()) {
      socket.close(1001, 'server_shutdown');
    }
  }
}
