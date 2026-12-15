import {
  normalizeEmail,
  type CalendarEvent,
  type GoogleCalendarEvent,
  type Status,
} from '@/shared/domain';

export const AUTO_MEETING_STATUS_KEY = 'ev.calendar.autoMeetingStatus';

export const readAutoMeetingStatusPref = (): boolean => {
  try {
    const raw = window.localStorage.getItem(AUTO_MEETING_STATUS_KEY);
    if (raw === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return true;
};

export const saveAutoMeetingStatusPref = (enabled: boolean): void => {
  try {
    window.localStorage.setItem(AUTO_MEETING_STATUS_KEY, String(enabled));
  } catch {
    // ignore storage errors
  }
};

/**
 * Devolve uma chave determinística das reuniões em andamento agora nas quais o usuário participa,
 * ou `null` se não houver nenhuma reunião ativa para ele neste instante.
 */
export const findActiveMeetingKey = (
  events: readonly CalendarEvent[],
  googleEvents: readonly GoogleCalendarEvent[],
  userEmail: string,
  now: number,
): string | null => {
  const me = normalizeEmail(userEmail);
  const activeIds: string[] = [];

  for (const event of events) {
    if (event.status !== 'active') continue;
    if (event.startsAt > now || event.endsAt <= now) continue;
    const isOrganizer = normalizeEmail(event.organizerEmail) === me;
    const isAttendee = event.attendees.some(
      (email) => normalizeEmail(email) === me,
    );
    if (!isOrganizer && !isAttendee) continue;
    if (!isOrganizer && event.attendeeStatuses?.[me] === 'declined') continue;
    activeIds.push(`sys:${event.id}`);
  }

  for (const gEvent of googleEvents) {
    if (gEvent.allDay) continue;
    if (gEvent.responseStatus === 'declined') continue;
    if (gEvent.startsAt > now || gEvent.endsAt <= now) continue;
    activeIds.push(`gcal:${gEvent.googleEventId}`);
  }

  if (activeIds.length === 0) return null;
  activeIds.sort();
  return activeIds.join('|');
};

export type AutoMeetingDecisionInput = {
  enabled: boolean;
  currentStatus: Status | undefined;
  activeMeetingKey: string | null;
  autoManaged: boolean;
  manuallyOverriddenKey: string | null;
};

export type AutoMeetingDecision = {
  nextStatus: Status | null;
  autoManaged: boolean;
  manuallyOverriddenKey: string | null;
};

/**
 * Decide a próxima transição automática de status `"Em reunião"` respeitando:
 * - Preferência do usuário (`enabled`);
 * - Estados de indisponibilidade/ausência (`busy`, `coffee`, `lunch`, `away`) nunca são sobrescritos;
 * - Alteração manual durante a reunião atual é respeitada até a reunião acabar.
 */
export const decideAutoMeetingStatus = ({
  enabled,
  currentStatus,
  activeMeetingKey,
  autoManaged,
  manuallyOverriddenKey,
}: AutoMeetingDecisionInput): AutoMeetingDecision => {
  if (!enabled || !currentStatus) {
    return {
      nextStatus: null,
      autoManaged: false,
      manuallyOverriddenKey: null,
    };
  }

  if (activeMeetingKey !== null) {
    if (manuallyOverriddenKey === activeMeetingKey) {
      return {
        nextStatus: null,
        autoManaged: false,
        manuallyOverriddenKey,
      };
    }
    if (currentStatus === 'available') {
      return {
        nextStatus: 'meeting',
        autoManaged: true,
        manuallyOverriddenKey: null,
      };
    }
    return {
      nextStatus: null,
      autoManaged: autoManaged && currentStatus === 'meeting',
      manuallyOverriddenKey: null,
    };
  }

  // Sem reunião ativa agora: devolve para 'available' somente se o status 'meeting' foi ativado automaticamente.
  if (autoManaged && currentStatus === 'meeting') {
    return {
      nextStatus: 'available',
      autoManaged: false,
      manuallyOverriddenKey: null,
    };
  }

  return {
    nextStatus: null,
    autoManaged: false,
    manuallyOverriddenKey: null,
  };
};
