import { useCallback, useEffect, useRef, useState } from 'react';

import { calendarApi } from '@/app/api';
import type { Status } from '@/shared/domain';

import { useCalendarStore } from '../model/calendarStore';
import {
  decideAutoMeetingStatus,
  findActiveMeetingKey,
} from '../model/meetingAutoStatus';

const POLL_WINDOW_PAST_MS = 2 * 60 * 60 * 1000;
const POLL_WINDOW_FUTURE_MS = 12 * 60 * 60 * 1000;
const BACKGROUND_REFRESH_MS = 2 * 60 * 1000;
const STATUS_CHECK_MS = 30 * 1000;

type Options = {
  token: string;
  serverId: string;
  userEmail: string;
  connected: boolean;
  currentStatus: Status | undefined;
  onAutoStatus: (next: Status) => void;
};

/**
 * Mantém a janela de reuniões do dia sincronizada em tempo real e alterna
 * automaticamente o status do usuário para "Em reunião" durante reuniões ativas
 * (quando a preferência estiver ligada e sem sobrescrever escolhas manuais).
 */
export function useMeetingAutoStatus({
  token,
  serverId,
  userEmail,
  connected,
  currentStatus,
  onAutoStatus,
}: Options) {
  const events = useCalendarStore((s) => s.events);
  const googleEvents = useCalendarStore((s) => s.googleEvents);
  const revision = useCalendarStore((s) => s.revision);
  const autoEnabled = useCalendarStore((s) => s.autoMeetingStatus);

  const [hasActiveMeeting, setHasActiveMeeting] = useState(false);

  const autoManagedRef = useRef(false);
  const manualOverrideKeyRef = useRef<string | null>(null);
  const activeMeetingKeyRef = useRef<string | null>(null);
  const currentStatusRef = useRef(currentStatus);
  const onAutoStatusRef = useRef(onAutoStatus);

  useEffect(() => {
    currentStatusRef.current = currentStatus;
  }, [currentStatus]);

  useEffect(() => {
    onAutoStatusRef.current = onAutoStatus;
  }, [onAutoStatus]);

  // Busca a janela de hoje ao conectar, periodicamente e com debounce/jitter após `calendarChanged`.
  useEffect(() => {
    if (!connected) return;
    let alive = true;

    const loadWindow = async () => {
      const now = Date.now();
      const res = await calendarApi.listEvents(
        token,
        serverId,
        now - POLL_WINDOW_PAST_MS,
        now + POLL_WINDOW_FUTURE_MS,
      );
      if (alive && res.ok) {
        useCalendarStore.getState().setSnapshot(res.data);
      }
    };

    const delayMs = revision > 0 ? 180 + Math.floor(Math.random() * 240) : 0;
    const initialTimer = window.setTimeout(() => {
      void loadWindow();
    }, delayMs);
    const interval = window.setInterval(() => {
      void loadWindow();
    }, BACKGROUND_REFRESH_MS);

    return () => {
      alive = false;
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [connected, token, serverId, revision]);

  // Avalia a cada 30s (e sempre que os eventos mudam) se há reunião ativa agora.
  useEffect(() => {
    if (!connected) return;

    const evaluate = () => {
      const activeKey = findActiveMeetingKey(
        events,
        googleEvents,
        userEmail,
        Date.now(),
      );
      activeMeetingKeyRef.current = activeKey;
      setHasActiveMeeting(activeKey !== null);

      const decision = decideAutoMeetingStatus({
        enabled: autoEnabled,
        currentStatus: currentStatusRef.current,
        activeMeetingKey: activeKey,
        autoManaged: autoManagedRef.current,
        manuallyOverriddenKey: manualOverrideKeyRef.current,
      });
      autoManagedRef.current = decision.autoManaged;
      manualOverrideKeyRef.current = decision.manuallyOverriddenKey;
      if (decision.nextStatus) {
        onAutoStatusRef.current(decision.nextStatus);
      }
    };

    const micro = window.setTimeout(evaluate, 0);
    const timer = window.setInterval(evaluate, STATUS_CHECK_MS);
    return () => {
      window.clearTimeout(micro);
      window.clearInterval(timer);
    };
  }, [connected, events, googleEvents, userEmail, autoEnabled]);

  const notifyManualStatusChange = useCallback((next: Status) => {
    autoManagedRef.current = false;
    if (activeMeetingKeyRef.current && next !== 'meeting') {
      manualOverrideKeyRef.current = activeMeetingKeyRef.current;
    } else if (next === 'meeting') {
      manualOverrideKeyRef.current = null;
    }
  }, []);

  return { hasActiveMeeting, notifyManualStatusChange };
}
