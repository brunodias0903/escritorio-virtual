import { useCallback, useEffect, useRef, useState } from 'react';

import { calendarApi } from '@/app/api';
import type { Status } from '@/shared/domain';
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

const POLL_WINDOW_PAST_MS = 2 * 60 * 60 * 1000;
const POLL_WINDOW_FUTURE_MS = 12 * 60 * 60 * 1000;
const BACKGROUND_REFRESH_MS = 2 * 60 * 1000;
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
  const [activeReminder, setActiveReminder] =
    useState<UpcomingMeetingReminder | null>(null);

  const autoManagedRef = useRef(false);
  const manualOverrideKeyRef = useRef<string | null>(null);
  const activeMeetingKeyRef = useRef<string | null>(null);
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

  // Avalia a cada 15s (e sempre que os eventos ou preferências mudam) status ativo e lembretes.
  useEffect(() => {
    if (!connected) return;

    const evaluate = () => {
      const now = Date.now();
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
    activeReminder,
    dismissReminder,
    notifyManualStatusChange,
  };
}
