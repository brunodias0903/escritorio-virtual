import { useCallback, useEffect, useRef, useState } from 'react';

import {
  OFFLINE_RELOAD_INTERVAL_MS,
  createOfflineReloader,
  type OfflineReloadState,
  type OfflineReloader,
} from '@/shared/lib/offlineReload';

type Options = {
  disconnected: boolean;
  healthUrl: string;
  intervalMs?: number;
};

/**
 * Recarrega o navegador periodicamente enquanto o usuário estiver sem conexão
 * com o servidor, verificando antes se o servidor já voltou a responder.
 */
export function useOfflineAutoReload({
  disconnected,
  healthUrl,
  intervalMs = OFFLINE_RELOAD_INTERVAL_MS,
}: Options) {
  const initialSeconds = Math.max(1, Math.ceil(intervalMs / 1_000));
  const [reloadState, setReloadState] = useState<OfflineReloadState>({
    active: false,
    checking: false,
    secondsLeft: initialSeconds,
  });
  const reloaderRef = useRef<OfflineReloader | null>(null);

  useEffect(() => {
    if (!disconnected) {
      reloaderRef.current = null;
      return;
    }

    let alive = true;
    const reloader = createOfflineReloader({
      healthUrl,
      intervalMs,
      onStateChange: (next) => {
        queueMicrotask(() => {
          if (alive) setReloadState(next);
        });
      },
    });
    reloaderRef.current = reloader;
    reloader.start();

    const onOnline = () => reloader.handleOnline();
    const onVisibilityChange = () =>
      reloader.handleVisibilityChange(document.visibilityState === 'visible');

    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      alive = false;
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      reloader.stop();
      if (reloaderRef.current === reloader) {
        reloaderRef.current = null;
      }
    };
  }, [disconnected, healthUrl, intervalMs]);

  const retryNow = useCallback(async (): Promise<boolean> => {
    if (!reloaderRef.current) return false;
    return reloaderRef.current.attemptReload();
  }, []);

  return {
    active: disconnected,
    checking: disconnected ? reloadState.checking : false,
    secondsLeft: disconnected
      ? reloadState.active
        ? reloadState.secondsLeft
        : initialSeconds
      : 0,
    retryNow,
  };
}
