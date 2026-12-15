import { z } from 'zod';

import {
  ApiErrorSchema,
  CalendarAvailabilityResponseSchema,
  CalendarEventsResponseSchema,
  CalendarMutationResponseSchema,
  CalendarSpacesResponseSchema,
  GoogleAuthUrlResponseSchema,
  GoogleSyncResponseSchema,
  MeetingChatMessageSchema,
  MeetingChatMessagesResponseSchema,
  type AttendeeRsvpStatus,
  type CalendarAvailabilityResponse,
  type CalendarEventsResponse,
  type CalendarMutationResponse,
  type CalendarSpacesResponse,
  type CreateCalendarEventInput,
  type GoogleAuthUrlResponse,
  type GoogleSyncResponse,
  type MeetingChatMessage,
  type MeetingChatMessagesResponse,
  type SendMeetingChatInput,
  type UpdateCalendarEventInput,
} from '@/shared/domain';

export type CalendarApiResult<T> =
  { ok: true; data: T } | { ok: false; error: string };

async function request<T>(
  baseUrl: string,
  path: string,
  schema: z.ZodType<T>,
  options: { method?: string; token?: string; body?: unknown } = {},
): Promise<CalendarApiResult<T>> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 15_000);
  try {
    const headers: Record<string, string> = {};
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(`${baseUrl}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body:
        options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
    const raw: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const err = ApiErrorSchema.safeParse(raw);
      return {
        ok: false,
        error: err.success ? err.data.error : 'server_error',
      };
    }
    const parsed = schema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: 'server_error' };
    return { ok: true, data: parsed.data };
  } catch {
    return { ok: false, error: 'network' };
  } finally {
    globalThis.clearTimeout(timer);
  }
}

const withQuery = (
  path: string,
  params: Record<string, string | number | undefined>,
): string => {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      qs.set(key, String(value));
    }
  }
  const encoded = qs.toString();
  return encoded ? `${path}?${encoded}` : path;
};

export function createCalendarApi({ baseUrl }: { baseUrl: string }) {
  return {
    listSpaces: (): Promise<CalendarApiResult<CalendarSpacesResponse>> =>
      request(baseUrl, '/api/calendar/spaces', CalendarSpacesResponseSchema),

    getAvailability: (
      token: string,
      serverId: string,
      from: number,
      to: number,
      excludeEventId?: string,
    ): Promise<CalendarApiResult<CalendarAvailabilityResponse>> =>
      request(
        baseUrl,
        withQuery('/api/calendar/availability', {
          serverId,
          from,
          to,
          excludeEventId,
        }),
        CalendarAvailabilityResponseSchema,
        { token },
      ),

    listEvents: (
      token: string,
      serverId: string,
      from: number,
      to: number,
    ): Promise<CalendarApiResult<CalendarEventsResponse>> =>
      request(
        baseUrl,
        withQuery('/api/calendar/events', { serverId, from, to }),
        CalendarEventsResponseSchema,
        { token },
      ),

    createEvent: (
      token: string,
      serverId: string,
      input: Omit<
        CreateCalendarEventInput,
        'meetingMode' | 'inPersonLocation' | 'recurrence'
      > &
        Partial<
          Pick<
            CreateCalendarEventInput,
            'meetingMode' | 'inPersonLocation' | 'recurrence'
          >
        >,
    ): Promise<CalendarApiResult<CalendarMutationResponse>> =>
      request(
        baseUrl,
        withQuery('/api/calendar/events', { serverId }),
        CalendarMutationResponseSchema,
        { method: 'POST', token, body: input },
      ),

    updateEvent: (
      token: string,
      serverId: string,
      eventId: string,
      input: UpdateCalendarEventInput,
    ): Promise<CalendarApiResult<CalendarMutationResponse>> =>
      request(
        baseUrl,
        withQuery(`/api/calendar/events/${encodeURIComponent(eventId)}`, {
          serverId,
        }),
        CalendarMutationResponseSchema,
        { method: 'PATCH', token, body: input },
      ),

    cancelEvent: (
      token: string,
      serverId: string,
      eventId: string,
    ): Promise<CalendarApiResult<CalendarMutationResponse>> =>
      request(
        baseUrl,
        withQuery(`/api/calendar/events/${encodeURIComponent(eventId)}`, {
          serverId,
        }),
        CalendarMutationResponseSchema,
        { method: 'DELETE', token },
      ),

    respondEvent: (
      token: string,
      serverId: string,
      eventId: string,
      status: Exclude<AttendeeRsvpStatus, 'pending'>,
    ): Promise<CalendarApiResult<CalendarMutationResponse>> =>
      request(
        baseUrl,
        withQuery(`/api/calendar/events/${encodeURIComponent(eventId)}/rsvp`, {
          serverId,
        }),
        CalendarMutationResponseSchema,
        { method: 'POST', token, body: { status } },
      ),

    getGoogleAuthUrl: (
      token: string,
      serverId: string,
    ): Promise<CalendarApiResult<GoogleAuthUrlResponse>> =>
      request(
        baseUrl,
        withQuery('/api/calendar/google/auth-url', { serverId }),
        GoogleAuthUrlResponseSchema,
        { token },
      ),

    syncGoogle: (
      token: string,
    ): Promise<CalendarApiResult<GoogleSyncResponse>> =>
      request(baseUrl, '/api/calendar/google/sync', GoogleSyncResponseSchema, {
        method: 'POST',
        token,
      }),

    disconnectGoogle: (
      token: string,
    ): Promise<CalendarApiResult<{ disconnected: true }>> =>
      request(
        baseUrl,
        '/api/calendar/google/connection',
        z.object({ disconnected: z.literal(true) }),
        { method: 'DELETE', token },
      ),

    listMeetingMessages: (
      token: string,
      serverId: string,
      eventId: string,
    ): Promise<CalendarApiResult<MeetingChatMessagesResponse>> =>
      request(
        baseUrl,
        withQuery(
          `/api/calendar/events/${encodeURIComponent(eventId)}/messages`,
          {
            serverId,
          },
        ),
        MeetingChatMessagesResponseSchema,
        { token },
      ),

    sendMeetingMessage: (
      token: string,
      serverId: string,
      eventId: string,
      input: Partial<SendMeetingChatInput>,
    ): Promise<
      CalendarApiResult<{ message: MeetingChatMessage; retentionDays: number }>
    > =>
      request(
        baseUrl,
        withQuery(
          `/api/calendar/events/${encodeURIComponent(eventId)}/messages`,
          {
            serverId,
          },
        ),
        z.object({
          message: MeetingChatMessageSchema,
          retentionDays: z.number().int().positive(),
        }),
        { method: 'POST', token, body: input },
      ),

    reactMeetingMessage: (
      token: string,
      serverId: string,
      eventId: string,
      messageId: string,
      emoji: string,
    ): Promise<CalendarApiResult<{ message: MeetingChatMessage }>> =>
      request(
        baseUrl,
        withQuery(
          `/api/calendar/events/${encodeURIComponent(eventId)}/messages/${encodeURIComponent(messageId)}/react`,
          { serverId },
        ),
        z.object({ message: MeetingChatMessageSchema }),
        { method: 'POST', token, body: { emoji } },
      ),
  };
}

export type CalendarApi = ReturnType<typeof createCalendarApi>;
