import type {
  CalendarRepository,
  CreateEventRecord,
  GoogleCalendarConnectionRecord,
  SpaceBookingMutationResult,
  StoredCalendarEvent,
  UpdateEventRecord,
} from '../../../modules/calendar/calendar.repository.js';
import {
  CALENDAR_MAX_RANGE_MS,
  expandEventOccurrences,
  intervalsOverlap,
  type AttendeeRsvpStatus,
  type GoogleCalendarEvent,
  type MapId,
  type MeetingChatMessage,
} from '../../../shared/domain/index.js';

const cloneEvent = (event: StoredCalendarEvent): StoredCalendarEvent => ({
  ...event,
  meetingMode: event.meetingMode ?? 'remote',
  inPersonLocation: event.inPersonLocation ?? null,
  recurrence: event.recurrence
    ? { ...event.recurrence, byDay: [...event.recurrence.byDay] }
    : null,
  attendees: [...event.attendees],
  attendeeStatuses: { ...(event.attendeeStatuses ?? {}) },
});

const cloneMessage = (msg: MeetingChatMessage): MeetingChatMessage => ({
  ...msg,
  reactions: (msg.reactions ?? []).map((r) => ({
    emoji: r.emoji,
    users: [...r.users],
  })),
});

export class MemoryCalendarRepository implements CalendarRepository {
  private readonly events = new Map<string, StoredCalendarEvent>();
  private readonly googleConnections = new Map<
    string,
    GoogleCalendarConnectionRecord
  >();
  private readonly googleEvents = new Map<string, GoogleCalendarEvent[]>();
  private readonly meetingMessages = new Map<string, MeetingChatMessage[]>();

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
          (event.recurrence
            ? event.startsAt < to
            : intervalsOverlap(event.startsAt, event.endsAt, from, to)),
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
    const conflicts: StoredCalendarEvent[] = [];
    for (const event of this.events.values()) {
      if (
        event.status !== 'active' ||
        event.serverId !== serverId ||
        event.map !== map ||
        event.areaId !== areaId ||
        event.id === excludeEventId
      ) {
        continue;
      }
      const occs = expandEventOccurrences(event, from, to);
      if (occs.length > 0) {
        conflicts.push(
          cloneEvent({
            ...event,
            startsAt: occs[0]!.startsAt,
            endsAt: occs[0]!.endsAt,
          }),
        );
      }
    }
    return conflicts.sort((a, b) => a.startsAt - b.startsAt);
  }

  private async findBookingConflicts(
    serverId: string,
    map: MapId,
    areaId: string,
    candidate: {
      id: string;
      startsAt: number;
      endsAt: number;
      recurrence?: StoredCalendarEvent['recurrence'];
    },
    excludeEventId?: string,
  ): Promise<StoredCalendarEvent[]> {
    if (!candidate.recurrence) {
      return this.listSpaceConflicts(
        serverId,
        map,
        areaId,
        candidate.startsAt,
        candidate.endsAt,
        excludeEventId,
      );
    }
    const horizonEnd = Math.min(
      candidate.startsAt + CALENDAR_MAX_RANGE_MS,
      candidate.recurrence.until ?? candidate.startsAt + CALENDAR_MAX_RANGE_MS,
    );
    const occurrences = expandEventOccurrences(
      candidate,
      candidate.startsAt,
      horizonEnd + (candidate.endsAt - candidate.startsAt),
    );
    for (const occ of occurrences) {
      const conflicts = await this.listSpaceConflicts(
        serverId,
        map,
        areaId,
        occ.startsAt,
        occ.endsAt,
        excludeEventId,
      );
      if (conflicts.length > 0) return conflicts;
    }
    return [];
  }

  async createEventAtomic(
    record: CreateEventRecord,
  ): Promise<SpaceBookingMutationResult> {
    if (record.map && record.areaId) {
      const conflicts = await this.findBookingConflicts(
        record.serverId,
        record.map,
        record.areaId,
        record,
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
      meetingMode: record.meetingMode ?? 'remote',
      inPersonLocation: record.inPersonLocation ?? null,
      recurrence: record.recurrence ?? null,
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
      const conflicts = await this.findBookingConflicts(
        existing.serverId,
        patch.map,
        patch.areaId,
        {
          id,
          startsAt: patch.startsAt,
          endsAt: patch.endsAt,
          recurrence: patch.recurrence,
        },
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
      meetingMode: patch.meetingMode,
      inPersonLocation: patch.inPersonLocation,
      recurrence: patch.recurrence,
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

  async listMeetingMessages(
    eventId: string,
    nowMs: number,
  ): Promise<MeetingChatMessage[]> {
    const list = (this.meetingMessages.get(eventId) ?? []).filter(
      (m) => m.expiresAt > nowMs,
    );
    this.meetingMessages.set(eventId, list);
    return list
      .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
      .map(cloneMessage);
  }

  async appendMeetingMessage(message: MeetingChatMessage): Promise<void> {
    const list = this.meetingMessages.get(message.eventId) ?? [];
    list.push(cloneMessage(message));
    this.meetingMessages.set(message.eventId, list);
  }

  async toggleMeetingMessageReaction(
    eventId: string,
    messageId: string,
    emoji: string,
    email: string,
    nowMs: number,
  ): Promise<MeetingChatMessage | null> {
    const list = this.meetingMessages.get(eventId) ?? [];
    const target = list.find((m) => m.id === messageId && m.expiresAt > nowMs);
    if (!target) return null;
    const reactions = (target.reactions ?? []).map((r) => ({
      emoji: r.emoji,
      users: [...r.users],
    }));
    const existing = reactions.find((r) => r.emoji === emoji);
    if (existing) {
      if (existing.users.includes(email)) {
        existing.users = existing.users.filter((u) => u !== email);
      } else {
        existing.users.push(email);
      }
    } else {
      reactions.push({ emoji, users: [email] });
    }
    target.reactions = reactions.filter((r) => r.users.length > 0);
    return cloneMessage(target);
  }

  async pruneExpiredMeetingMessages(nowMs: number): Promise<number> {
    let removed = 0;
    for (const [eventId, list] of this.meetingMessages) {
      const kept = list.filter((m) => m.expiresAt > nowMs);
      removed += list.length - kept.length;
      if (kept.length === 0) this.meetingMessages.delete(eventId);
      else this.meetingMessages.set(eventId, kept);
    }
    return removed;
  }
}
