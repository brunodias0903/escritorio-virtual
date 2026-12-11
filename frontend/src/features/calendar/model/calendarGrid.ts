import {
  intervalsOverlap,
  type CalendarEvent,
  type GoogleCalendarEvent,
  type MapId,
} from '@/shared/domain';

export type CalendarViewMode = 'day' | 'week' | 'month' | 'upcoming';

export type UnifiedCalendarItem =
  | {
      key: string;
      source: 'system';
      title: string;
      description: string;
      startsAt: number;
      endsAt: number;
      allDay: false;
      map: MapId | null;
      areaId: string | null;
      spaceName: string | null;
      event: CalendarEvent;
    }
  | {
      key: string;
      source: 'google';
      title: string;
      description: string;
      startsAt: number;
      endsAt: number;
      allDay: boolean;
      map: null;
      areaId: null;
      spaceName: null;
      meetLink: string | null;
      htmlLink: string | null;
      googleEvent: GoogleCalendarEvent;
    };

export const DAY_MS = 24 * 60 * 60 * 1000;

export const startOfLocalDay = (ts: number): number => {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

export const startOfLocalWeek = (ts: number): number => {
  const d = new Date(startOfLocalDay(ts));
  d.setDate(d.getDate() - d.getDay()); // Domingo
  return d.getTime();
};

export const startOfLocalMonth = (ts: number): number => {
  const d = new Date(ts);
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

export const addDays = (ts: number, days: number): number => {
  const d = new Date(ts);
  d.setDate(d.getDate() + days);
  return d.getTime();
};

export const computeRangeForView = (
  anchorMs: number,
  view: CalendarViewMode,
): { from: number; to: number } => {
  if (view === 'day') {
    const from = startOfLocalDay(anchorMs);
    return { from, to: addDays(from, 1) };
  }
  if (view === 'week') {
    const from = startOfLocalWeek(anchorMs);
    return { from, to: addDays(from, 7) };
  }
  if (view === 'upcoming') {
    const from = startOfLocalDay(anchorMs);
    return { from, to: addDays(from, 30) };
  }
  // Mês: grade completa (do domingo da primeira semana até o sábado da última)
  const firstOfMonth = startOfLocalMonth(anchorMs);
  const gridStart = startOfLocalWeek(firstOfMonth);
  const nextMonth = new Date(firstOfMonth);
  nextMonth.setMonth(nextMonth.getMonth() + 1);
  const lastDayOfMonth = addDays(nextMonth.getTime(), -1);
  const lastWeekStart = startOfLocalWeek(lastDayOfMonth);
  return { from: gridStart, to: addDays(lastWeekStart, 7) };
};

export const shiftAnchor = (
  anchorMs: number,
  view: CalendarViewMode,
  delta: -1 | 1,
): number => {
  if (view === 'day') return addDays(anchorMs, delta);
  if (view === 'week') return addDays(anchorMs, delta * 7);
  if (view === 'upcoming') return addDays(anchorMs, delta * 14);
  const d = new Date(startOfLocalMonth(anchorMs));
  d.setMonth(d.getMonth() + delta);
  return d.getTime();
};

export const buildWeekDays = (anchorMs: number): number[] => {
  const start = startOfLocalWeek(anchorMs);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
};

export const buildMonthDays = (anchorMs: number): number[] => {
  const { from, to } = computeRangeForView(anchorMs, 'month');
  const days: number[] = [];
  let cursor = from;
  while (cursor < to && days.length < 42) {
    days.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return days;
};

/** Mescla eventos do servidor e do Google Agenda em ordem cronológica (deduplicando espelhados). */
export const mergeCalendarItems = (
  events: readonly CalendarEvent[],
  googleEvents: readonly GoogleCalendarEvent[],
): UnifiedCalendarItem[] => {
  const mirroredGoogleIds = new Set(
    events
      .map((e) => e.googleEventId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0),
  );

  const items: UnifiedCalendarItem[] = [];
  for (const event of events) {
    items.push({
      key: `sys:${event.occurrenceKey ?? event.id}`,
      source: 'system',
      title: event.title,
      description: event.description,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      allDay: false,
      map: event.map,
      areaId: event.areaId,
      spaceName: event.spaceName,
      event,
    });
  }
  for (const googleEvent of googleEvents) {
    if (mirroredGoogleIds.has(googleEvent.googleEventId)) continue;
    items.push({
      key: `gcal:${googleEvent.googleEventId}`,
      source: 'google',
      title: googleEvent.title,
      description: googleEvent.description,
      startsAt: googleEvent.startsAt,
      endsAt: googleEvent.endsAt,
      allDay: googleEvent.allDay,
      map: null,
      areaId: null,
      spaceName: null,
      meetLink: googleEvent.meetLink,
      htmlLink: googleEvent.htmlLink,
      googleEvent,
    });
  }
  return items.sort(
    (a, b) => a.startsAt - b.startsAt || a.key.localeCompare(b.key),
  );
};

export const itemsForDay = (
  items: readonly UnifiedCalendarItem[],
  dayStartMs: number,
): UnifiedCalendarItem[] => {
  const dayEndMs = addDays(dayStartMs, 1);
  return items.filter((item) =>
    intervalsOverlap(item.startsAt, item.endsAt, dayStartMs, dayEndMs),
  );
};

const pad2 = (n: number): string => String(n).padStart(2, '0');

export const toLocalDateInput = (ts: number): string => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};

export const toLocalTimeInput = (ts: number): string => {
  const d = new Date(ts);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};

export const parseLocalDateTime = (
  dateStr: string,
  timeStr: string,
): number => {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  if (
    !Number.isFinite(y) ||
    !Number.isFinite(m) ||
    !Number.isFinite(d) ||
    !Number.isFinite(hh) ||
    !Number.isFinite(mm)
  ) {
    return Number.NaN;
  }
  return new Date(y!, m! - 1, d!, hh!, mm!, 0, 0).getTime();
};

export const formatTimeLabel = (ts: number): string => {
  const d = new Date(ts);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};

export const formatTimeRange = (
  startsAt: number,
  endsAt: number,
  allDay = false,
): string => {
  if (allDay) return 'Dia inteiro';
  return `${formatTimeLabel(startsAt)} – ${formatTimeLabel(endsAt)}`;
};
