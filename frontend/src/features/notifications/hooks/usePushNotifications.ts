import { useCallback, useEffect, useState } from 'react';

import type { ChatNotifyMode } from '@/features/chat/model/notificationPrefsStore';

import { decodeVapidKey, pushApi, type PushConfig } from '../api/pushApi';
import { resolvePushPermission } from '../model/pushPermission';
import {
  PUSH_PROMPT_DISMISSED_KEY,
  type PushPermissionState,
} from '../model/pushUiState';

export type { PushPermissionState };

type PushState = {
  config: PushConfig | null;
  permission: PushPermissionState;
  subscribed: boolean;
  busy: boolean;
  error: string | null;
};

const readPromptDismissed = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(PUSH_PROMPT_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
};

const writePromptDismissed = (dismissed: boolean) => {
  if (typeof window === 'undefined') return;
  try {
    if (dismissed) {
      window.localStorage.setItem(PUSH_PROMPT_DISMISSED_KEY, '1');
    } else {
      window.localStorage.removeItem(PUSH_PROMPT_DISMISSED_KEY);
    }
  } catch {
    // Armazenamento local opcional.
  }
};

const initialPermission = (): PushPermissionState => {
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !window.isSecureContext
  ) {
    return 'unsupported';
  }
  return Notification.permission;
};

export function usePushNotifications(
  token: string,
  notifyMode: ChatNotifyMode,
) {
  const [state, setState] = useState<PushState>(() => ({
    config: null,
    permission: initialPermission(),
    subscribed: false,
    busy: false,
    error: null,
  }));
  const [promptDismissed, setPromptDismissed] = useState<boolean>(() =>
    readPromptDismissed(),
  );

  const dismissPrompt = useCallback(() => {
    setPromptDismissed(true);
    writePromptDismissed(true);
  }, []);

  const reopenPrompt = useCallback(() => {
    setPromptDismissed(false);
    writePromptDismissed(false);
  }, []);

  const syncExistingSubscription = useCallback(async () => {
    const configResult = await pushApi.getConfig();
    const config = configResult.ok ? configResult.data : null;
    if (
      !config?.enabled ||
      !config.publicKey ||
      initialPermission() !== 'granted'
    ) {
      setState((current) => ({
        ...current,
        config,
        permission: initialPermission(),
        subscribed: false,
      }));
      return;
    }

    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      const stateResult = await pushApi.getState(token);
      if (subscription) {
        const saved = await pushApi.saveSubscription(
          token,
          subscription.toJSON(),
          notifyMode,
        );
        setState((current) => ({
          ...current,
          config,
          permission: Notification.permission,
          subscribed: saved.ok,
        }));
      } else {
        setState((current) => ({
          ...current,
          config,
          permission: Notification.permission,
          subscribed: false,
        }));
      }
      if (!stateResult.ok) {
        setState((current) => ({ ...current, error: stateResult.error }));
      }
    } catch {
      setState((current) => ({
        ...current,
        config,
        permission: initialPermission(),
        subscribed: false,
      }));
    }
  }, [notifyMode, token]);

  useEffect(() => {
    void Promise.resolve().then(syncExistingSubscription);
  }, [syncExistingSubscription]);

  useEffect(() => {
    if (!state.subscribed) return;
    const report = async (visible = document.visibilityState === 'visible') => {
      try {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) {
          await pushApi.updatePresence(token, subscription.endpoint, visible);
        }
      } catch {
        // A presença é uma otimização para evitar avisos duplicados.
      }
    };
    const onVisibilityChange = () => {
      void report(document.visibilityState === 'visible');
    };
    const onPageHide = () => void report(false);
    const timer = window.setInterval(() => void report(), 25_000);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    void report();
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [state.subscribed, token]);

  const enable = useCallback(async () => {
    if (initialPermission() === 'unsupported') {
      setState((current) => ({ ...current, error: 'unsupported' }));
      return false;
    }
    const permissionRequest = resolvePushPermission(
      Notification.permission,
      () => Notification.requestPermission(),
    );
    setState((current) => ({ ...current, busy: true, error: null }));
    try {
      const permission = await permissionRequest;
      if (permission !== 'granted') {
        setState((current) => ({
          ...current,
          permission,
          subscribed: false,
          busy: false,
          error: permission === 'denied' ? 'permission_denied' : null,
        }));
        return false;
      }
      const configResult = await pushApi.getConfig();
      if (
        !configResult.ok ||
        !configResult.data.enabled ||
        !configResult.data.publicKey
      ) {
        setState((current) => ({
          ...current,
          busy: false,
          config: configResult.ok ? configResult.data : null,
          error: 'push_unavailable',
        }));
        return false;
      }
      const registration = await navigator.serviceWorker.ready;
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeVapidKey(configResult.data.publicKey),
        }));
      const saved = await pushApi.saveSubscription(
        token,
        subscription.toJSON(),
        notifyMode,
      );
      if (saved.ok) {
        setPromptDismissed(false);
        writePromptDismissed(false);
      }
      setState((current) => ({
        ...current,
        config: configResult.data,
        permission: Notification.permission,
        subscribed: saved.ok,
        busy: false,
        error: saved.ok ? null : saved.error,
      }));
      return saved.ok;
    } catch {
      setState((current) => ({
        ...current,
        permission: initialPermission(),
        subscribed: false,
        busy: false,
        error: 'subscription_failed',
      }));
      return false;
    }
  }, [notifyMode, token]);

  const disable = useCallback(async () => {
    setState((current) => ({ ...current, busy: true, error: null }));
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await pushApi.removeSubscription(token, subscription.endpoint);
        await subscription.unsubscribe();
      }
      setPromptDismissed(true);
      writePromptDismissed(true);
      setState((current) => ({ ...current, subscribed: false, busy: false }));
      return true;
    } catch {
      setState((current) => ({
        ...current,
        busy: false,
        error: 'subscription_failed',
      }));
      return false;
    }
  }, [token]);

  return {
    ...state,
    promptDismissed,
    dismissPrompt,
    reopenPrompt,
    enable,
    disable,
    refresh: syncExistingSubscription,
  };
}

export type PushNotificationsController = ReturnType<
  typeof usePushNotifications
>;
