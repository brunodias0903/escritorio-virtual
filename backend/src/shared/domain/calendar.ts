import { z } from 'zod';
import { MapIdSchema, type MapId } from './maps.js';

/** Janela máxima permitida por consulta de eventos (62 dias). */
export const CALENDAR_MAX_RANGE_MS = 62 * 24 * 60 * 60 * 1000;
/** Duração máxima permitida para um evento nativo (12 horas). */
export const CALENDAR_MAX_EVENT_DURATION_MS = 12 * 60 * 60 * 1000;
export const CALENDAR_MAX_ATTENDEES = 50;
export const CALENDAR_TITLE_MAX_LENGTH = 120;
export const CALENDAR_DESCRIPTION_MAX_LENGTH = 2000;
export const CALENDAR_IN_PERSON_LOCATION_MAX_LENGTH = 140;
/** Retenção padrão (em dias) do histórico de chat salvo nas reuniões da agenda. */
export const MEETING_CHAT_RETENTION_DAYS = 30;
export const MEETING_CHAT_TEXT_MAX_LENGTH = 2000;
export const MEETING_CHAT_GIF_URL_MAX_LENGTH = 4096;

/** Verifica se dois intervalos [startA, endA) e [startB, endB) se sobrepõem. */
export const intervalsOverlap = (
  startA: number,
  endA: number,
  startB: number,
  endB: number,
): boolean => startA < endB && endA > startB;

export const CalendarEventStatusSchema = z.enum(['active', 'cancelled']);
export type CalendarEventStatus = z.infer<typeof CalendarEventStatusSchema>;

export const MeetingModeSchema = z.enum(['remote', 'in_person']);
export type MeetingMode = z.infer<typeof MeetingModeSchema>;

/** Regra de recorrência semanal (0=Dom .. 6=Sáb) com data limite opcional. */
export const CalendarRecurrenceSchema = z.object({
  freq: z.literal('weekly'),
  byDay: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  until: z.number().int().positive().nullable().optional(),
  /** Offset do fuso do criador em minutos relativo a UTC (ex.: -180 para Brasília). */
  tzOffsetMin: z.number().int().min(-720).max(840).optional(),
});
export type CalendarRecurrence = z.infer<typeof CalendarRecurrenceSchema>;

export const MeetingChatReactionSchema = z.object({
  emoji: z.string().min(1).max(16),
  users: z.array(z.string()),
});
export type MeetingChatReaction = z.infer<typeof MeetingChatReactionSchema>;

export const MeetingChatMessageSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  serverId: z.string(),
  authorEmail: z.string(),
  authorName: z.string(),
  text: z.string(),
  gifUrl: z.string().nullable().optional(),
  gifTitle: z.string().nullable().optional(),
  reactions: z.array(MeetingChatReactionSchema).optional(),
  createdAt: z.number().int(),
  expiresAt: z.number().int(),
});
export type MeetingChatMessage = z.infer<typeof MeetingChatMessageSchema>;

export const SendMeetingChatInputSchema = z
  .object({
    text: z
      .string()
      .trim()
      .max(MEETING_CHAT_TEXT_MAX_LENGTH)
      .optional()
      .default(''),
    gifUrl: z
      .string()
      .trim()
      .max(MEETING_CHAT_GIF_URL_MAX_LENGTH)
      .nullable()
      .optional(),
    gifTitle: z.string().trim().max(100).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.text && !data.gifUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'invalid_request',
        path: ['text'],
      });
    }
    if (
      data.gifUrl &&
      !/^(https:\/\/|data:image\/svg\+xml;charset=utf-8,)/i.test(data.gifUrl)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'invalid_request',
        path: ['gifUrl'],
      });
    }
  });
export type SendMeetingChatInput = z.infer<typeof SendMeetingChatInputSchema>;

export const ReactMeetingChatInputSchema = z.object({
  emoji: z.string().trim().min(1).max(16),
});
export type ReactMeetingChatInput = z.infer<typeof ReactMeetingChatInputSchema>;

export const MeetingChatMessagesResponseSchema = z.object({
  eventId: z.string(),
  retentionDays: z.number().int().positive(),
  expiresAt: z.number().int().nullable(),
  messages: z.array(MeetingChatMessageSchema),
});
export type MeetingChatMessagesResponse = z.infer<
  typeof MeetingChatMessagesResponseSchema
>;

export const AttendeeRsvpStatusSchema = z.enum([
  'pending',
  'accepted',
  'maybe',
  'declined',
]);
export type AttendeeRsvpStatus = z.infer<typeof AttendeeRsvpStatusSchema>;

export const RsvpCalendarEventInputSchema = z.object({
  status: z.enum(['accepted', 'maybe', 'declined']),
});
export type RsvpCalendarEventInput = z.infer<
  typeof RsvpCalendarEventInputSchema
>;

export const CalendarEventSchema = z.object({
  id: z.string(),
  serverId: z.string(),
  title: z.string(),
  description: z.string(),
  startsAt: z.number().int(),
  endsAt: z.number().int(),
  meetingMode: MeetingModeSchema.optional(),
  inPersonLocation: z.string().nullable().optional(),
  recurrence: CalendarRecurrenceSchema.nullable().optional(),
  /** Identificador único da ocorrência expandida (ex.: `<id>:<startsAt>`). */
  occurrenceKey: z.string().optional(),
  map: MapIdSchema.nullable(),
  areaId: z.string().nullable(),
  spaceName: z.string().nullable(),
  organizerEmail: z.string(),
  attendees: z.array(z.string()),
  attendeeStatuses: z.record(z.string(), AttendeeRsvpStatusSchema).optional(),
  googleEventId: z.string().nullable(),
  googleHtmlLink: z.string().nullable(),
  status: CalendarEventStatusSchema,
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
});
export type CalendarEvent = z.infer<typeof CalendarEventSchema>;

export const GoogleCalendarEventSchema = z.object({
  googleEventId: z.string(),
  title: z.string(),
  description: z.string(),
  location: z.string().optional(),
  startsAt: z.number().int(),
  endsAt: z.number().int(),
  allDay: z.boolean(),
  meetLink: z.string().nullable(),
  htmlLink: z.string().nullable(),
  responseStatus: z.string(),
});
export type GoogleCalendarEvent = z.infer<typeof GoogleCalendarEventSchema>;

export const GoogleCalendarConnectionStatusSchema = z.object({
  configured: z.boolean(),
  connected: z.boolean(),
  googleEmail: z.string().nullable(),
  lastSyncedAt: z.number().int().nullable(),
  lastError: z.string().nullable(),
});
export type GoogleCalendarConnectionStatus = z.infer<
  typeof GoogleCalendarConnectionStatusSchema
>;

export const BookableSpaceSchema = z.object({
  map: MapIdSchema,
  mapName: z.string(),
  areaId: z.string(),
  name: z.string(),
  capacity: z.number().int().positive().nullable(),
  private: z.boolean(),
});

export const BookableSpaceConflictSchema = z.object({
  eventId: z.string(),
  title: z.string(),
  startsAt: z.number().int(),
  endsAt: z.number().int(),
  organizerEmail: z.string(),
});
export type BookableSpaceConflict = z.infer<typeof BookableSpaceConflictSchema>;

export const BookableSpaceAvailabilitySchema = BookableSpaceSchema.extend({
  available: z.boolean(),
  conflicts: z.array(BookableSpaceConflictSchema),
});
export type BookableSpaceAvailability = z.infer<
  typeof BookableSpaceAvailabilitySchema
>;

const attendeeEmailSchema = z.string().trim().email().max(254);

const validateEventFields = (
  data: {
    startsAt?: number;
    endsAt?: number;
    map?: string | null;
    areaId?: string | null;
  },
  ctx: z.RefinementCtx,
) => {
  if (data.startsAt !== undefined && data.endsAt !== undefined) {
    if (
      data.endsAt <= data.startsAt ||
      data.endsAt - data.startsAt > CALENDAR_MAX_EVENT_DURATION_MS
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'invalid_time_range',
        path: ['endsAt'],
      });
    }
  }
  const hasMap = data.map !== undefined && data.map !== null;
  const hasArea = data.areaId !== undefined && data.areaId !== null;
  if (hasMap !== hasArea) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'invalid_space',
      path: ['areaId'],
    });
  }
};

export const CreateCalendarEventInputSchema = z
  .object({
    title: z.string().trim().min(1).max(CALENDAR_TITLE_MAX_LENGTH),
    description: z
      .string()
      .trim()
      .max(CALENDAR_DESCRIPTION_MAX_LENGTH)
      .optional()
      .default(''),
    startsAt: z.number().int().positive(),
    endsAt: z.number().int().positive(),
    meetingMode: MeetingModeSchema.optional().default('remote'),
    inPersonLocation: z
      .string()
      .trim()
      .max(CALENDAR_IN_PERSON_LOCATION_MAX_LENGTH)
      .nullable()
      .optional()
      .default(null),
    recurrence: CalendarRecurrenceSchema.nullable().optional().default(null),
    map: MapIdSchema.nullable().optional().default(null),
    areaId: z
      .string()
      .trim()
      .min(1)
      .max(60)
      .nullable()
      .optional()
      .default(null),
    attendees: z
      .array(attendeeEmailSchema)
      .max(CALENDAR_MAX_ATTENDEES)
      .optional()
      .default([]),
    syncToGoogle: z.boolean().optional().default(false),
  })
  .superRefine(validateEventFields);
export type CreateCalendarEventInput = z.infer<
  typeof CreateCalendarEventInputSchema
>;

export const UpdateCalendarEventInputSchema = z
  .object({
    title: z.string().trim().min(1).max(CALENDAR_TITLE_MAX_LENGTH).optional(),
    description: z
      .string()
      .trim()
      .max(CALENDAR_DESCRIPTION_MAX_LENGTH)
      .optional(),
    startsAt: z.number().int().positive().optional(),
    endsAt: z.number().int().positive().optional(),
    meetingMode: MeetingModeSchema.optional(),
    inPersonLocation: z
      .string()
      .trim()
      .max(CALENDAR_IN_PERSON_LOCATION_MAX_LENGTH)
      .nullable()
      .optional(),
    recurrence: CalendarRecurrenceSchema.nullable().optional(),
    map: MapIdSchema.nullable().optional(),
    areaId: z.string().trim().min(1).max(60).nullable().optional(),
    attendees: z
      .array(attendeeEmailSchema)
      .max(CALENDAR_MAX_ATTENDEES)
      .optional(),
    syncToGoogle: z.boolean().optional(),
  })
  .superRefine(validateEventFields);
export type UpdateCalendarEventInput = z.infer<
  typeof UpdateCalendarEventInputSchema
>;

export const CalendarEventsResponseSchema = z.object({
  events: z.array(CalendarEventSchema),
  googleEvents: z.array(GoogleCalendarEventSchema),
  googleConnection: GoogleCalendarConnectionStatusSchema,
});
export type CalendarEventsResponse = z.infer<
  typeof CalendarEventsResponseSchema
>;

export const CalendarAvailabilityResponseSchema = z.object({
  from: z.number().int(),
  to: z.number().int(),
  spaces: z.array(BookableSpaceAvailabilitySchema),
});
export type CalendarAvailabilityResponse = z.infer<
  typeof CalendarAvailabilityResponseSchema
>;

export const CalendarSpacesResponseSchema = z.object({
  spaces: z.array(BookableSpaceSchema),
});
export type CalendarSpacesResponse = z.infer<
  typeof CalendarSpacesResponseSchema
>;

export const CalendarMutationResponseSchema = z.object({
  event: CalendarEventSchema,
  googleSyncWarning: z.string().optional(),
});
export type CalendarMutationResponse = z.infer<
  typeof CalendarMutationResponseSchema
>;

export const GoogleAuthUrlResponseSchema = z.object({
  url: z.string().url(),
});
export type GoogleAuthUrlResponse = z.infer<typeof GoogleAuthUrlResponseSchema>;

export const GoogleSyncResponseSchema = z.object({
  synced: z.boolean(),
  count: z.number().int().min(0),
  googleConnection: GoogleCalendarConnectionStatusSchema,
  warning: z.string().optional(),
});
export type GoogleSyncResponse = z.infer<typeof GoogleSyncResponseSchema>;

export type ActiveSpaceReservation = {
  eventId: string;
  title: string;
  map: MapId;
  areaId: string;
  spaceName: string | null;
  organizerEmail: string;
  attendees: string[];
  startsAt: number;
  endsAt: number;
};

type ReservableEventLike = Pick<
  CalendarEvent,
  | 'id'
  | 'title'
  | 'map'
  | 'areaId'
  | 'organizerEmail'
  | 'attendees'
  | 'startsAt'
  | 'endsAt'
  | 'status'
> & {
  spaceName?: string | null;
};

/** Verifica se o e-mail é organizador ou convidado de uma reunião/reserva. */
export const isCalendarParticipant = (
  event: Pick<ActiveSpaceReservation, 'organizerEmail' | 'attendees'>,
  email: string | undefined,
): boolean => {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  if (event.organizerEmail.trim().toLowerCase() === normalized) return true;
  return event.attendees.some((a) => a.trim().toLowerCase() === normalized);
};

/** Lista todas as reservas de espaço (salas/mesas) ativas exatamente em `nowMs`. */
export const listActiveSpaceReservations = (
  events: readonly ReservableEventLike[],
  nowMs: number,
): ActiveSpaceReservation[] => {
  const active: ActiveSpaceReservation[] = [];
  for (const event of events) {
    if (
      event.status !== 'active' ||
      !event.map ||
      !event.areaId ||
      event.startsAt > nowMs ||
      event.endsAt <= nowMs
    ) {
      continue;
    }
    active.push({
      eventId: event.id,
      title: event.title,
      map: event.map,
      areaId: event.areaId,
      spaceName: event.spaceName ?? null,
      organizerEmail: event.organizerEmail,
      attendees: event.attendees,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
    });
  }
  return active;
};

/** Devolve a reserva ativa de um espaço específico (map + areaId) em `nowMs`, se houver. */
export const findActiveSpaceReservation = (
  events: readonly ReservableEventLike[],
  map: MapId,
  areaId: string,
  nowMs: number,
): ActiveSpaceReservation | null => {
  for (const event of events) {
    if (
      event.status === 'active' &&
      event.map === map &&
      event.areaId === areaId &&
      event.startsAt <= nowMs &&
      event.endsAt > nowMs
    ) {
      return {
        eventId: event.id,
        title: event.title,
        map: event.map,
        areaId: event.areaId,
        spaceName: event.spaceName ?? null,
        organizerEmail: event.organizerEmail,
        attendees: event.attendees,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
      };
    }
  }
  return null;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const ICS_BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;
const PT_WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;

/** Normaliza dias da semana (únicos, ordenados 0..6). */
export const normalizeRecurrence = (
  rec: CalendarRecurrence | null | undefined,
): CalendarRecurrence | null => {
  if (!rec) return null;
  const days = [...new Set(rec.byDay)]
    .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    .sort((a, b) => a - b);
  if (days.length === 0) return null;
  return {
    freq: 'weekly',
    byDay: days,
    ...(rec.until ? { until: rec.until } : {}),
    ...(rec.tzOffsetMin !== undefined ? { tzOffsetMin: rec.tzOffsetMin } : {}),
  };
};

/** Gera regra RFC 5545 `RRULE:...` para convites `.ics` e Google Agenda. */
export const toIcsRrule = (
  rec: CalendarRecurrence | null | undefined,
): string | null => {
  const norm = normalizeRecurrence(rec);
  if (!norm) return null;
  const byDay = norm.byDay.map((d) => ICS_BYDAY[d]).join(',');
  if (norm.until) {
    const untilUtc = new Date(norm.until)
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}Z$/, 'Z');
    return `RRULE:FREQ=WEEKLY;BYDAY=${byDay};UNTIL=${untilUtc}`;
  }
  return `RRULE:FREQ=WEEKLY;BYDAY=${byDay}`;
};

/** Rótulo amigável em PT-BR para a recorrência de uma reunião. */
export const formatRecurrenceSummary = (
  rec: CalendarRecurrence | null | undefined,
): string | null => {
  const norm = normalizeRecurrence(rec);
  if (!norm) return null;
  const key = norm.byDay.join(',');
  if (key === '0,1,2,3,4,5,6') return 'Todos os dias';
  if (key === '1,2,3,4,5') return 'Seg–Sex (dias úteis)';
  return `Toda semana (${norm.byDay.map((d) => PT_WEEKDAYS[d]).join(', ')})`;
};

/**
 * Expande um evento (recorrente ou único) em todas as suas ocorrências dentro de `[from, to)`.
 * Mantém 1 única linha no banco de dados e gera ocorrências sob demanda com custo O(dias).
 */
export const expandEventOccurrences = <
  T extends {
    id: string;
    startsAt: number;
    endsAt: number;
    recurrence?: CalendarRecurrence | null;
  },
>(
  event: T,
  from: number,
  to: number,
): Array<T & { occurrenceKey: string }> => {
  const rec = normalizeRecurrence(event.recurrence);
  if (!rec) {
    return intervalsOverlap(event.startsAt, event.endsAt, from, to)
      ? [{ ...event, occurrenceKey: `${event.id}:${event.startsAt}` }]
      : [];
  }
  const duration = event.endsAt - event.startsAt;
  if (duration <= 0) return [];
  const tzOffsetMs = (rec.tzOffsetMin ?? -180) * 60_000;
  const untilLimit = rec.until ?? Number.POSITIVE_INFINITY;
  const effectiveTo = Math.min(to, untilLimit + DAY_MS);
  if (event.startsAt >= effectiveTo) return [];

  // Salta diretamente para o dia mais próximo de `from - duration` sem iterar meses passados
  const minOffsetDays = Math.max(
    0,
    Math.floor((from - duration - event.startsAt) / DAY_MS),
  );
  const maxOffsetDays = Math.ceil((effectiveTo - event.startsAt) / DAY_MS);
  const allowed = new Set(rec.byDay);
  const out: Array<T & { occurrenceKey: string }> = [];

  for (let day = minOffsetDays; day <= maxOffsetDays; day++) {
    const occStart = event.startsAt + day * DAY_MS;
    if (occStart > untilLimit) break;
    const occEnd = occStart + duration;
    if (!intervalsOverlap(occStart, occEnd, from, to)) continue;
    const localWeekday = new Date(occStart + tzOffsetMs).getUTCDay();
    if (!allowed.has(localWeekday)) continue;
    out.push({
      ...event,
      startsAt: occStart,
      endsAt: occEnd,
      occurrenceKey: `${event.id}:${occStart}`,
    });
  }
  return out;
};

/** Expande uma lista de eventos no intervalo `[from, to)` ordenada por `startsAt`. */
export const expandRecurringEvents = <
  T extends {
    id: string;
    startsAt: number;
    endsAt: number;
    recurrence?: CalendarRecurrence | null;
  },
>(
  events: readonly T[],
  from: number,
  to: number,
): Array<T & { occurrenceKey: string }> => {
  const expanded: Array<T & { occurrenceKey: string }> = [];
  for (const event of events) {
    expanded.push(...expandEventOccurrences(event, from, to));
  }
  return expanded.sort((a, b) => a.startsAt - b.startsAt);
};
