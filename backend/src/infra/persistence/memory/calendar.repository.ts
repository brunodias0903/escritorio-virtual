import type {
  CalendarRepository,
  CreateEventRecord,
  GoogleCalendarConnectionRecord,
  SpaceBookingMutationResult,
  StoredCalendarEvent,
  UpdateEventRecord,
} from '../../../modules/calendar/calendar.repository.js';
import {
  intervalsOverlap,
  type AttendeeRsvpStatus,
  type GoogleCalendarEvent,
  type MapId,
} from '../../../shared/domain/index.js';

const cloneEvent = (event: StoredCalendarEvent): StoredCalendarEvent => ({
  ...event,
  attendees: [...event.attendees],
  attendeeStatuses: { ...(event.attendeeStatuses ?? {}) },
});

export class MemoryCalendarRepository implements CalendarRepository {
  private readonly events = new Map<string, StoredCalendarEvent>();
  private readonly googleConnections = new Map<
    string,
    GoogleCalendarConnectionRecord
  >();
  private readonly googleEvents = new Map<string, GoogleCalendarEvent[]>();

  async listEventsInRange(
    serverId: string,
    from: number,
    to: number,
  ): Promise<StoredCalendarEvent[]> {
    return [...this.events.values()]
      .filter(
        (event) =>
          event.status === 'active' &&
          event.serverId === serverId &&
          intervalsOverlap(event.startsAt, event.endsAt, from, to),
      )
      .sort((a, b) => a.startsAt - b.startsAt || a.id.localeCompare(b.id))
      .map(cloneEvent);
  }

  async getEvent(id: string): Promise<StoredCalendarEvent | null> {
    const found = this.events.get(id);
    return found ? cloneEvent(found) : null;
  }

  async listSpaceConflicts(
    serverId: string,
    map: MapId,
    areaId: string,
    from: number,
    to: number,
    excludeEventId?: string,
  ): Promise<StoredCalendarEvent[]> {
    return [...this.events.values()]
      .filter(
        (event) =>
          event.status === 'active' &&
          event.serverId === serverId &&
          event.map === map &&
          event.areaId === areaId &&
          event.id !== excludeEventId &&
          intervalsOverlap(event.startsAt, event.endsAt, from, to),
      )
      .sort((a, b) => a.startsAt - b.startsAt)
      .map(cloneEvent);
  }

  async createEventAtomic(
    record: CreateEventRecord,
  ): Promise<SpaceBookingMutationResult> {
    if (record.map && record.areaId) {
      const conflicts = await this.listSpaceConflicts(
        record.serverId,
        record.map,
        record.areaId,
        record.startsAt,
        record.endsAt,
      );
      if (conflicts.length > 0) {
        return { ok: false, reason: 'conflict', conflicts };
      }
    }
    const initialStatuses: Record<string, AttendeeRsvpStatus> = {};
    for (const email of record.attendees) {
      initialStatuses[email] = record.attendeeStatuses?.[email] ?? 'pending';
    }
    const created: StoredCalendarEvent = {
      ...record,
      attendees: [...record.attendees],
      attendeeStatuses: initialStatuses,
      googleEventId: record.googleEventId ?? null,
      googleHtmlLink: record.googleHtmlLink ?? null,
      status: 'active',
    };
    this.events.set(created.id, created);
    return { ok: true, event: cloneEvent(created) };
  }

  async updateEventAtomic(
    id: string,
    patch: UpdateEventRecord,
  ): Promise<SpaceBookingMutationResult> {
    const existing = this.events.get(id);
    if (!existing || existing.status !== 'active') {
      return { ok: false, reason: 'not_found' };
    }
    if (patch.map && patch.areaId) {
      const conflicts = await this.listSpaceConflicts(
        existing.serverId,
        patch.map,
        patch.areaId,
        patch.startsAt,
        patch.endsAt,
        id,
      );
      if (conflicts.length > 0) {
        return { ok: false, reason: 'conflict', conflicts };
      }
    }
    const nextStatuses: Record<string, AttendeeRsvpStatus> = {};
    for (const email of patch.attendees) {
      nextStatuses[email] = existing.attendeeStatuses?.[email] ?? 'pending';
    }
    const updated: StoredCalendarEvent = {
      ...existing,
      title: patch.title,
      description: patch.description,
      startsAt: patch.startsAt,
      endsAt: patch.endsAt,
      map: patch.map,
      areaId: patch.areaId,
      attendees: [...patch.attendees],
      attendeeStatuses: nextStatuses,
      updatedAt: patch.updatedAt,
    };
    this.events.set(id, updated);
    return { ok: true, event: cloneEvent(updated) };
  }

  async setGoogleLink(
    id: string,
    googleEventId: string | null,
    googleHtmlLink: string | null,
    updatedAt: number,
  ): Promise<void> {
    const existing = this.events.get(id);
    if (!existing) return;
    this.events.set(id, {
      ...existing,
      googleEventId,
      googleHtmlLink,
      updatedAt,
    });
  }

  async cancelEvent(
    id: string,
    updatedAt: number,
  ): Promise<StoredCalendarEvent | null> {
    const existing = this.events.get(id);
    if (!existing || existing.status !== 'active') return null;
    const cancelled: StoredCalendarEvent = {
      ...existing,
      status: 'cancelled',
      updatedAt,
    };
    this.events.set(id, cancelled);
    return cloneEvent(cancelled);
  }

  async setAttendeeRsvp(
    eventId: string,
    email: string,
    status: AttendeeRsvpStatus,
    updatedAt: number,
  ): Promise<StoredCalendarEvent | null> {
    const existing = this.events.get(eventId);
    if (!existing || existing.status !== 'active') return null;
    if (!existing.attendees.includes(email)) return null;
    const updated: StoredCalendarEvent = {
      ...existing,
      attendeeStatuses: {
        ...(existing.attendeeStatuses ?? {}),
        [email]: status,
      },
      updatedAt,
    };
    this.events.set(eventId, updated);
    return cloneEvent(updated);
  }

  async getGoogleConnection(
    email: string,
  ): Promise<GoogleCalendarConnectionRecord | null> {
    const record = this.googleConnections.get(email);
    return record ? { ...record } : null;
  }

  async upsertGoogleConnection(
    record: GoogleCalendarConnectionRecord,
  ): Promise<void> {
    this.googleConnections.set(record.email, { ...record });
  }

  async updateGoogleSyncStatus(
    email: string,
    patch: {
      lastSyncedAt?: number | null;
      lastError?: string | null;
      updatedAt: number;
    },
  ): Promise<void> {
    const existing = this.googleConnections.get(email);
    if (!existing) return;
    this.googleConnections.set(email, {
      ...existing,
      ...(patch.lastSyncedAt !== undefined
        ? { lastSyncedAt: patch.lastSyncedAt }
        : {}),
      ...(patch.lastError !== undefined ? { lastError: patch.lastError } : {}),
      updatedAt: patch.updatedAt,
    });
  }

  async deleteGoogleConnection(email: string): Promise<void> {
    this.googleConnections.delete(email);
    this.googleEvents.delete(email);
  }

  async replaceGoogleEvents(
    email: string,
    events: GoogleCalendarEvent[],
    _updatedAt: number,
  ): Promise<void> {
    void _updatedAt;
    this.googleEvents.set(
      email,
      events.map((e) => ({ ...e })),
    );
  }

  async listGoogleEventsInRange(
    email: string,
    from: number,
    to: number,
  ): Promise<GoogleCalendarEvent[]> {
    const list = this.googleEvents.get(email) ?? [];
    return list
      .filter((event) =>
        intervalsOverlap(event.startsAt, event.endsAt, from, to),
      )
      .sort(
        (a, b) =>
          a.startsAt - b.startsAt ||
          a.googleEventId.localeCompare(b.googleEventId),
      )
      .map((e) => ({ ...e }));
  }
}
