import { z } from 'zod';
import { MapIdSchema, type MapId } from './maps.js';

/** Janela máxima permitida por consulta de eventos (62 dias). */
export const CALENDAR_MAX_RANGE_MS = 62 * 24 * 60 * 60 * 1000;
/** Duração máxima permitida para um evento nativo (12 horas). */
export const CALENDAR_MAX_EVENT_DURATION_MS = 12 * 60 * 60 * 1000;
export const CALENDAR_MAX_ATTENDEES = 50;
export const CALENDAR_TITLE_MAX_LENGTH = 120;
export const CALENDAR_DESCRIPTION_MAX_LENGTH = 2000;

/** Verifica se dois intervalos [startA, endA) e [startB, endB) se sobrepõem. */
export const intervalsOverlap = (
  startA: number,
  endA: number,
  startB: number,
  endB: number,
): boolean => startA < endB && endA > startB;

export const CalendarEventStatusSchema = z.enum(['active', 'cancelled']);
export type CalendarEventStatus = z.infer<typeof CalendarEventStatusSchema>;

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
