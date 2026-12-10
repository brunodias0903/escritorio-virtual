/** Intervalo padrão entre tentativas de recarregar o navegador quando desconectado (15s). */
export const OFFLINE_RELOAD_INTERVAL_MS = 15_000;
/** Tempo máximo de espera da checagem de saúde do servidor antes de abortar (5s). */
export const OFFLINE_PROBE_TIMEOUT_MS = 5_000;
/** Frequência de atualização do contador regressivo na interface (1s). */
export const OFFLINE_RELOAD_TICK_MS = 1_000;

export type OfflineReloadState = {
  active: boolean;
  checking: boolean;
  secondsLeft: number;
};

export type ServerReachabilityOptions = {
  timeoutMs?: number;
  fetchFn?: typeof fetch;
  isOnline?: () => boolean;
};

export type OfflineReloaderOptions = {
  healthUrl: string;
  intervalMs?: number;
  tickMs?: number;
  probeTimeoutMs?: number;
  onStateChange?: (state: OfflineReloadState) => void;
  probe?: () => Promise<boolean>;
  reload?: () => void;
  now?: () => number;
  setIntervalFn?: typeof globalThis.setInterval;
  clearIntervalFn?: typeof globalThis.clearInterval;
};

export type OfflineReloader = {
  start: () => void;
  stop: () => void;
  attemptReload: () => Promise<boolean>;
  handleOnline: () => void;
  handleVisibilityChange: (visible: boolean) => void;
  getState: () => OfflineReloadState;
};

const defaultIsOnline = (): boolean =>
  typeof navigator === 'undefined' ? true : navigator.onLine !== false;

const defaultReload = (): void => {
  if (typeof window !== 'undefined') {
    window.location.reload();
  }
};

/**
 * Verifica se o servidor (e o proxy web, quando na mesma origem) já voltou a responder.
 * Evita recarregar enquanto o servidor ainda está reiniciando/fora do ar, impedindo
 * que o navegador caia numa página de erro 502/offline e pare de tentar automaticamente.
 */
export async function isServerReachable(
  healthUrl: string,
  options: ServerReachabilityOptions = {},
): Promise<boolean> {
  const isOnline = options.isOnline ?? defaultIsOnline;
  if (!isOnline()) return false;

  const fetchFn = options.fetchFn ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? OFFLINE_PROBE_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchFn(healthUrl, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

/**
 * Controla tentativas periódicas de recarregar o navegador enquanto o cliente
 * estiver sem conexão com o servidor (ex.: durante deploys contínuos na main).
 */
export function createOfflineReloader(
  options: OfflineReloaderOptions,
): OfflineReloader {
  const intervalMs = Math.max(
    1_000,
    options.intervalMs ?? OFFLINE_RELOAD_INTERVAL_MS,
  );
  const tickMs = Math.max(100, options.tickMs ?? OFFLINE_RELOAD_TICK_MS);
  const probeTimeoutMs = options.probeTimeoutMs ?? OFFLINE_PROBE_TIMEOUT_MS;
  const probe =
    options.probe ??
    (() => isServerReachable(options.healthUrl, { timeoutMs: probeTimeoutMs }));
  const reload = options.reload ?? defaultReload;
  const now = options.now ?? Date.now;
  const setIntervalFn = options.setIntervalFn ?? globalThis.setInterval;
  const clearIntervalFn = options.clearIntervalFn ?? globalThis.clearInterval;

  let active = false;
  let checking = false;
  let nextAttemptAt = 0;
  let timer: ReturnType<typeof globalThis.setInterval> | null = null;
  let state: OfflineReloadState = {
    active: false,
    checking: false,
    secondsLeft: 0,
  };

  const emit = (next: OfflineReloadState) => {
    if (
      state.active === next.active &&
      state.checking === next.checking &&
      state.secondsLeft === next.secondsLeft
    ) {
      return;
    }
    state = next;
    options.onStateChange?.(state);
  };

  const computeSecondsLeft = (): number =>
    Math.max(0, Math.ceil((nextAttemptAt - now()) / 1_000));

  const clearTimer = () => {
    if (timer !== null) {
      clearIntervalFn(timer);
      timer = null;
    }
  };

  const attemptReload = async (): Promise<boolean> => {
    if (!active || checking) return false;
    checking = true;
    emit({ active: true, checking: true, secondsLeft: 0 });

    let reachable: boolean;
    try {
      reachable = await probe();
    } catch {
      reachable = false;
    }

    if (!active) return false;

    if (reachable) {
      clearTimer();
      checking = false;
      reload();
      return true;
    }

    checking = false;
    nextAttemptAt = now() + intervalMs;
    emit({
      active: true,
      checking: false,
      secondsLeft: computeSecondsLeft(),
    });
    return false;
  };

  const start = () => {
    if (active) return;
    active = true;
    checking = false;
    nextAttemptAt = now() + intervalMs;
    emit({
      active: true,
      checking: false,
      secondsLeft: computeSecondsLeft(),
    });
    timer = setIntervalFn(() => {
      if (!active || checking) return;
      if (now() >= nextAttemptAt) {
        void attemptReload();
        return;
      }
      emit({
        active: true,
        checking: false,
        secondsLeft: computeSecondsLeft(),
      });
    }, tickMs);
  };

  const stop = () => {
    clearTimer();
    active = false;
    checking = false;
    nextAttemptAt = 0;
    emit({ active: false, checking: false, secondsLeft: 0 });
  };

  const handleOnline = () => {
    if (!active || checking) return;
    void attemptReload();
  };

  const handleVisibilityChange = (visible: boolean) => {
    if (!visible || !active || checking) return;
    if (now() >= nextAttemptAt) {
      void attemptReload();
    } else {
      emit({
        active: true,
        checking: false,
        secondsLeft: computeSecondsLeft(),
      });
    }
  };

  return {
    start,
    stop,
    attemptReload,
    handleOnline,
    handleVisibilityChange,
    getState: () => state,
  };
}
