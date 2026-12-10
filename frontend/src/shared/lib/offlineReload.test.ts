import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  OFFLINE_RELOAD_INTERVAL_MS,
  createOfflineReloader,
  isServerReachable,
  type OfflineReloadState,
} from './offlineReload';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('isServerReachable', () => {
  it('retorna false imediatamente quando o navegador está offline', async () => {
    const fetchFn = vi.fn<typeof fetch>();
    const reachable = await isServerReachable('https://app.test/api/healthz', {
      fetchFn,
      isOnline: () => false,
    });
    expect(reachable).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('retorna true quando /api/healthz responde 200 sem cache', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue({
      ok: true,
      status: 200,
    } as Response);

    const reachable = await isServerReachable('https://app.test/api/healthz', {
      fetchFn,
      isOnline: () => true,
    });

    expect(reachable).toBe(true);
    expect(fetchFn).toHaveBeenCalledWith(
      'https://app.test/api/healthz',
      expect.objectContaining({
        method: 'GET',
        cache: 'no-store',
      }),
    );
  });

  it('retorna false quando a resposta é 502 ou ocorre erro de rede', async () => {
    const badGateway = vi.fn<typeof fetch>().mockResolvedValue({
      ok: false,
      status: 502,
    } as Response);
    expect(
      await isServerReachable('https://app.test/api/healthz', {
        fetchFn: badGateway,
        isOnline: () => true,
      }),
    ).toBe(false);

    const networkError = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new TypeError('Failed to fetch'));
    expect(
      await isServerReachable('https://app.test/api/healthz', {
        fetchFn: networkError,
        isOnline: () => true,
      }),
    ).toBe(false);
  });

  it('aborta e retorna false se o servidor não responder dentro do timeout', async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn<typeof fetch>((_input, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });

    const pending = isServerReachable('https://app.test/api/healthz', {
      fetchFn,
      timeoutMs: 2_000,
      isOnline: () => true,
    });

    await vi.advanceTimersByTimeAsync(2_000);
    expect(await pending).toBe(false);
  });
});

describe('createOfflineReloader', () => {
  it('faz contagem regressiva, tenta periodicamente e recarrega assim que o servidor volta', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));

    const states: OfflineReloadState[] = [];
    const probe = vi
      .fn<() => Promise<boolean>>()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    const reload = vi.fn();

    const reloader = createOfflineReloader({
      healthUrl: 'https://app.test/api/healthz',
      intervalMs: 3_000,
      tickMs: 1_000,
      probe,
      reload,
      onStateChange: (s) => states.push(s),
    });

    reloader.start();
    // start duplicado é idempotente
    reloader.start();
    expect(reloader.getState()).toEqual({
      active: true,
      checking: false,
      secondsLeft: 3,
    });

    await vi.advanceTimersByTimeAsync(2_000);
    expect(reloader.getState().secondsLeft).toBe(1);
    expect(probe).not.toHaveBeenCalled();

    // Primeira tentativa aos 3s: servidor ainda indisponível -> não recarrega e reinicia contagem
    await vi.advanceTimersByTimeAsync(1_000);
    expect(probe).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
    expect(reloader.getState()).toEqual({
      active: true,
      checking: false,
      secondsLeft: 3,
    });

    // Segunda tentativa após mais 3s: servidor disponível -> recarrega o navegador
    await vi.advanceTimersByTimeAsync(3_000);
    expect(probe).toHaveBeenCalledTimes(2);
    expect(reload).toHaveBeenCalledTimes(1);

    // Após recarregar, o timer é limpo e não dispara novas sondagens
    await vi.advanceTimersByTimeAsync(10_000);
    expect(probe).toHaveBeenCalledTimes(2);
    expect(states.some((s) => s.checking)).toBe(true);
  });

  it('não recarrega se for interrompido enquanto a checagem está em andamento', async () => {
    let resolveProbe!: (value: boolean) => void;
    const probe = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveProbe = resolve;
        }),
    );
    const reload = vi.fn();

    const reloader = createOfflineReloader({
      healthUrl: 'https://app.test/api/healthz',
      intervalMs: OFFLINE_RELOAD_INTERVAL_MS,
      probe,
      reload,
    });

    reloader.start();
    const attempt = reloader.attemptReload();
    // Evita sondagens concorrentes enquanto já está checando
    expect(await reloader.attemptReload()).toBe(false);

    reloader.stop();
    resolveProbe(true);

    expect(await attempt).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    expect(reloader.getState()).toEqual({
      active: false,
      checking: false,
      secondsLeft: 0,
    });
  });

  it('reage imediatamente ao evento online e ao retorno da aba após throttling', async () => {
    let currentTime = 1_000;
    const probe = vi
      .fn<() => Promise<boolean>>()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(true);
    const reload = vi.fn();

    const reloader = createOfflineReloader({
      healthUrl: 'https://app.test/api/healthz',
      intervalMs: 10_000,
      now: () => currentTime,
      probe,
      reload,
      setIntervalFn: (() => 1) as unknown as typeof globalThis.setInterval,
      clearIntervalFn: vi.fn(),
    });

    reloader.start();

    // Evento online dispara checagem imediata (mesmo falhando com exceção, recupera)
    reloader.handleOnline();
    await Promise.resolve();
    await Promise.resolve();
    expect(probe).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();

    // Aba ficou visível mas ainda falta tempo: apenas atualiza contador
    currentTime += 4_000;
    reloader.handleVisibilityChange(true);
    expect(reloader.getState().secondsLeft).toBe(6);
    expect(probe).toHaveBeenCalledTimes(1);

    // Aba invisível não faz nada
    reloader.handleVisibilityChange(false);
    expect(probe).toHaveBeenCalledTimes(1);

    // Aba volta a ficar visível depois que o intervalo venceu: checa e recarrega
    currentTime += 7_000;
    reloader.handleVisibilityChange(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(probe).toHaveBeenCalledTimes(2);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('usa window.location.reload por padrão quando disponível', async () => {
    const reload = vi.fn();
    vi.stubGlobal('window', { location: { reload } });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, status: 200 }),
    );

    const reloader = createOfflineReloader({
      healthUrl: 'https://app.test/api/healthz',
      setIntervalFn: (() => 1) as unknown as typeof globalThis.setInterval,
      clearIntervalFn: vi.fn(),
    });

    reloader.start();
    const reloaded = await reloader.attemptReload();
    expect(reloaded).toBe(true);
    expect(reload).toHaveBeenCalledOnce();
  });
});
