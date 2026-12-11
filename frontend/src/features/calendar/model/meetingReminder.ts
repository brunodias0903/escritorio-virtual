import {
  normalizeEmail,
  type CalendarEvent,
  type GoogleCalendarEvent,
  type MapId,
} from '@/shared/domain';

export const MEETING_REMINDER_OPTIONS = [10, 5, 3, 1, 0] as const;
export type MeetingReminderMinutes = (typeof MEETING_REMINDER_OPTIONS)[number];

export const DEFAULT_REMINDER_MINUTES: MeetingReminderMinutes = 10;
export const MEETING_REMINDER_PREF_KEY = 'ev.calendar.reminderMinutes';
/** Ainda exibe lembrete se o usuário entrou até 2 min após o início da reunião. */
const GRACE_AFTER_START_MS = 2 * 60 * 1000;

export type UpcomingMeetingReminder = {
  key: string;
  source: 'system' | 'google';
  title: string;
  startsAt: number;
  endsAt: number;
  minutesUntilStart: number;
  map: MapId | null;
  areaId: string | null;
  spaceName: string | null;
  meetLink: string | null;
};

export const isReminderOption = (
  value: number,
): value is MeetingReminderMinutes =>
  (MEETING_REMINDER_OPTIONS as readonly number[]).includes(value);

export const readReminderMinutesPref = (): MeetingReminderMinutes => {
  try {
    const raw = window.localStorage.getItem(MEETING_REMINDER_PREF_KEY);
    if (raw !== null) {
      const parsed = Number(raw);
      if (isReminderOption(parsed)) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_REMINDER_MINUTES;
};

export const saveReminderMinutesPref = (
  minutes: MeetingReminderMinutes,
): void => {
  try {
    window.localStorage.setItem(MEETING_REMINDER_PREF_KEY, String(minutes));
  } catch {
    // ignore storage errors
  }
};

export const formatReminderLabel = (minutes: MeetingReminderMinutes): string =>
  minutes === 0
    ? 'Desativado'
    : `${minutes} ${minutes === 1 ? 'minuto' : 'minutos'} antes`;

export type FindDueReminderInput = {
  events: readonly CalendarEvent[];
  googleEvents: readonly GoogleCalendarEvent[];
  userEmail: string;
  now: number;
  reminderMinutes: MeetingReminderMinutes;
  dismissedKeys: ReadonlySet<string>;
};

/**
 * Encontra a próxima reunião que está dentro da janela de lembrete escolhida pelo
 * usuário (ex.: 10, 5, 3 ou 1 min antes) e que ainda não foi ignorada/aceita.
 */
export const findDueMeetingReminder = ({
  events,
  googleEvents,
  userEmail,
  now,
  reminderMinutes,
  dismissedKeys,
}: FindDueReminderInput): UpcomingMeetingReminder | null => {
  if (reminderMinutes <= 0) return null;

  const me = normalizeEmail(userEmail);
  const windowMs = reminderMinutes * 60 * 1000;
  const mirroredGoogleIds = new Set(
    events
      .map((e) => e.googleEventId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0),
  );

  const candidates: UpcomingMeetingReminder[] = [];

  for (const event of events) {
    if (event.status !== 'active') continue;
    const isOrganizer = normalizeEmail(event.organizerEmail) === me;
    const isAttendee = event.attendees.some(
      (email) => normalizeEmail(email) === me,
    );
    if (!isOrganizer && !isAttendee) continue;
    if (!isOrganizer && event.attendeeStatuses?.[me] === 'declined') continue;

    const key = `sys:${event.id}`;
    if (dismissedKeys.has(key)) continue;

    const msUntilStart = event.startsAt - now;
    if (
      msUntilStart <= windowMs &&
      msUntilStart >= -GRACE_AFTER_START_MS &&
      event.endsAt > now
    ) {
      candidates.push({
        key,
        source: 'system',
        title: event.title,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        minutesUntilStart: Math.max(0, Math.ceil(msUntilStart / 60_000)),
        map: event.map,
        areaId: event.areaId,
        spaceName: event.spaceName,
        meetLink: null,
      });
    }
  }

  for (const gEvent of googleEvents) {
    if (gEvent.allDay || gEvent.responseStatus === 'declined') continue;
    if (mirroredGoogleIds.has(gEvent.googleEventId)) continue;

    const key = `gcal:${gEvent.googleEventId}`;
    if (dismissedKeys.has(key)) continue;

    const msUntilStart = gEvent.startsAt - now;
    if (
      msUntilStart <= windowMs &&
      msUntilStart >= -GRACE_AFTER_START_MS &&
      gEvent.endsAt > now
    ) {
      candidates.push({
        key,
        source: 'google',
        title: gEvent.title,
        startsAt: gEvent.startsAt,
        endsAt: gEvent.endsAt,
        minutesUntilStart: Math.max(0, Math.ceil(msUntilStart / 60_000)),
        map: null,
        areaId: null,
        spaceName: null,
        meetLink: gEvent.meetLink,
      });
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort(
    (a, b) => a.startsAt - b.startsAt || a.key.localeCompare(b.key),
  );
  return candidates[0] ?? null;
};
