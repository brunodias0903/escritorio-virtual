import {
  ServerMessageSchema,
  type ClientMessage,
  type ServerMessage,
} from '@/shared/domain';

export type SocketStatus = 'connecting' | 'open' | 'closed';

export type SocketCloseInfo = {
  code?: number;
  reason?: string;
};

/** Indica se o encerramento do socket foi recusa definitiva de acesso (não resolve recarregando). */
export const isPermanentSocketClose = (info: SocketCloseInfo): boolean =>
  info.code === 4403 || (info.code === 4401 && info.reason === 'unauthorized');

/** O mínimo de WebSocket que usamos (facilita injeção nos testes). */
export type SocketLike = {
  readyState?: number;
  onopen: (() => void) | null;
  onclose: ((event?: SocketCloseInfo) => void) | null;
  onerror: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  send: (data: string) => void;
  close: () => void;
};

export type OfficeSocket = {
  /** Envia um pedido ao servidor. Devolve false se a conexão não estiver aberta. */
  send: (message: Exclude<ClientMessage, { type: 'join' }>) => boolean;
  close: () => void;
};

type Options = {
  url: string;
  /** Token de sessão (JWT) devolvido pelo login. */
  token: string;
  /** Servidor ativo cujo escritório esta conexão deve escopar. */
  serverId?: string;
  onMessage: (message: ServerMessage) => void;
  onStatus: (status: SocketStatus) => void;
  onClose?: (info: SocketCloseInfo) => void;
  createSocket?: (url: string) => SocketLike;
};

const defaultCreateSocket = (url: string): SocketLike =>
  new WebSocket(url) as unknown as SocketLike;

export const connectOffice = ({
  url,
  token,
  serverId = 'default',
  onMessage,
  onStatus,
  onClose,
  createSocket = defaultCreateSocket,
}: Options): OfficeSocket => {
  const socket = createSocket(url);
  let open = false;
  onStatus('connecting');

  const send = (message: ClientMessage): boolean => {
    if (!open || (socket.readyState !== undefined && socket.readyState !== 1)) {
      return false;
    }
    try {
      socket.send(JSON.stringify(message));
      return true;
    } catch {
      open = false;
      onStatus('closed');
      return false;
    }
  };

  socket.onopen = () => {
    open = true;
    onStatus('open');
    send({ type: 'join', token, serverId });
  };

  socket.onclose = (event) => {
    open = false;
    onStatus('closed');
    onClose?.({ code: event?.code, reason: event?.reason });
  };

  socket.onerror = () => {
    open = false;
    onStatus('closed');
  };

  socket.onmessage = (event) => {
    if (typeof event.data !== 'string') return;
    let data: unknown;
    try {
      data = JSON.parse(event.data);
    } catch {
      return;
    }
    const parsed = ServerMessageSchema.safeParse(data);
    if (parsed.success) onMessage(parsed.data);
  };

  return { send, close: () => socket.close() };
};
