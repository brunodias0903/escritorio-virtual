import { useCallback, useEffect, useRef, useState } from 'react';

import { calendarApi } from '@/app/api';
import {
  listActiveSpaceReservations,
  type ActiveSpaceReservation,
  type Status,
} from '@/shared/domain';
import { playNotifyChime } from '@/shared/lib/notifySound';
import { showPwaNotification } from '@/shared/lib/pwaNotifications';

import { useCalendarStore } from '../model/calendarStore';
import {
  decideAutoMeetingStatus,
  findActiveMeetingKey,
} from '../model/meetingAutoStatus';
import {
  findDueMeetingReminder,
  type UpcomingMeetingReminder,
} from '../model/meetingReminder';

const POLL_WINDOW_PAST_MS = 24 * 60 * 60 * 1000;
const POLL_WINDOW_FUTURE_MS = 7 * 24 * 60 * 60 * 1000;
const BACKGROUND_REFRESH_MS = 45 * 1000;
const FOCUS_REFRESH_THROTTLE_MS = 10 * 1000;
const STATUS_AND_REMINDER_CHECK_MS = 15 * 1000;

type Options = {
  token: string;
  serverId: string;
  userEmail: string;
  connected: boolean;
  currentStatus: Status | undefined;
  onAutoStatus: (next: Status) => void;
};

/**
 * Mantém a janela de reuniões do dia sincronizada em tempo real, alterna
 * automaticamente o status do usuário para "Em reunião" durante reuniões ativas
 * e dispara o popup de lembrete pré-reunião (10, 5, 3 ou 1 min antes).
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
  const reminderMinutes = useCalendarStore((s) => s.reminderMinutes);

  const [hasActiveMeeting, setHasActiveMeeting] = useState(false);
  const [activeReservations, setActiveReservations] = useState<
    ActiveSpaceReservation[]
  >([]);
  const [activeReminder, setActiveReminder] =
    useState<UpcomingMeetingReminder | null>(null);

  const autoManagedRef = useRef(false);
  const manualOverrideKeyRef = useRef<string | null>(null);
  const activeMeetingKeyRef = useRef<string | null>(null);
  const lastFetchedAtRef = useRef(0);
  const dismissedRemindersRef = useRef<Set<string>>(new Set());
  const alertedRemindersRef = useRef<Set<string>>(new Set());
  const currentStatusRef = useRef(currentStatus);
  const onAutoStatusRef = useRef(onAutoStatus);

  useEffect(() => {
    currentStatusRef.current = currentStatus;
  }, [currentStatus]);

  useEffect(() => {
    onAutoStatusRef.current = onAutoStatus;
  }, [onAutoStatus]);

  // Restaura cache local e pré-carrega a semana em segundo plano (sem apagar outras janelas já carregadas).
  useEffect(() => {
    if (!connected) return;
    let alive = true;
    useCalendarStore.getState().hydrateForServer(serverId);

    const loadWindow = async () => {
      lastFetchedAtRef.current = Date.now();
      const now = Date.now();
      const from = now - POLL_WINDOW_PAST_MS;
      const to = now + POLL_WINDOW_FUTURE_MS;
      const res = await calendarApi.listEvents(token, serverId, from, to);
      if (alive && res.ok) {
        useCalendarStore.getState().mergeSnapshot({
          serverId,
          from,
          to,
          ...res.data,
        });
      }
    };

    const delayMs = revision > 0 ? 50 : 0;
    const initialTimer = window.setTimeout(() => {
      void loadWindow();
    }, delayMs);
    const interval = window.setInterval(() => {
      void loadWindow();
    }, BACKGROUND_REFRESH_MS);

    const refreshOnReturn = () => {
      if (document.visibilityState === 'hidden') return;
      if (Date.now() - lastFetchedAtRef.current < FOCUS_REFRESH_THROTTLE_MS) {
        return;
      }
      void loadWindow();
    };
    window.addEventListener('focus', refreshOnReturn);
    document.addEventListener('visibilitychange', refreshOnReturn);

    return () => {
      alive = false;
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshOnReturn);
      document.removeEventListener('visibilitychange', refreshOnReturn);
    };
  }, [connected, token, serverId, revision]);

  // Avalia a cada 15s (e sempre que os eventos ou preferências mudam) status ativo, reservas e lembretes.
  useEffect(() => {
    if (!connected) return;

    const evaluate = () => {
      const now = Date.now();
      setActiveReservations(listActiveSpaceReservations(events, now));
      const activeKey = findActiveMeetingKey(
        events,
        googleEvents,
        userEmail,
        now,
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

      const due = findDueMeetingReminder({
        events,
        googleEvents,
        userEmail,
        now,
        reminderMinutes,
        dismissedKeys: dismissedRemindersRef.current,
      });
      setActiveReminder(due);

      if (due && !alertedRemindersRef.current.has(due.key)) {
        alertedRemindersRef.current.add(due.key);
        playNotifyChime('mention');
        const whenText =
          due.minutesUntilStart === 0
            ? 'Começando agora'
            : `Começa em ${due.minutesUntilStart} min`;
        const whereText = due.spaceName ? ` · ${due.spaceName}` : '';
        void showPwaNotification({
          title: `Lembrete de reunião: ${due.title}`,
          body: `${whenText}${whereText}`,
          tag: `meeting-reminder-${due.key}`,
        });
      }
    };

    const micro = window.setTimeout(evaluate, 0);
    const timer = window.setInterval(evaluate, STATUS_AND_REMINDER_CHECK_MS);
    return () => {
      window.clearTimeout(micro);
      window.clearInterval(timer);
    };
  }, [
    connected,
    events,
    googleEvents,
    userEmail,
    autoEnabled,
    reminderMinutes,
  ]);

  const notifyManualStatusChange = useCallback((next: Status) => {
    autoManagedRef.current = false;
    if (activeMeetingKeyRef.current && next !== 'meeting') {
      manualOverrideKeyRef.current = activeMeetingKeyRef.current;
    } else if (next === 'meeting') {
      manualOverrideKeyRef.current = null;
    }
  }, []);

  const dismissReminder = useCallback((key: string) => {
    dismissedRemindersRef.current.add(key);
    setActiveReminder((prev) => (prev?.key === key ? null : prev));
  }, []);

  return {
    hasActiveMeeting,
    activeReservations,
    activeReminder,
    dismissReminder,
    notifyManualStatusChange,
  };
}
