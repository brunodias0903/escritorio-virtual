import { useCallback, useEffect, useState } from 'react';

import type { ChatNotifyMode } from '@/features/chat/model/notificationPrefsStore';

import { decodeVapidKey, pushApi, type PushConfig } from '../api/pushApi';
import { resolvePushPermission } from '../model/pushPermission';

type PermissionState = NotificationPermission | 'unsupported';

type PushState = {
  config: PushConfig | null;
  permission: PermissionState;
  subscribed: boolean;
  busy: boolean;
  error: string | null;
};

const initialPermission = (): PermissionState => {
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

  return { ...state, enable, disable, refresh: syncExistingSubscription };
}
