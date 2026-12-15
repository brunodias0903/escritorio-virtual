import type {
  AttendeeRsvpStatus,
  CalendarEvent,
  CalendarRecurrence,
  GoogleCalendarEvent,
  MapId,
  MeetingChatMessage,
  MeetingMode,
} from '../../shared/domain/index.js';

export type StoredCalendarEvent = Omit<
  CalendarEvent,
  'spaceName' | 'occurrenceKey'
>;

export type CreateEventRecord = Omit<
  StoredCalendarEvent,
  | 'status'
  | 'googleEventId'
  | 'googleHtmlLink'
  | 'attendeeStatuses'
  | 'meetingMode'
  | 'inPersonLocation'
  | 'recurrence'
> & {
  meetingMode?: MeetingMode;
  inPersonLocation?: string | null;
  recurrence?: CalendarRecurrence | null;
  attendeeStatuses?: Record<string, AttendeeRsvpStatus>;
  googleEventId?: string | null;
  googleHtmlLink?: string | null;
};

export type UpdateEventRecord = {
  title: string;
  description: string;
  startsAt: number;
  endsAt: number;
  meetingMode: MeetingMode;
  inPersonLocation: string | null;
  recurrence: CalendarRecurrence | null;
  map: MapId | null;
  areaId: string | null;
  attendees: string[];
  updatedAt: number;
};

export type SpaceBookingMutationResult =
  | { ok: true; event: StoredCalendarEvent }
  | { ok: false; reason: 'conflict'; conflicts: StoredCalendarEvent[] }
  | { ok: false; reason: 'not_found' };

export type GoogleCalendarConnectionRecord = {
  email: string;
  googleEmail: string;
  accessTokenEnc: string;
  refreshTokenEnc: string;
  expiresAt: number;
  scope: string;
  lastSyncedAt: number | null;
  lastError: string | null;
  updatedAt: number;
};

export interface CalendarRepository {
  /** Lista eventos ativos do servidor que interceptam [from, to). */
  listEventsInRange(
    serverId: string,
    from: number,
    to: number,
  ): Promise<StoredCalendarEvent[]>;

  /** Busca um evento nativo pelo id. */
  getEvent(id: string): Promise<StoredCalendarEvent | null>;

  /** Lista conflitos ativos no espaço (map + areaId) no intervalo [from, to). */
  listSpaceConflicts(
    serverId: string,
    map: MapId,
    areaId: string,
    from: number,
    to: number,
    excludeEventId?: string,
  ): Promise<StoredCalendarEvent[]>;

  /** Cria evento verificando atomicamente disponibilidade do espaço quando informado. */
  createEventAtomic(
    record: CreateEventRecord,
  ): Promise<SpaceBookingMutationResult>;

  /** Atualiza evento verificando atomicamente disponibilidade do espaço quando informado. */
  updateEventAtomic(
    id: string,
    patch: UpdateEventRecord,
  ): Promise<SpaceBookingMutationResult>;

  /** Atualiza os metadados de espelhamento no Google Agenda para um evento nativo. */
  setGoogleLink(
    id: string,
    googleEventId: string | null,
    googleHtmlLink: string | null,
    updatedAt: number,
  ): Promise<void>;

  /** Cancela (soft-delete) um evento nativo. */
  cancelEvent(
    id: string,
    updatedAt: number,
  ): Promise<StoredCalendarEvent | null>;

  /** Registra a resposta (aceito / talvez / recusado) de um convidado no evento. */
  setAttendeeRsvp(
    eventId: string,
    email: string,
    status: AttendeeRsvpStatus,
    updatedAt: number,
  ): Promise<StoredCalendarEvent | null>;

  // --- Conexão e cache do Google Agenda por usuário ---

  getGoogleConnection(
    email: string,
  ): Promise<GoogleCalendarConnectionRecord | null>;

  upsertGoogleConnection(record: GoogleCalendarConnectionRecord): Promise<void>;

  updateGoogleSyncStatus(
    email: string,
    patch: {
      lastSyncedAt?: number | null;
      lastError?: string | null;
      updatedAt: number;
    },
  ): Promise<void>;

  deleteGoogleConnection(email: string): Promise<void>;

  replaceGoogleEvents(
    email: string,
    events: GoogleCalendarEvent[],
    updatedAt: number,
  ): Promise<void>;

  listGoogleEventsInRange(
    email: string,
    from: number,
    to: number,
  ): Promise<GoogleCalendarEvent[]>;

  // --- Chat persistido da reunião (com expiração automática) ---

  listMeetingMessages(
    eventId: string,
    nowMs: number,
  ): Promise<MeetingChatMessage[]>;

  appendMeetingMessage(message: MeetingChatMessage): Promise<void>;

  toggleMeetingMessageReaction(
    eventId: string,
    messageId: string,
    emoji: string,
    email: string,
    nowMs: number,
  ): Promise<MeetingChatMessage | null>;

  pruneExpiredMeetingMessages(nowMs: number): Promise<number>;
}
