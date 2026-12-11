import { randomUUID } from 'node:crypto';
import {
  CALENDAR_MAX_EVENT_DURATION_MS,
  CALENDAR_MAX_RANGE_MS,
  MEETING_CHAT_RETENTION_DAYS,
  canManageServer,
  effectiveTiersOf,
  expandRecurringEvents,
  findActiveSpaceReservation,
  findBookableSpace,
  intervalsOverlap,
  listBookableSpaces,
  normalizeEmail,
  normalizeRecurrence,
  toIcsRrule,
  type ActiveSpaceReservation,
  type AttendeeRsvpStatus,
  type BookableSpaceAvailability,
  type CalendarAvailabilityResponse,
  type CalendarEvent,
  type CalendarEventsResponse,
  type CalendarMutationResponse,
  type CreateCalendarEventInput,
  type GoogleCalendarConnectionStatus,
  type GoogleSyncResponse,
  type MapId,
  type MeetingChatMessage,
  type MeetingChatMessagesResponse,
  type SendMeetingChatInput,
  type UpdateCalendarEventInput,
} from '../../shared/domain/index.js';
import { httpFail, ok, type HttpResult } from '../../shared/result.js';
import type { LocalAccountRepository } from '../auth/auth.repository.js';
import type { Mailer } from '../auth/mailer.js';
import type { SessionClaims } from '../auth/token.js';
import type { ServerRepository } from '../workspace/workspace.repository.js';
import type {
  CalendarRepository,
  GoogleCalendarConnectionRecord,
  StoredCalendarEvent,
} from './calendar.repository.js';
import type { GoogleCalendarClient } from './google-calendar.client.js';
import {
  decryptToken,
  encryptToken,
  signOAuthState,
  verifyOAuthState,
} from './token-crypto.js';

/** Intervalo mínimo entre sincronizações automáticas com o Google por usuário (90s). */
export const GOOGLE_AUTO_SYNC_TTL_MS = 90 * 1000;
/** Cooldown mínimo para sincronização manual disparada pelo botão (15s). */
export const GOOGLE_MANUAL_SYNC_COOLDOWN_MS = 15 * 1000;
/** Janela sincronizada do Google Agenda em torno do instante atual (-14d a +60d). */
const GOOGLE_SYNC_PAST_MS = 14 * 24 * 60 * 60 * 1000;
const GOOGLE_SYNC_FUTURE_MS = 60 * 24 * 60 * 60 * 1000;
/** Janela em memória de reservas de salas/mesas para validação instantânea no mapa. */
const SPACE_CACHE_PAST_MS = 12 * 60 * 60 * 1000;
const SPACE_CACHE_FUTURE_MS = 24 * 60 * 60 * 1000;
const SPACE_CACHE_TTL_MS = 60 * 1000;
/** Margem antes da expiração do access_token para renovar antecipadamente (60s). */
const TOKEN_REFRESH_MARGIN_MS = 60 * 1000;
/** Limite de escritas por usuário por minuto para proteger o servidor. */
const WRITE_LIMIT_PER_MIN = 20;
const WRITE_WINDOW_MS = 60 * 1000;

export type CalendarChangeNotice = {
  serverId: string;
  action: 'created' | 'updated' | 'cancelled' | 'rsvp';
  eventId: string;
  title: string;
  startsAt?: number;
  endsAt?: number;
  map?: MapId | null;
  areaId?: string | null;
  organizerEmail?: string;
  actorEmail: string;
  affectedEmails: string[];
  newInvitees?: string[];
  spaceName: string | null;
};

export type GoogleOAuthTokensInput = {
  googleEmail: string;
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
  scope: string;
};

export type CalendarServiceDeps = {
  repo: CalendarRepository;
  servers?: ServerRepository;
  accounts?: LocalAccountRepository;
  mailer?: Mailer;
  googleClient: GoogleCalendarClient | null;
  tokenSecret: string;
  appUrl?: string;
  onCalendarChanged?: (notice: CalendarChangeNotice) => void;
  /** Notifica em tempo real uma nova mensagem ou reação no chat persistido da reunião. */
  onMeetingChatMessage?: (notice: {
    serverId: string;
    eventId: string;
    message: MeetingChatMessage;
  }) => void;
  /** Quantidade de dias que o chat da reunião fica retido antes da limpeza automática. */
  meetingChatRetentionDays?: number;
  /** Notifica somente o usuário quando um sync em segundo plano do Google Agenda termina. */
  onUserCalendarSynced?: (email: string, serverId: string) => void;
  /** Trata callbacks OAuth iniciados pela tela de login/cadastro ("Continuar com Google"). */
  onGoogleAuthCallback?: (code: string) => Promise<{ redirectTo: string }>;
  now?: () => number;
};

const enrichEvent = (
  stored: StoredCalendarEvent & { occurrenceKey?: string },
): CalendarEvent => {
  const space =
    stored.map && stored.areaId
      ? findBookableSpace(stored.map, stored.areaId)
      : undefined;
  return {
    ...stored,
    meetingMode: stored.meetingMode ?? 'remote',
    inPersonLocation: stored.inPersonLocation ?? null,
    recurrence: stored.recurrence ?? null,
    attendeeStatuses: stored.attendeeStatuses ?? {},
    spaceName: space ? `${space.name} (${space.mapName})` : null,
  };
};

const formatEventLocation = (event: {
  meetingMode?: 'remote' | 'in_person';
  inPersonLocation?: string | null;
  map: MapId | null;
  areaId: string | null;
}): string => {
  if (event.meetingMode === 'in_person') {
    const place = event.inPersonLocation?.trim();
    return place ? `Presencial — ${place}` : 'Reunião Presencial';
  }
  if (!event.map || !event.areaId) return 'Escritório Virtual';
  const space = findBookableSpace(event.map, event.areaId);
  return space
    ? `Escritório Virtual — ${space.name} (${space.mapName})`
    : 'Escritório Virtual';
};

const formatIcsDateUtc = (ms: number): string =>
  new Date(ms)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');

const escapeIcsText = (value: string): string =>
  value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const formatPtBrDateTime = (ms: number): string =>
  new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Sao_Paulo',
  }).format(new Date(ms));

const buildMeetingIcs = (params: {
  eventId: string;
  method: 'REQUEST' | 'CANCEL';
  title: string;
  description: string;
  location: string;
  startsAt: number;
  endsAt: number;
  organizerEmail: string;
  attendees: readonly string[];
  rrule?: string | null;
  sequence?: number;
}): string => {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Escritorio Virtual//Calendario//PT',
    'CALSCALE:GREGORIAN',
    `METHOD:${params.method}`,
    'BEGIN:VEVENT',
    `UID:${params.eventId}@escritorio-virtual`,
    `DTSTAMP:${formatIcsDateUtc(Date.now())}`,
    `DTSTART:${formatIcsDateUtc(params.startsAt)}`,
    `DTEND:${formatIcsDateUtc(params.endsAt)}`,
    ...(params.rrule ? [params.rrule] : []),
    `SUMMARY:${escapeIcsText(params.title)}`,
    `LOCATION:${escapeIcsText(params.location)}`,
    ...(params.description
      ? [`DESCRIPTION:${escapeIcsText(params.description)}`]
      : []),
    `ORGANIZER:mailto:${params.organizerEmail}`,
    ...params.attendees.map(
      (email) =>
        `ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${email}`,
    ),
    `STATUS:${params.method === 'CANCEL' ? 'CANCELLED' : 'CONFIRMED'}`,
    `SEQUENCE:${params.sequence ?? 0}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.join('\r\n')}\r\n`;
};

const normalizeAttendees = (
  attendees: readonly string[],
  organizerEmail: string,
): string[] => {
  const set = new Set<string>();
  const organizer = normalizeEmail(organizerEmail);
  for (const raw of attendees) {
    const email = normalizeEmail(raw);
    if (email && email !== organizer) set.add(email);
  }
  return [...set].sort();
};

export class CalendarService {
  private readonly deps: CalendarServiceDeps;
  private readonly now: () => number;
  private readonly inFlightSyncs = new Map<string, Promise<void>>();
  private readonly writeHistory = new Map<string, number[]>();
  private readonly spaceReservationCache = new Map<
    string,
    { fetchedAt: number; events: StoredCalendarEvent[] }
  >();
  private readonly spaceCacheRefreshInFlight = new Set<string>();

  constructor(deps: CalendarServiceDeps) {
    this.deps = deps;
    this.now = deps.now ?? Date.now;
  }

  get googleConfigured(): boolean {
    return this.deps.googleClient !== null;
  }

  listSpaces() {
    return listBookableSpaces();
  }

  /** Carrega em memória as reservas ativas/próximas de salas e mesas para um servidor. */
  async refreshSpaceReservations(serverId: string): Promise<void> {
    if (this.spaceCacheRefreshInFlight.has(serverId)) return;
    this.spaceCacheRefreshInFlight.add(serverId);
    try {
      const current = this.now();
      const from = current - SPACE_CACHE_PAST_MS;
      const to = current + SPACE_CACHE_FUTURE_MS;
      const rawEvents = await this.deps.repo.listEventsInRange(
        serverId,
        from,
        to,
      );
      const expanded = expandRecurringEvents(
        rawEvents.filter((e) => e.map !== null && e.areaId !== null),
        from,
        to,
      );
      this.spaceReservationCache.set(serverId, {
        fetchedAt: current,
        events: expanded,
      });
    } finally {
      this.spaceCacheRefreshInFlight.delete(serverId);
    }
  }

  /** Consulta síncrona (0ms) se um espaço está reservado agora; revalida em segundo plano quando vence. */
  getActiveSpaceReservation(
    serverId: string,
    map: MapId,
    areaId: string,
    nowMs = this.now(),
  ): ActiveSpaceReservation | null {
    const entry = this.spaceReservationCache.get(serverId);
    if (!entry || nowMs - entry.fetchedAt >= SPACE_CACHE_TTL_MS) {
      void this.refreshSpaceReservations(serverId).catch(() => {});
    }
    if (!entry) return null;
    const found = findActiveSpaceReservation(entry.events, map, areaId, nowMs);
    if (!found) return null;
    const space = findBookableSpace(found.map, found.areaId);
    return {
      ...found,
      spaceName: space ? `${space.name} (${space.mapName})` : found.spaceName,
    };
  }

  /** Re-sincroniza em segundo plano o cache do Google Agenda de todos os envolvidos que tenham vínculo ativo. */
  private triggerGoogleRefreshForUsers(
    emails: readonly string[],
    serverId: string,
  ): void {
    if (!this.deps.googleClient) return;
    const unique = [
      ...new Set(emails.map((e) => normalizeEmail(e)).filter(Boolean)),
    ];
    for (const email of unique) {
      void this.deps.repo
        .getGoogleConnection(email)
        .then(async (conn) => {
          if (!conn) return;
          const outcome = await this.runGoogleSync(email, conn);
          if (outcome.ok) {
            this.deps.onUserCalendarSynced?.(email, serverId);
          }
        })
        .catch(() => {});
    }
  }

  private checkWriteLimit(email: string): boolean {
    const current = this.now();
    const cutoff = current - WRITE_WINDOW_MS;
    const timestamps = (this.writeHistory.get(email) ?? []).filter(
      (t) => t > cutoff,
    );
    if (timestamps.length >= WRITE_LIMIT_PER_MIN) {
      this.writeHistory.set(email, timestamps);
      return false;
    }
    timestamps.push(current);
    this.writeHistory.set(email, timestamps);
    return true;
  }

  private async isServerMember(
    serverId: string,
    email: string,
  ): Promise<boolean> {
    if (serverId === 'default' || !this.deps.servers) return true;
    return this.deps.servers.isMember(serverId, email);
  }

  private async isServerAdmin(
    claims: SessionClaims,
    serverId: string,
  ): Promise<boolean> {
    if (serverId === 'default') {
      const account = await this.deps.accounts?.byEmail(claims.email);
      const tier = account?.tier ?? (claims.admin ? 'admin' : 'member');
      const secondary = account?.secondaryTiers ?? [];
      return canManageServer(effectiveTiersOf(tier, secondary));
    }
    const memberRoles = await this.deps.servers?.getMemberRoles?.(
      serverId,
      claims.email,
    );
    if (memberRoles) {
      return canManageServer(
        effectiveTiersOf(memberRoles.tier, memberRoles.secondaryTiers),
      );
    }
    const server = await this.deps.servers?.get(serverId);
    return server?.ownerEmail === claims.email;
  }

  private toConnectionStatus(
    conn: GoogleCalendarConnectionRecord | null,
  ): GoogleCalendarConnectionStatus {
    return {
      configured: this.googleConfigured,
      connected: conn !== null,
      googleEmail: conn?.googleEmail ?? null,
      lastSyncedAt: conn?.lastSyncedAt ?? null,
      lastError: conn?.lastError ?? null,
    };
  }

  private async resolveValidAccessToken(
    conn: GoogleCalendarConnectionRecord,
  ): Promise<string> {
    const client = this.deps.googleClient;
    if (!client) throw new Error('google_not_configured');
    const accessToken = decryptToken(
      conn.accessTokenEnc,
      this.deps.tokenSecret,
    );
    if (conn.expiresAt > this.now() + TOKEN_REFRESH_MARGIN_MS) {
      return accessToken;
    }
    const refreshToken = decryptToken(
      conn.refreshTokenEnc,
      this.deps.tokenSecret,
    );
    const refreshed = await client.refreshAccessToken(refreshToken);
    const updatedAt = this.now();
    await this.deps.repo.upsertGoogleConnection({
      ...conn,
      accessTokenEnc: encryptToken(
        refreshed.accessToken,
        this.deps.tokenSecret,
      ),
      refreshTokenEnc: refreshed.refreshToken
        ? encryptToken(refreshed.refreshToken, this.deps.tokenSecret)
        : conn.refreshTokenEnc,
      expiresAt: updatedAt + refreshed.expiresInSec * 1000,
      scope: refreshed.scope || conn.scope,
      lastError: null,
      updatedAt,
    });
    return refreshed.accessToken;
  }

  private async runGoogleSync(
    email: string,
    conn: GoogleCalendarConnectionRecord,
  ): Promise<{ ok: boolean; count: number; warning?: string }> {
    const client = this.deps.googleClient;
    if (!client)
      return { ok: false, count: 0, warning: 'google_not_configured' };

    const existingFlight = this.inFlightSyncs.get(email);
    if (existingFlight) {
      await existingFlight;
      const cached = await this.deps.repo.listGoogleEventsInRange(
        email,
        this.now() - GOOGLE_SYNC_PAST_MS,
        this.now() + GOOGLE_SYNC_FUTURE_MS,
      );
      return { ok: true, count: cached.length };
    }

    let result: { ok: boolean; count: number; warning?: string } = {
      ok: true,
      count: 0,
    };
    const task = (async () => {
      try {
        const accessToken = await this.resolveValidAccessToken(conn);
        const current = this.now();
        const events = await client.listEvents(
          accessToken,
          current - GOOGLE_SYNC_PAST_MS,
          current + GOOGLE_SYNC_FUTURE_MS,
        );
        await this.deps.repo.replaceGoogleEvents(email, events, current);
        await this.deps.repo.updateGoogleSyncStatus(email, {
          lastSyncedAt: current,
          lastError: null,
          updatedAt: current,
        });
        result = { ok: true, count: events.length };
      } catch (error) {
        const reason =
          error instanceof Error ? error.message : 'google_sync_failed';
        await this.deps.repo.updateGoogleSyncStatus(email, {
          lastError: reason,
          updatedAt: this.now(),
        });
        result = {
          ok: false,
          count: 0,
          warning:
            'Não foi possível atualizar os eventos do Google Agenda agora. Exibindo o último cache salvo.',
        };
      } finally {
        this.inFlightSyncs.delete(email);
      }
    })();

    this.inFlightSyncs.set(email, task);
    await task;
    return result;
  }

  async getAvailability(
    claims: SessionClaims,
    serverId: string,
    from: number,
    to: number,
    excludeEventId?: string,
  ): Promise<HttpResult<CalendarAvailabilityResponse>> {
    if (!(await this.isServerMember(serverId, claims.email))) {
      return httpFail(403, 'forbidden');
    }
    if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) {
      return httpFail(400, 'invalid_time_range');
    }
    if (to - from > CALENDAR_MAX_EVENT_DURATION_MS) {
      return httpFail(400, 'invalid_time_range');
    }

    const rawEvents = await this.deps.repo.listEventsInRange(
      serverId,
      from,
      to,
    );
    const events = expandRecurringEvents(rawEvents, from, to);
    const spaces: BookableSpaceAvailability[] = listBookableSpaces().map(
      (space) => {
        const conflicts = events
          .filter(
            (event) =>
              event.map === space.map &&
              event.areaId === space.areaId &&
              event.id !== excludeEventId &&
              intervalsOverlap(event.startsAt, event.endsAt, from, to),
          )
          .map((event) => ({
            eventId: event.id,
            title: event.title,
            startsAt: event.startsAt,
            endsAt: event.endsAt,
            organizerEmail: event.organizerEmail,
          }));
        return {
          ...space,
          available: conflicts.length === 0,
          conflicts,
        };
      },
    );

    return ok({ from, to, spaces });
  }

  async listEvents(
    claims: SessionClaims,
    serverId: string,
    from: number,
    to: number,
  ): Promise<HttpResult<CalendarEventsResponse>> {
    if (!(await this.isServerMember(serverId, claims.email))) {
      return httpFail(403, 'forbidden');
    }
    if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) {
      return httpFail(400, 'invalid_time_range');
    }
    if (to - from > CALENDAR_MAX_RANGE_MS) {
      return httpFail(400, 'range_too_large');
    }

    const [nativeEvents, initialConn] = await Promise.all([
      this.deps.repo.listEventsInRange(serverId, from, to),
      this.deps.repo.getGoogleConnection(claims.email),
    ]);

    let conn = initialConn;
    if (conn && this.deps.googleClient) {
      const stale =
        conn.lastSyncedAt === null ||
        this.now() - conn.lastSyncedAt >= GOOGLE_AUTO_SYNC_TTL_MS;
      if (stale) {
        if (conn.lastSyncedAt === null) {
          // Primeira sincronização com cache vazio: aguarda para já devolver os eventos.
          await this.runGoogleSync(claims.email, conn);
          conn = await this.deps.repo.getGoogleConnection(claims.email);
        } else {
          // Stale-while-revalidate: devolve o cache na hora e atualiza o Google em segundo plano.
          const currentConn = conn;
          void this.runGoogleSync(claims.email, currentConn).then((outcome) => {
            if (outcome.ok) {
              this.deps.onUserCalendarSynced?.(claims.email, serverId);
            }
          });
        }
      }
    }

    const googleEvents = conn
      ? await this.deps.repo.listGoogleEventsInRange(claims.email, from, to)
      : [];

    if (!this.spaceReservationCache.has(serverId)) {
      void this.refreshSpaceReservations(serverId).catch(() => {});
    }

    const expandedNative = expandRecurringEvents(nativeEvents, from, to);
    return ok({
      events: expandedNative.map(enrichEvent),
      googleEvents,
      googleConnection: this.toConnectionStatus(conn),
    });
  }

  async createEvent(
    claims: SessionClaims,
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
  ): Promise<HttpResult<CalendarMutationResponse>> {
    if (!(await this.isServerMember(serverId, claims.email))) {
      return httpFail(403, 'forbidden');
    }
    if (!this.checkWriteLimit(claims.email)) {
      return httpFail(429, 'too_many_attempts');
    }
    const meetingMode = input.meetingMode ?? 'remote';
    const nextMap = meetingMode === 'in_person' ? null : (input.map ?? null);
    const nextAreaId =
      meetingMode === 'in_person' ? null : (input.areaId ?? null);
    const nextInPersonLocation =
      meetingMode === 'in_person'
        ? input.inPersonLocation?.trim() || null
        : null;
    const nextRecurrence = normalizeRecurrence(input.recurrence);

    if (nextMap && nextAreaId && !findBookableSpace(nextMap, nextAreaId)) {
      return httpFail(400, 'invalid_space');
    }

    const now = this.now();
    const attendees = normalizeAttendees(input.attendees, claims.email);
    const created = await this.deps.repo.createEventAtomic({
      id: randomUUID(),
      serverId,
      title: input.title,
      description: input.description,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      meetingMode,
      inPersonLocation: nextInPersonLocation,
      recurrence: nextRecurrence,
      map: nextMap,
      areaId: nextAreaId,
      organizerEmail: claims.email,
      attendees,
      createdAt: now,
      updatedAt: now,
    });

    if (!created.ok) {
      return httpFail(409, 'space_unavailable');
    }

    let event = created.event;
    let googleSyncWarning: string | undefined;

    if (input.syncToGoogle && this.deps.googleClient) {
      const conn = await this.deps.repo.getGoogleConnection(claims.email);
      if (conn) {
        try {
          const accessToken = await this.resolveValidAccessToken(conn);
          const rrule = toIcsRrule(event.recurrence);
          const mirrored = await this.deps.googleClient.createEvent(
            accessToken,
            {
              title: event.title,
              description: event.description,
              startsAt: event.startsAt,
              endsAt: event.endsAt,
              location: formatEventLocation(event),
              attendees: event.attendees,
              ...(rrule ? { recurrence: [rrule] } : {}),
            },
          );
          await this.deps.repo.setGoogleLink(
            event.id,
            mirrored.id,
            mirrored.htmlLink,
            this.now(),
          );
          event = {
            ...event,
            googleEventId: mirrored.id,
            googleHtmlLink: mirrored.htmlLink,
          };
        } catch {
          googleSyncWarning =
            'A reunião foi criada no escritório, mas não foi possível espelhar no Google Agenda agora.';
        }
      }
    }

    const enriched = enrichEvent(event);
    await this.refreshSpaceReservations(serverId);
    const affectedEmails = [
      ...new Set([event.organizerEmail, ...event.attendees]),
    ];
    this.deps.onCalendarChanged?.({
      serverId,
      action: 'created',
      eventId: event.id,
      title: event.title,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      map: event.map,
      areaId: event.areaId,
      organizerEmail: event.organizerEmail,
      actorEmail: claims.email,
      affectedEmails,
      newInvitees: event.attendees,
      spaceName: enriched.spaceName,
    });
    if (event.googleEventId && event.attendees.length > 0) {
      this.triggerGoogleRefreshForUsers(event.attendees, serverId);
    }
    if (!event.googleEventId && event.attendees.length > 0) {
      this.sendMeetingInviteEmails(event, event.attendees, 'REQUEST');
    }
    return ok({
      event: enriched,
      ...(googleSyncWarning ? { googleSyncWarning } : {}),
    });
  }

  async updateEvent(
    claims: SessionClaims,
    serverId: string,
    eventId: string,
    input: UpdateCalendarEventInput,
  ): Promise<HttpResult<CalendarMutationResponse>> {
    if (!(await this.isServerMember(serverId, claims.email))) {
      return httpFail(403, 'forbidden');
    }
    if (!this.checkWriteLimit(claims.email)) {
      return httpFail(429, 'too_many_attempts');
    }

    const existing = await this.deps.repo.getEvent(eventId);
    if (
      !existing ||
      existing.status !== 'active' ||
      existing.serverId !== serverId
    ) {
      return httpFail(404, 'not_found');
    }

    const isOwner = existing.organizerEmail === claims.email;
    if (!isOwner && !(await this.isServerAdmin(claims, serverId))) {
      return httpFail(403, 'forbidden');
    }

    const nextStartsAt = input.startsAt ?? existing.startsAt;
    const nextEndsAt = input.endsAt ?? existing.endsAt;
    if (
      nextEndsAt <= nextStartsAt ||
      nextEndsAt - nextStartsAt > CALENDAR_MAX_EVENT_DURATION_MS
    ) {
      return httpFail(400, 'invalid_time_range');
    }

    const nextMode = input.meetingMode ?? existing.meetingMode ?? 'remote';
    const nextMap =
      nextMode === 'in_person'
        ? null
        : input.map !== undefined
          ? input.map
          : existing.map;
    const nextAreaId =
      nextMode === 'in_person'
        ? null
        : input.areaId !== undefined
          ? input.areaId
          : existing.areaId;
    const nextInPersonLocation =
      nextMode === 'in_person'
        ? input.inPersonLocation !== undefined
          ? input.inPersonLocation?.trim() || null
          : (existing.inPersonLocation ?? null)
        : null;
    const nextRecurrence =
      input.recurrence !== undefined
        ? normalizeRecurrence(input.recurrence)
        : (existing.recurrence ?? null);

    if ((nextMap === null) !== (nextAreaId === null)) {
      return httpFail(400, 'invalid_space');
    }
    if (nextMap && nextAreaId && !findBookableSpace(nextMap, nextAreaId)) {
      return httpFail(400, 'invalid_space');
    }

    const nextAttendees =
      input.attendees !== undefined
        ? normalizeAttendees(input.attendees, existing.organizerEmail)
        : existing.attendees;

    const updated = await this.deps.repo.updateEventAtomic(eventId, {
      title: input.title ?? existing.title,
      description: input.description ?? existing.description,
      startsAt: nextStartsAt,
      endsAt: nextEndsAt,
      meetingMode: nextMode,
      inPersonLocation: nextInPersonLocation,
      recurrence: nextRecurrence,
      map: nextMap,
      areaId: nextAreaId,
      attendees: nextAttendees,
      updatedAt: this.now(),
    });

    if (!updated.ok) {
      return updated.reason === 'conflict'
        ? httpFail(409, 'space_unavailable')
        : httpFail(404, 'not_found');
    }

    let event = updated.event;
    let googleSyncWarning: string | undefined;

    if (
      this.deps.googleClient &&
      isOwner &&
      (event.googleEventId || input.syncToGoogle)
    ) {
      const conn = await this.deps.repo.getGoogleConnection(claims.email);
      if (conn) {
        try {
          const accessToken = await this.resolveValidAccessToken(conn);
          const rrule = toIcsRrule(event.recurrence);
          const payload = {
            title: event.title,
            description: event.description,
            startsAt: event.startsAt,
            endsAt: event.endsAt,
            location: formatEventLocation(event),
            attendees: event.attendees,
            recurrence: rrule ? [rrule] : [],
          };
          const mirrored = event.googleEventId
            ? await this.deps.googleClient.updateEvent(
                accessToken,
                event.googleEventId,
                payload,
              )
            : await this.deps.googleClient.createEvent(accessToken, payload);
          await this.deps.repo.setGoogleLink(
            event.id,
            mirrored.id,
            mirrored.htmlLink,
            this.now(),
          );
          event = {
            ...event,
            googleEventId: mirrored.id,
            googleHtmlLink: mirrored.htmlLink,
          };
        } catch {
          googleSyncWarning =
            'A reunião foi atualizada no escritório, mas o espelhamento no Google Agenda falhou.';
        }
      }
    }

    const enriched = enrichEvent(event);
    await this.refreshSpaceReservations(serverId);
    const affectedEmails = [
      ...new Set([
        existing.organizerEmail,
        ...existing.attendees,
        ...event.attendees,
      ]),
    ];
    const prevSet = new Set(existing.attendees);
    const newlyAddedAttendees = event.attendees.filter((a) => !prevSet.has(a));
    this.deps.onCalendarChanged?.({
      serverId,
      action: 'updated',
      eventId: event.id,
      title: event.title,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      map: event.map,
      areaId: event.areaId,
      organizerEmail: event.organizerEmail,
      actorEmail: claims.email,
      affectedEmails,
      ...(newlyAddedAttendees.length > 0
        ? { newInvitees: newlyAddedAttendees }
        : {}),
      spaceName: enriched.spaceName,
    });
    if (event.googleEventId) {
      this.triggerGoogleRefreshForUsers(affectedEmails, serverId);
    } else if (newlyAddedAttendees.length > 0) {
      this.sendMeetingInviteEmails(event, newlyAddedAttendees, 'REQUEST');
    }
    return ok({
      event: enriched,
      ...(googleSyncWarning ? { googleSyncWarning } : {}),
    });
  }

  async cancelEvent(
    claims: SessionClaims,
    serverId: string,
    eventId: string,
  ): Promise<HttpResult<CalendarMutationResponse>> {
    if (!(await this.isServerMember(serverId, claims.email))) {
      return httpFail(403, 'forbidden');
    }
    if (!this.checkWriteLimit(claims.email)) {
      return httpFail(429, 'too_many_attempts');
    }

    const existing = await this.deps.repo.getEvent(eventId);
    if (
      !existing ||
      existing.status !== 'active' ||
      existing.serverId !== serverId
    ) {
      return httpFail(404, 'not_found');
    }

    const isOwner = existing.organizerEmail === claims.email;
    if (!isOwner && !(await this.isServerAdmin(claims, serverId))) {
      return httpFail(403, 'forbidden');
    }

    const cancelled = await this.deps.repo.cancelEvent(eventId, this.now());
    if (!cancelled) return httpFail(404, 'not_found');

    let googleSyncWarning: string | undefined;
    if (this.deps.googleClient && cancelled.googleEventId) {
      const conn = await this.deps.repo.getGoogleConnection(
        cancelled.organizerEmail,
      );
      if (conn) {
        try {
          const accessToken = await this.resolveValidAccessToken(conn);
          await this.deps.googleClient.deleteEvent(
            accessToken,
            cancelled.googleEventId,
          );
        } catch {
          googleSyncWarning =
            'A reunião foi cancelada no escritório, mas não foi possível remover do Google Agenda.';
        }
      }
    }

    const enriched = enrichEvent(cancelled);
    await this.refreshSpaceReservations(serverId);
    const affectedEmails = [
      ...new Set([cancelled.organizerEmail, ...cancelled.attendees]),
    ];
    this.deps.onCalendarChanged?.({
      serverId,
      action: 'cancelled',
      eventId: cancelled.id,
      title: cancelled.title,
      startsAt: cancelled.startsAt,
      endsAt: cancelled.endsAt,
      map: cancelled.map,
      areaId: cancelled.areaId,
      organizerEmail: cancelled.organizerEmail,
      actorEmail: claims.email,
      affectedEmails,
      spaceName: enriched.spaceName,
    });
    if (cancelled.googleEventId) {
      this.triggerGoogleRefreshForUsers(affectedEmails, serverId);
    } else if (cancelled.attendees.length > 0) {
      this.sendMeetingInviteEmails(cancelled, cancelled.attendees, 'CANCEL');
    }
    return ok({
      event: enriched,
      ...(googleSyncWarning ? { googleSyncWarning } : {}),
    });
  }

  /** Registra a resposta (Aceitar / Talvez / Recusar) de um convidado no evento. */
  async respondToEvent(
    claims: SessionClaims,
    serverId: string,
    eventId: string,
    status: Exclude<AttendeeRsvpStatus, 'pending'>,
  ): Promise<HttpResult<CalendarMutationResponse>> {
    if (!(await this.isServerMember(serverId, claims.email))) {
      return httpFail(403, 'forbidden');
    }
    const existing = await this.deps.repo.getEvent(eventId);
    if (
      !existing ||
      existing.status !== 'active' ||
      existing.serverId !== serverId
    ) {
      return httpFail(404, 'not_found');
    }
    const email = normalizeEmail(claims.email);
    if (!existing.attendees.includes(email)) {
      return httpFail(403, 'forbidden');
    }
    const updated = await this.deps.repo.setAttendeeRsvp(
      eventId,
      email,
      status,
      this.now(),
    );
    if (!updated) return httpFail(404, 'not_found');
    const enriched = enrichEvent(updated);
    const affectedEmails = [
      ...new Set([updated.organizerEmail, ...updated.attendees]),
    ];
    this.deps.onCalendarChanged?.({
      serverId,
      action: 'rsvp',
      eventId: updated.id,
      title: updated.title,
      startsAt: updated.startsAt,
      endsAt: updated.endsAt,
      map: updated.map,
      areaId: updated.areaId,
      organizerEmail: updated.organizerEmail,
      actorEmail: email,
      affectedEmails,
      spaceName: enriched.spaceName,
    });
    return ok({ event: enriched });
  }

  /** Envia convites ou cancelamentos por e-mail com anexo `.ics` (aceite nativo no Gmail/Outlook/Apple Mail). */
  private sendMeetingInviteEmails(
    event: StoredCalendarEvent,
    recipients: readonly string[],
    method: 'REQUEST' | 'CANCEL',
  ): void {
    const mailer = this.deps.mailer;
    if (!mailer || recipients.length === 0) return;
    const location = formatEventLocation(event);
    const whenStart = formatPtBrDateTime(event.startsAt);
    const whenEnd = formatPtBrDateTime(event.endsAt);
    const appLink = this.deps.appUrl?.trim() || '';
    const ics = buildMeetingIcs({
      eventId: event.id,
      method,
      title: event.title,
      rrule: toIcsRrule(event.recurrence),
      description: [
        event.description,
        appLink ? `Abrir no Escritório Virtual: ${appLink}` : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
      location,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      organizerEmail: event.organizerEmail,
      attendees: event.attendees,
      sequence: method === 'CANCEL' ? 1 : 0,
    });
    const subject =
      method === 'CANCEL'
        ? `Reunião cancelada: ${event.title}`
        : `Convite de reunião: ${event.title}`;
    const text = [
      method === 'CANCEL'
        ? `A reunião "${event.title}" foi cancelada por ${event.organizerEmail}.`
        : `${event.organizerEmail} convidou você para a reunião "${event.title}".`,
      `Quando: ${whenStart} até ${whenEnd}`,
      `Local: ${location}`,
      event.description ? `Detalhes: ${event.description}` : '',
      appLink ? `Acessar Escritório Virtual: ${appLink}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    const html = `
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#111315">
        <p style="font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:#6c757d;margin:0 0 8px">Escritório Virtual · Agenda</p>
        <h2 style="margin:0 0 12px;font-size:20px;line-height:1.3">${escapeHtml(event.title)}</h2>
        <p style="margin:0 0 16px;color:#343a40;font-size:14px">
          ${
            method === 'CANCEL'
              ? `Esta reunião foi cancelada por <strong>${escapeHtml(event.organizerEmail)}</strong>.`
              : `<strong>${escapeHtml(event.organizerEmail)}</strong> convidou você para participar desta reunião. Você pode responder diretamente pelo seu cliente de e-mail ou no Escritório Virtual.`
          }
        </p>
        <div style="background:#f4f5f7;border:1px solid #e2e5e9;border-radius:12px;padding:14px 16px;margin-bottom:16px;font-size:14px">
          <div style="margin-bottom:6px"><strong>Quando:</strong> ${escapeHtml(whenStart)} — ${escapeHtml(whenEnd)}</div>
          <div><strong>Local:</strong> ${escapeHtml(location)}</div>
          ${event.description ? `<div style="margin-top:8px;color:#495057">${escapeHtml(event.description)}</div>` : ''}
        </div>
        ${
          appLink
            ? `<a href="${escapeHtml(appLink)}" style="display:inline-block;padding:10px 18px;background:#111315;color:#ffffff;text-decoration:none;border-radius:999px;font-size:14px;font-weight:600">Abrir no Escritório Virtual</a>`
            : ''
        }
      </div>
    `.trim();
    for (const to of recipients) {
      void mailer
        .send({
          to,
          subject,
          text,
          html,
          icalEvent: {
            method,
            content: ics,
            filename: 'convite.ics',
          },
        })
        .catch(() => {});
    }
  }

  async getGoogleAuthUrl(
    claims: SessionClaims,
    serverId: string,
  ): Promise<HttpResult<{ url: string }>> {
    if (!this.deps.googleClient) {
      return httpFail(503, 'google_not_configured');
    }
    const state = signOAuthState(
      { email: claims.email, serverId },
      this.deps.tokenSecret,
      this.now(),
    );
    return ok({ url: this.deps.googleClient.buildAuthUrl(state) });
  }

  /**
   * Persiste a conexão do Google Agenda obtida durante o cadastro ou login via Google
   * e dispara a sincronização inicial em segundo plano.
   */
  async saveGoogleConnectionFromOAuth(
    email: string,
    tokens: GoogleOAuthTokensInput,
  ): Promise<boolean> {
    const normalized = normalizeEmail(email);
    const existing = await this.deps.repo.getGoogleConnection(normalized);
    const refreshTokenEnc = tokens.refreshToken
      ? encryptToken(tokens.refreshToken, this.deps.tokenSecret)
      : existing?.refreshTokenEnc;
    if (!refreshTokenEnc) return false;
    const now = this.now();
    const record: GoogleCalendarConnectionRecord = {
      email: normalized,
      googleEmail: normalizeEmail(tokens.googleEmail),
      accessTokenEnc: encryptToken(tokens.accessToken, this.deps.tokenSecret),
      refreshTokenEnc,
      expiresAt: tokens.expiresAt,
      scope: tokens.scope,
      lastSyncedAt: existing?.lastSyncedAt ?? null,
      lastError: null,
      updatedAt: now,
    };
    await this.deps.repo.upsertGoogleConnection(record);
    if (this.deps.googleClient) {
      void this.runGoogleSync(normalized, record).catch(() => {});
    }
    return true;
  }

  async handleGoogleCallback(
    code: string | null,
    state: string | null,
  ): Promise<{ redirectTo: string }> {
    const base = (this.deps.appUrl ?? '').replace(/\/$/, '');
    const failRedirect = `${base}/?calendar=google-error`;
    if (!this.deps.googleClient || !state) {
      return { redirectTo: failRedirect };
    }
    const verified = verifyOAuthState(state, this.deps.tokenSecret, this.now());
    if (!verified) {
      return { redirectTo: failRedirect };
    }
    if (verified.purpose === 'auth') {
      if (!code || !this.deps.onGoogleAuthCallback) {
        return { redirectTo: `${base}/#googleAuthError=google_auth_failed` };
      }
      return this.deps.onGoogleAuthCallback(code);
    }
    if (!code) {
      return { redirectTo: failRedirect };
    }
    try {
      const tokens = await this.deps.googleClient.exchangeCode(code);
      const googleEmail = await this.deps.googleClient.fetchUserEmail(
        tokens.accessToken,
      );
      const existing = await this.deps.repo.getGoogleConnection(verified.email);
      const refreshTokenEnc = tokens.refreshToken
        ? encryptToken(tokens.refreshToken, this.deps.tokenSecret)
        : existing?.refreshTokenEnc;
      if (!refreshTokenEnc) {
        return { redirectTo: failRedirect };
      }
      const now = this.now();
      const record: GoogleCalendarConnectionRecord = {
        email: verified.email,
        googleEmail,
        accessTokenEnc: encryptToken(tokens.accessToken, this.deps.tokenSecret),
        refreshTokenEnc,
        expiresAt: now + tokens.expiresInSec * 1000,
        scope: tokens.scope,
        lastSyncedAt: null,
        lastError: null,
        updatedAt: now,
      };
      await this.deps.repo.upsertGoogleConnection(record);
      await this.runGoogleSync(verified.email, record);
      return { redirectTo: `${base}/?calendar=google-connected` };
    } catch {
      return { redirectTo: failRedirect };
    }
  }

  async syncGoogleNow(
    claims: SessionClaims,
  ): Promise<HttpResult<GoogleSyncResponse>> {
    if (!this.deps.googleClient) {
      return httpFail(503, 'google_not_configured');
    }
    const conn = await this.deps.repo.getGoogleConnection(claims.email);
    if (!conn) {
      return httpFail(404, 'google_not_connected');
    }
    if (
      conn.lastSyncedAt !== null &&
      this.now() - conn.lastSyncedAt < GOOGLE_MANUAL_SYNC_COOLDOWN_MS
    ) {
      return httpFail(429, 'google_sync_cooldown');
    }
    const outcome = await this.runGoogleSync(claims.email, conn);
    const updatedConn = await this.deps.repo.getGoogleConnection(claims.email);
    return ok({
      synced: outcome.ok,
      count: outcome.count,
      googleConnection: this.toConnectionStatus(updatedConn),
      ...(outcome.warning ? { warning: outcome.warning } : {}),
    });
  }

  async disconnectGoogle(
    claims: SessionClaims,
  ): Promise<HttpResult<{ disconnected: true }>> {
    const conn = await this.deps.repo.getGoogleConnection(claims.email);
    if (conn && this.deps.googleClient) {
      try {
        const token = decryptToken(conn.refreshTokenEnc, this.deps.tokenSecret);
        await this.deps.googleClient.revokeToken(token);
      } catch {
        // best-effort revoke
      }
    }
    await this.deps.repo.deleteGoogleConnection(claims.email);
    return ok({ disconnected: true });
  }

  get meetingChatRetentionDays(): number {
    return this.deps.meetingChatRetentionDays ?? MEETING_CHAT_RETENTION_DAYS;
  }

  /** Lista o histórico de chat persistido de uma reunião (expira automaticamente após N dias). */
  async listMeetingMessages(
    claims: SessionClaims,
    serverId: string,
    eventId: string,
  ): Promise<HttpResult<MeetingChatMessagesResponse>> {
    if (!(await this.isServerMember(serverId, claims.email))) {
      return httpFail(403, 'forbidden');
    }
    const event = await this.deps.repo.getEvent(eventId);
    if (!event || event.serverId !== serverId) {
      return httpFail(404, 'not_found');
    }
    const now = this.now();
    const messages = await this.deps.repo.listMeetingMessages(eventId, now);
    const retentionDays = this.meetingChatRetentionDays;
    const expiresAt =
      messages.length > 0
        ? Math.max(...messages.map((m) => m.expiresAt))
        : event.endsAt + retentionDays * 24 * 60 * 60 * 1000;
    return ok({
      eventId,
      retentionDays,
      expiresAt,
      messages,
    });
  }

  /** Envia texto e/ou GIF no chat persistido da reunião e notifica os conectados em tempo real. */
  async sendMeetingMessage(
    claims: SessionClaims,
    serverId: string,
    eventId: string,
    input: SendMeetingChatInput,
  ): Promise<
    HttpResult<{ message: MeetingChatMessage; retentionDays: number }>
  > {
    if (!(await this.isServerMember(serverId, claims.email))) {
      return httpFail(403, 'forbidden');
    }
    const event = await this.deps.repo.getEvent(eventId);
    if (!event || event.status !== 'active' || event.serverId !== serverId) {
      return httpFail(404, 'not_found');
    }
    const now = this.now();
    const retentionDays = this.meetingChatRetentionDays;
    const message: MeetingChatMessage = {
      id: randomUUID(),
      eventId,
      serverId,
      authorEmail: normalizeEmail(claims.email),
      authorName: claims.name || claims.email,
      text: input.text.trim(),
      gifUrl: input.gifUrl ?? null,
      gifTitle: input.gifTitle ?? null,
      reactions: [],
      createdAt: now,
      expiresAt: now + retentionDays * 24 * 60 * 60 * 1000,
    };
    await this.deps.repo.appendMeetingMessage(message);
    this.deps.onMeetingChatMessage?.({ serverId, eventId, message });
    return ok({ message, retentionDays });
  }

  /** Alterna uma reação emoji em uma mensagem do chat de texto da reunião. */
  async reactMeetingMessage(
    claims: SessionClaims,
    serverId: string,
    eventId: string,
    messageId: string,
    emoji: string,
  ): Promise<HttpResult<{ message: MeetingChatMessage }>> {
    if (!(await this.isServerMember(serverId, claims.email))) {
      return httpFail(403, 'forbidden');
    }
    const event = await this.deps.repo.getEvent(eventId);
    if (!event || event.serverId !== serverId) {
      return httpFail(404, 'not_found');
    }
    const updated = await this.deps.repo.toggleMeetingMessageReaction(
      eventId,
      messageId,
      emoji.trim(),
      normalizeEmail(claims.email),
      this.now(),
    );
    if (!updated) return httpFail(404, 'not_found');
    this.deps.onMeetingChatMessage?.({
      serverId,
      eventId,
      message: updated,
    });
    return ok({ message: updated });
  }
}
