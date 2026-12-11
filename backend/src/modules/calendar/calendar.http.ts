import {
  CreateCalendarEventInputSchema,
  ReactMeetingChatInputSchema,
  RsvpCalendarEventInputSchema,
  SendMeetingChatInputSchema,
  UpdateCalendarEventInputSchema,
} from '../../shared/domain/index.js';
import type { HttpResult } from '../../shared/result.js';
import type { ApiRequest, ApiResponse } from '../auth/auth.http.js';
import type { AuthService } from '../auth/auth.service.js';
import type { CalendarService } from './calendar.service.js';

export type CalendarHttpResponse = ApiResponse & {
  redirectTo?: string;
};

const json = (status: number, body: unknown): CalendarHttpResponse => ({
  status,
  body,
});
const error = (status: number, code: string): CalendarHttpResponse =>
  json(status, { error: code });

const respond = <T>(
  result: HttpResult<T>,
  success: (value: T) => CalendarHttpResponse,
): CalendarHttpResponse =>
  result.ok ? success(result.value) : error(result.status, result.error);

const bearer = (authorization: string | undefined): string | null => {
  const match = /^Bearer (\S+)$/.exec(authorization ?? '');
  return match?.[1] ?? null;
};

const parseIntQuery = (
  query: URLSearchParams | undefined,
  key: string,
): number => {
  const raw = query?.get(key);
  if (!raw) return Number.NaN;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : Number.NaN;
};

/**
 * Rotas HTTP do Calendário e integração com Google Agenda (`/api/calendar/*`).
 * Devolve `null` quando o caminho não pertence a este módulo.
 */
export const handleCalendarRoutes = async (
  auth: AuthService,
  calendar: CalendarService,
  req: ApiRequest,
): Promise<CalendarHttpResponse | null> => {
  const { method, path, body } = req;
  if (!path.startsWith('/api/calendar')) return null;

  const serverId = req.query?.get('serverId')?.trim() || 'default';

  // Callback público do OAuth 2.0 do Google (validado pelo `state` assinado).
  if (path === '/api/calendar/google/callback') {
    if (method !== 'GET') return error(405, 'method_not_allowed');
    const result = await calendar.handleGoogleCallback(
      req.query?.get('code') ?? null,
      req.query?.get('state') ?? null,
    );
    return { status: 302, body: undefined, redirectTo: result.redirectTo };
  }

  if (path === '/api/calendar/spaces') {
    if (method !== 'GET') return error(405, 'method_not_allowed');
    return json(200, { spaces: calendar.listSpaces() });
  }

  // Todas as demais rotas exigem sessão autenticada.
  const token = bearer(req.authorization);
  const claims = token ? await auth.authenticate(token) : null;
  if (!claims) return error(401, 'unauthorized');

  if (path === '/api/calendar/availability') {
    if (method !== 'GET') return error(405, 'method_not_allowed');
    const from = parseIntQuery(req.query, 'from');
    const to = parseIntQuery(req.query, 'to');
    const excludeEventId =
      req.query?.get('excludeEventId')?.trim() || undefined;
    return respond(
      await calendar.getAvailability(
        claims,
        serverId,
        from,
        to,
        excludeEventId,
      ),
      (data) => json(200, data),
    );
  }

  if (path === '/api/calendar/events') {
    if (method === 'GET') {
      const from = parseIntQuery(req.query, 'from');
      const to = parseIntQuery(req.query, 'to');
      return respond(
        await calendar.listEvents(claims, serverId, from, to),
        (data) => json(200, data),
      );
    }
    if (method === 'POST') {
      const parsed = CreateCalendarEventInputSchema.safeParse(body);
      if (!parsed.success) {
        const customCode = parsed.error.issues[0]?.message;
        const code =
          customCode === 'invalid_time_range' || customCode === 'invalid_space'
            ? customCode
            : 'invalid_request';
        return error(400, code);
      }
      return respond(
        await calendar.createEvent(claims, serverId, parsed.data),
        (data) => json(201, data),
      );
    }
    return error(405, 'method_not_allowed');
  }

  const rsvpMatch = /^\/api\/calendar\/events\/([^/]+)\/rsvp$/.exec(path);
  if (rsvpMatch) {
    if (method !== 'POST' && method !== 'PUT') {
      return error(405, 'method_not_allowed');
    }
    const eventId = decodeURIComponent(rsvpMatch[1]!);
    const parsed = RsvpCalendarEventInputSchema.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_request');
    return respond(
      await calendar.respondToEvent(
        claims,
        serverId,
        eventId,
        parsed.data.status,
      ),
      (data) => json(200, data),
    );
  }

  const msgReactMatch =
    /^\/api\/calendar\/events\/([^/]+)\/messages\/([^/]+)\/react$/.exec(path);
  if (msgReactMatch) {
    if (method !== 'POST') return error(405, 'method_not_allowed');
    const eventId = decodeURIComponent(msgReactMatch[1]!);
    const messageId = decodeURIComponent(msgReactMatch[2]!);
    const parsed = ReactMeetingChatInputSchema.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_request');
    return respond(
      await calendar.reactMeetingMessage(
        claims,
        serverId,
        eventId,
        messageId,
        parsed.data.emoji,
      ),
      (data) => json(200, data),
    );
  }

  const msgsMatch = /^\/api\/calendar\/events\/([^/]+)\/messages$/.exec(path);
  if (msgsMatch) {
    const eventId = decodeURIComponent(msgsMatch[1]!);
    if (method === 'GET') {
      return respond(
        await calendar.listMeetingMessages(claims, serverId, eventId),
        (data) => json(200, data),
      );
    }
    if (method === 'POST') {
      const parsed = SendMeetingChatInputSchema.safeParse(body);
      if (!parsed.success) return error(400, 'invalid_request');
      return respond(
        await calendar.sendMeetingMessage(
          claims,
          serverId,
          eventId,
          parsed.data,
        ),
        (data) => json(201, data),
      );
    }
    return error(405, 'method_not_allowed');
  }

  const eventMatch = /^\/api\/calendar\/events\/([^/]+)$/.exec(path);
  if (eventMatch) {
    const eventId = decodeURIComponent(eventMatch[1]!);
    if (method === 'PATCH' || method === 'PUT') {
      const parsed = UpdateCalendarEventInputSchema.safeParse(body);
      if (!parsed.success) {
        const customCode = parsed.error.issues[0]?.message;
        const code =
          customCode === 'invalid_time_range' || customCode === 'invalid_space'
            ? customCode
            : 'invalid_request';
        return error(400, code);
      }
      return respond(
        await calendar.updateEvent(claims, serverId, eventId, parsed.data),
        (data) => json(200, data),
      );
    }
    if (method === 'DELETE') {
      return respond(
        await calendar.cancelEvent(claims, serverId, eventId),
        (data) => json(200, data),
      );
    }
    return error(405, 'method_not_allowed');
  }

  if (path === '/api/calendar/google/auth-url') {
    if (method !== 'GET') return error(405, 'method_not_allowed');
    return respond(await calendar.getGoogleAuthUrl(claims, serverId), (data) =>
      json(200, data),
    );
  }

  if (path === '/api/calendar/google/sync') {
    if (method !== 'POST') return error(405, 'method_not_allowed');
    return respond(await calendar.syncGoogleNow(claims), (data) =>
      json(200, data),
    );
  }

  if (path === '/api/calendar/google/connection') {
    if (method !== 'DELETE') return error(405, 'method_not_allowed');
    return respond(await calendar.disconnectGoogle(claims), (data) =>
      json(200, data),
    );
  }

  return error(404, 'not_found');
};
