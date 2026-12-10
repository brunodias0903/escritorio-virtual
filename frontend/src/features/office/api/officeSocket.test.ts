import type { ServerMessage } from '@/shared/domain';
import { describe, expect, it, vi } from 'vitest';
import {
  connectOffice,
  isPermanentSocketClose,
  type SocketCloseInfo,
  type SocketLike,
  type SocketStatus,
} from './officeSocket';

const fakeSocket = () => {
  const socket: SocketLike & { sent: string[]; closed: boolean } = {
    onopen: null,
    onclose: null,
    onerror: null,
    onmessage: null,
    sent: [],
    closed: false,
    send(data) {
      this.sent.push(data);
    },
    close() {
      this.closed = true;
    },
  };
  return socket;
};

const setup = () => {
  const socket = fakeSocket();
  const messages: ServerMessage[] = [];
  const statuses: SocketStatus[] = [];
  const office = connectOffice({
    url: 'ws://x',
    token: 'tok',
    onMessage: (m) => messages.push(m),
    onStatus: (s) => statuses.push(s),
    createSocket: () => socket,
  });
  return { socket, messages, statuses, office };
};

describe('connectOffice', () => {
  it('envia join com a sessão ao abrir', () => {
    const { socket, statuses } = setup();
    socket.onopen?.();
    expect(statuses).toEqual(['connecting', 'open']);
    expect(JSON.parse(socket.sent[0]!)).toEqual({
      type: 'join',
      token: 'tok',
      serverId: 'default',
    });
  });

  it('só envia pedidos depois de abrir e para de enviar ao fechar', () => {
    const { socket, office } = setup();
    expect(office.send({ type: 'move', x: 1, y: 2 })).toBe(false);
    expect(socket.sent).toHaveLength(0);
    socket.onopen?.();
    expect(office.send({ type: 'move', x: 1, y: 2 })).toBe(true);
    expect(JSON.parse(socket.sent[1]!)).toEqual({ type: 'move', x: 1, y: 2 });
    expect(office.send({ type: 'chat', channel: 'geral', text: 'oi' })).toBe(
      true,
    );
    expect(JSON.parse(socket.sent[2]!)).toEqual({
      type: 'chat',
      channel: 'geral',
      text: 'oi',
    });
    socket.onclose?.();
    expect(office.send({ type: 'move', x: 3, y: 4 })).toBe(false);
    expect(socket.sent).toHaveLength(3);
  });

  it('devolve false e fecha status se readyState não estiver aberto ou send falhar', () => {
    const { socket, statuses, office } = setup();
    socket.onopen?.();
    socket.readyState = 3;
    expect(office.send({ type: 'takeover' })).toBe(false);

    socket.readyState = 1;
    socket.send = () => {
      throw new Error('broken pipe');
    };
    expect(office.send({ type: 'takeover' })).toBe(false);
    expect(statuses.at(-1)).toBe('closed');
  });

  it('entrega apenas mensagens válidas do servidor', () => {
    const { socket, messages } = setup();
    socket.onmessage?.({ data: JSON.stringify({ type: 'left', id: 'b' }) });
    socket.onmessage?.({ data: JSON.stringify({ type: 'nada' }) });
    socket.onmessage?.({ data: 'não é json' });
    socket.onmessage?.({ data: 123 });
    expect(messages).toEqual([{ type: 'left', id: 'b' }]);
  });

  it('marca como fechado em erro, repassa detalhes do fechamento e fecha o socket', () => {
    const closes: SocketCloseInfo[] = [];
    const socket = fakeSocket();
    const statuses: SocketStatus[] = [];
    const office = connectOffice({
      url: 'ws://x',
      token: 'tok',
      onMessage: () => {},
      onStatus: (s) => statuses.push(s),
      onClose: (info) => closes.push(info),
      createSocket: () => socket,
    });
    socket.onerror?.();
    expect(statuses.at(-1)).toBe('closed');
    socket.onclose?.({ code: 1001, reason: 'server_shutdown' });
    expect(closes).toEqual([{ code: 1001, reason: 'server_shutdown' }]);
    office.close();
    expect(socket.closed).toBe(true);
  });

  it('classifica corretamente encerramentos permanentes vs temporários', () => {
    expect(isPermanentSocketClose({ code: 4403, reason: 'forbidden' })).toBe(
      true,
    );
    expect(isPermanentSocketClose({ code: 4401, reason: 'unauthorized' })).toBe(
      true,
    );
    expect(isPermanentSocketClose({ code: 4401, reason: 'join_timeout' })).toBe(
      false,
    );
    expect(
      isPermanentSocketClose({ code: 1001, reason: 'server_shutdown' }),
    ).toBe(false);
    expect(isPermanentSocketClose({ code: 1006 })).toBe(false);
    expect(isPermanentSocketClose({})).toBe(false);
  });

  it('usa WebSocket global por padrão', () => {
    const instances: string[] = [];
    vi.stubGlobal(
      'WebSocket',
      class {
        constructor(url: string) {
          instances.push(url);
        }
      },
    );
    connectOffice({
      url: 'ws://y',
      token: 'tok',
      onMessage: () => {},
      onStatus: () => {},
    });
    expect(instances).toEqual(['ws://y']);
    vi.unstubAllGlobals();
  });
});
