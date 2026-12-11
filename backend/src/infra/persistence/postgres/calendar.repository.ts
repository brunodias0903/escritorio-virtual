import type {
  CalendarRepository,
  CreateEventRecord,
  GoogleCalendarConnectionRecord,
  SpaceBookingMutationResult,
  StoredCalendarEvent,
  UpdateEventRecord,
} from '../../../modules/calendar/calendar.repository.js';
import type {
  AttendeeRsvpStatus,
  GoogleCalendarEvent,
  MapId,
} from '../../../shared/domain/index.js';
import type { SqlClient } from '../../database/sql-client.js';

type PoolLike = SqlClient & {
  connect?: () => Promise<SqlClient & { release: () => void }>;
};

const toInt = (value: unknown): number =>
  typeof value === 'number' ? value : Number(value ?? 0);

const toNullableInt = (value: unknown): number | null =>
  value === null || value === undefined ? null : toInt(value);

const hashLockKey = (raw: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h | 0;
};

const toRsvpStatus = (value: unknown): AttendeeRsvpStatus => {
  if (value === 'accepted' || value === 'maybe' || value === 'declined') {
    return value;
  }
  return 'pending';
};

const rowToEvent = (
  row: Record<string, unknown>,
  attendees: string[],
  attendeeStatuses: Record<string, AttendeeRsvpStatus> = {},
): StoredCalendarEvent => ({
  id: String(row.id),
  serverId: String(row.server_id),
  title: String(row.title),
  description: String(row.description ?? ''),
  startsAt: toInt(row.starts_at),
  endsAt: toInt(row.ends_at),
  map: (row.map_id as MapId | null) ?? null,
  areaId: row.area_id ? String(row.area_id) : null,
  organizerEmail: String(row.organizer_email),
  attendees,
  attendeeStatuses,
  googleEventId: row.google_event_id ? String(row.google_event_id) : null,
  googleHtmlLink: row.google_html_link ? String(row.google_html_link) : null,
  status: row.status === 'cancelled' ? 'cancelled' : 'active',
  createdAt: toInt(row.created_at),
  updatedAt: toInt(row.updated_at),
});

export class PgCalendarRepository implements CalendarRepository {
  private readonly db: PoolLike;
  private readonly spaceLocks = new Map<string, Promise<void>>();

  constructor(db: PoolLike) {
    this.db = db;
  }

  /** Serializa reservas concorrentes do mesmo espaço no processo e, no Postgres real, via transaction + advisory lock. */
  private async withSpaceLock<T>(
    lockKey: string | null,
    fn: (client: SqlClient) => Promise<T>,
  ): Promise<T> {
    const run = async (): Promise<T> => {
      if (!this.db.connect) {
        return fn(this.db);
      }
      const client = await this.db.connect();
      try {
        await client.query('BEGIN');
        if (lockKey) {
          try {
            await client.query('SELECT pg_advisory_xact_lock($1)', [
              hashLockKey(lockKey),
            ]);
          } catch {
            // pg-mem não implementa pg_advisory_xact_lock; o lock em processo garante atomicidade nos testes.
          }
        }
        const result = await fn(client);
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    };

    if (!lockKey) return run();
    const prev = this.spaceLocks.get(lockKey) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = prev.then(() => next);
    this.spaceLocks.set(lockKey, chained);
    await prev;
    try {
      return await run();
    } finally {
      release();
      if (this.spaceLocks.get(lockKey) === chained) {
        this.spaceLocks.delete(lockKey);
      }
    }
  }

  private async loadAttendeesMap(
    client: SqlClient,
    eventIds: string[],
  ): Promise<
    Map<
      string,
      { emails: string[]; statuses: Record<string, AttendeeRsvpStatus> }
    >
  > {
    const map = new Map<
      string,
      { emails: string[]; statuses: Record<string, AttendeeRsvpStatus> }
    >();
    if (eventIds.length === 0) return map;
    const placeholders = eventIds.map((_, i) => `$${i + 1}`).join(', ');
    const { rows } = await client.query(
      `SELECT event_id, email, rsvp_status
       FROM calendar_event_attendees
       WHERE event_id IN (${placeholders})
       ORDER BY email ASC`,
      eventIds,
    );
    for (const row of rows) {
      const id = String(row.event_id);
      const email = String(row.email);
      const entry = map.get(id) ?? { emails: [], statuses: {} };
      entry.emails.push(email);
      entry.statuses[email] = toRsvpStatus(row.rsvp_status);
      map.set(id, entry);
    }
    return map;
  }

  private async hydrateRows(
    client: SqlClient,
    rows: Record<string, unknown>[],
  ): Promise<StoredCalendarEvent[]> {
    const ids = rows.map((r) => String(r.id));
    const attendeesMap = await this.loadAttendeesMap(client, ids);
    return rows.map((row) => {
      const entry = attendeesMap.get(String(row.id));
      return rowToEvent(row, entry?.emails ?? [], entry?.statuses ?? {});
    });
  }

  private async querySpaceConflicts(
    client: SqlClient,
    serverId: string,
    map: MapId,
    areaId: string,
    from: number,
    to: number,
    excludeEventId?: string,
  ): Promise<StoredCalendarEvent[]> {
    const params: unknown[] = [serverId, map, areaId, to, from];
    let excludeClause = '';
    if (excludeEventId) {
      params.push(excludeEventId);
      excludeClause = ` AND id <> $${params.length}`;
    }
    const { rows } = await client.query(
      `SELECT *
       FROM calendar_events
       WHERE server_id = $1
         AND map_id = $2
         AND area_id = $3
         AND status = 'active'
         AND starts_at < $4
         AND ends_at > $5${excludeClause}
       ORDER BY starts_at ASC`,
      params,
    );
    return this.hydrateRows(client, rows);
  }

  async listEventsInRange(
    serverId: string,
    from: number,
    to: number,
  ): Promise<StoredCalendarEvent[]> {
    const { rows } = await this.db.query(
      `SELECT *
       FROM calendar_events
       WHERE server_id = $1
         AND status = 'active'
         AND starts_at < $2
         AND ends_at > $3
       ORDER BY starts_at ASC, id ASC`,
      [serverId, to, from],
    );
    return this.hydrateRows(this.db, rows);
  }

  async getEvent(id: string): Promise<StoredCalendarEvent | null> {
    const { rows } = await this.db.query(
      'SELECT * FROM calendar_events WHERE id = $1',
      [id],
    );
    if (rows.length === 0) return null;
    const hydrated = await this.hydrateRows(this.db, rows);
    return hydrated[0] ?? null;
  }

  async listSpaceConflicts(
    serverId: string,
    map: MapId,
    areaId: string,
    from: number,
    to: number,
    excludeEventId?: string,
  ): Promise<StoredCalendarEvent[]> {
    return this.querySpaceConflicts(
      this.db,
      serverId,
      map,
      areaId,
      from,
      to,
      excludeEventId,
    );
  }

  async createEventAtomic(
    record: CreateEventRecord,
  ): Promise<SpaceBookingMutationResult> {
    const lockKey =
      record.map && record.areaId
        ? `${record.serverId}:${record.map}:${record.areaId}`
        : null;
    return this.withSpaceLock(lockKey, async (client) => {
      if (record.map && record.areaId) {
        const conflicts = await this.querySpaceConflicts(
          client,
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
      await client.query(
        `INSERT INTO calendar_events (
           id, server_id, title, description, starts_at, ends_at,
           map_id, area_id, organizer_email, google_event_id, google_html_link,
           status, created_at, updated_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'active', $12, $13)`,
        [
          record.id,
          record.serverId,
          record.title,
          record.description,
          record.startsAt,
          record.endsAt,
          record.map,
          record.areaId,
          record.organizerEmail,
          record.googleEventId ?? null,
          record.googleHtmlLink ?? null,
          record.createdAt,
          record.updatedAt,
        ],
      );
      const initialStatuses: Record<string, AttendeeRsvpStatus> = {};
      for (const email of record.attendees) {
        const status = record.attendeeStatuses?.[email] ?? 'pending';
        initialStatuses[email] = status;
        await client.query(
          `INSERT INTO calendar_event_attendees (event_id, email, rsvp_status)
           VALUES ($1, $2, $3)
           ON CONFLICT (event_id, email) DO NOTHING`,
          [record.id, email, status],
        );
      }
      return {
        ok: true,
        event: {
          ...record,
          attendees: [...record.attendees],
          attendeeStatuses: initialStatuses,
          googleEventId: record.googleEventId ?? null,
          googleHtmlLink: record.googleHtmlLink ?? null,
          status: 'active',
        },
      };
    });
  }

  async updateEventAtomic(
    id: string,
    patch: UpdateEventRecord,
  ): Promise<SpaceBookingMutationResult> {
    const current = await this.getEvent(id);
    if (!current || current.status !== 'active') {
      return { ok: false, reason: 'not_found' };
    }
    const lockKey =
      patch.map && patch.areaId
        ? `${current.serverId}:${patch.map}:${patch.areaId}`
        : null;
    return this.withSpaceLock(lockKey, async (client) => {
      const { rows } = await client.query(
        `SELECT * FROM calendar_events WHERE id = $1 AND status = 'active'`,
        [id],
      );
      const existingRow = rows[0];
      if (!existingRow) return { ok: false, reason: 'not_found' };
      const serverId = String(existingRow.server_id);
      if (patch.map && patch.areaId) {
        const conflicts = await this.querySpaceConflicts(
          client,
          serverId,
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
      await client.query(
        `UPDATE calendar_events
         SET title = $2,
             description = $3,
             starts_at = $4,
             ends_at = $5,
             map_id = $6,
             area_id = $7,
             updated_at = $8
         WHERE id = $1`,
        [
          id,
          patch.title,
          patch.description,
          patch.startsAt,
          patch.endsAt,
          patch.map,
          patch.areaId,
          patch.updatedAt,
        ],
      );
      const existingAttendees = await this.loadAttendeesMap(client, [id]);
      const prevStatuses = existingAttendees.get(id)?.statuses ?? {};
      const nextSet = new Set(patch.attendees);
      for (const oldEmail of Object.keys(prevStatuses)) {
        if (!nextSet.has(oldEmail)) {
          await client.query(
            'DELETE FROM calendar_event_attendees WHERE event_id = $1 AND email = $2',
            [id, oldEmail],
          );
        }
      }
      const nextStatuses: Record<string, AttendeeRsvpStatus> = {};
      for (const email of patch.attendees) {
        const status = prevStatuses[email] ?? 'pending';
        nextStatuses[email] = status;
        await client.query(
          `INSERT INTO calendar_event_attendees (event_id, email, rsvp_status)
           VALUES ($1, $2, $3)
           ON CONFLICT (event_id, email) DO NOTHING`,
          [id, email, status],
        );
      }
      return {
        ok: true,
        event: {
          ...rowToEvent(existingRow, [...patch.attendees], nextStatuses),
          title: patch.title,
          description: patch.description,
          startsAt: patch.startsAt,
          endsAt: patch.endsAt,
          map: patch.map,
          areaId: patch.areaId,
          updatedAt: patch.updatedAt,
        },
      };
    });
  }

  async setGoogleLink(
    id: string,
    googleEventId: string | null,
    googleHtmlLink: string | null,
    updatedAt: number,
  ): Promise<void> {
    await this.db.query(
      `UPDATE calendar_events
       SET google_event_id = $2, google_html_link = $3, updated_at = $4
       WHERE id = $1`,
      [id, googleEventId, googleHtmlLink, updatedAt],
    );
  }

  async cancelEvent(
    id: string,
    updatedAt: number,
  ): Promise<StoredCalendarEvent | null> {
    const existing = await this.getEvent(id);
    if (!existing || existing.status !== 'active') return null;
    await this.db.query(
      `UPDATE calendar_events
       SET status = 'cancelled', updated_at = $2
       WHERE id = $1`,
      [id, updatedAt],
    );
    return { ...existing, status: 'cancelled', updatedAt };
  }

  async setAttendeeRsvp(
    eventId: string,
    email: string,
    status: AttendeeRsvpStatus,
    updatedAt: number,
  ): Promise<StoredCalendarEvent | null> {
    const existing = await this.getEvent(eventId);
    if (!existing || existing.status !== 'active') return null;
    if (!existing.attendees.includes(email)) return null;
    await this.db.query(
      `UPDATE calendar_event_attendees
       SET rsvp_status = $3, responded_at = $4
       WHERE event_id = $1 AND email = $2`,
      [eventId, email, status, updatedAt],
    );
    await this.db.query(
      `UPDATE calendar_events SET updated_at = $2 WHERE id = $1`,
      [eventId, updatedAt],
    );
    return {
      ...existing,
      attendeeStatuses: {
        ...(existing.attendeeStatuses ?? {}),
        [email]: status,
      },
      updatedAt,
    };
  }

  async getGoogleConnection(
    email: string,
  ): Promise<GoogleCalendarConnectionRecord | null> {
    const { rows } = await this.db.query(
      'SELECT * FROM google_calendar_connections WHERE email = $1',
      [email],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      email: String(row.email),
      googleEmail: String(row.google_email),
      accessTokenEnc: String(row.access_token_enc),
      refreshTokenEnc: String(row.refresh_token_enc),
      expiresAt: toInt(row.expires_at),
      scope: String(row.scope ?? ''),
      lastSyncedAt: toNullableInt(row.last_synced_at),
      lastError: row.last_error ? String(row.last_error) : null,
      updatedAt: toInt(row.updated_at),
    };
  }

  async upsertGoogleConnection(
    record: GoogleCalendarConnectionRecord,
  ): Promise<void> {
    await this.db.query(
      `INSERT INTO google_calendar_connections (
         email, google_email, access_token_enc, refresh_token_enc,
         expires_at, scope, last_synced_at, last_error, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (email) DO UPDATE SET
         google_email = EXCLUDED.google_email,
         access_token_enc = EXCLUDED.access_token_enc,
         refresh_token_enc = EXCLUDED.refresh_token_enc,
         expires_at = EXCLUDED.expires_at,
         scope = EXCLUDED.scope,
         last_synced_at = EXCLUDED.last_synced_at,
         last_error = EXCLUDED.last_error,
         updated_at = EXCLUDED.updated_at`,
      [
        record.email,
        record.googleEmail,
        record.accessTokenEnc,
        record.refreshTokenEnc,
        record.expiresAt,
        record.scope,
        record.lastSyncedAt,
        record.lastError,
        record.updatedAt,
      ],
    );
  }

  async updateGoogleSyncStatus(
    email: string,
    patch: {
      lastSyncedAt?: number | null;
      lastError?: string | null;
      updatedAt: number;
    },
  ): Promise<void> {
    const current = await this.getGoogleConnection(email);
    if (!current) return;
    await this.db.query(
      `UPDATE google_calendar_connections
       SET last_synced_at = $2, last_error = $3, updated_at = $4
       WHERE email = $1`,
      [
        email,
        patch.lastSyncedAt !== undefined
          ? patch.lastSyncedAt
          : current.lastSyncedAt,
        patch.lastError !== undefined ? patch.lastError : current.lastError,
        patch.updatedAt,
      ],
    );
  }

  async deleteGoogleConnection(email: string): Promise<void> {
    await this.db.query(
      'DELETE FROM google_calendar_events_cache WHERE email = $1',
      [email],
    );
    await this.db.query(
      'DELETE FROM google_calendar_connections WHERE email = $1',
      [email],
    );
  }

  async replaceGoogleEvents(
    email: string,
    events: GoogleCalendarEvent[],
    updatedAt: number,
  ): Promise<void> {
    await this.withSpaceLock(null, async (client) => {
      await client.query(
        'DELETE FROM google_calendar_events_cache WHERE email = $1',
        [email],
      );
      for (const event of events) {
        await client.query(
          `INSERT INTO google_calendar_events_cache (
             email, google_event_id, title, description, location, starts_at, ends_at,
             all_day, meet_link, html_link, response_status, updated_at
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
          [
            email,
            event.googleEventId,
            event.title,
            event.description,
            event.location ?? '',
            event.startsAt,
            event.endsAt,
            event.allDay,
            event.meetLink,
            event.htmlLink,
            event.responseStatus,
            updatedAt,
          ],
        );
      }
    });
  }

  async listGoogleEventsInRange(
    email: string,
    from: number,
    to: number,
  ): Promise<GoogleCalendarEvent[]> {
    const { rows } = await this.db.query(
      `SELECT *
       FROM google_calendar_events_cache
       WHERE email = $1
         AND starts_at < $2
         AND ends_at > $3
       ORDER BY starts_at ASC, google_event_id ASC`,
      [email, to, from],
    );
    return rows.map((row) => ({
      googleEventId: String(row.google_event_id),
      title: String(row.title),
      description: String(row.description ?? ''),
      location: String(row.location ?? ''),
      startsAt: toInt(row.starts_at),
      endsAt: toInt(row.ends_at),
      allDay: Boolean(row.all_day),
      meetLink: row.meet_link ? String(row.meet_link) : null,
      htmlLink: row.html_link ? String(row.html_link) : null,
      responseStatus: String(row.response_status ?? 'accepted'),
    }));
  }
}
