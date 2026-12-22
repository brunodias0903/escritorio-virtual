import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type {
  NewPushSubscription,
  PushNotifyMode,
  PushSubscription,
  PushSubscriptionRepository,
} from '../../../modules/notifications/push.repository.js';

type Row = {
  id: string;
  user_email: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  notify_mode: PushNotifyMode;
  is_visible: boolean;
  last_active_at: string | number;
  created_at: string | number;
  updated_at: string | number;
};

const fromRow = (row: Row): PushSubscription => ({
  id: row.id,
  userEmail: row.user_email,
  endpoint: row.endpoint,
  p256dh: row.p256dh,
  auth: row.auth,
  notifyMode: row.notify_mode,
  visible: row.is_visible,
  lastActiveAt: Number(row.last_active_at),
  createdAt: Number(row.created_at),
  updatedAt: Number(row.updated_at),
});

export class PgPushSubscriptionRepository implements PushSubscriptionRepository {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async upsert(input: NewPushSubscription): Promise<PushSubscription> {
    const result = await this.pool.query<Row>(
      `INSERT INTO push_subscriptions
         (id, user_email, endpoint, p256dh, auth, notify_mode, is_visible, last_active_at, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)
       ON CONFLICT (endpoint) DO UPDATE SET
         user_email = EXCLUDED.user_email,
         p256dh = EXCLUDED.p256dh,
         auth = EXCLUDED.auth,
         notify_mode = EXCLUDED.notify_mode,
         last_active_at = EXCLUDED.last_active_at,
         updated_at = EXCLUDED.updated_at
       WHERE push_subscriptions.user_email = EXCLUDED.user_email
       RETURNING id, user_email, endpoint, p256dh, auth, notify_mode, is_visible, last_active_at, created_at, updated_at`,
      [
        randomUUID(),
        input.userEmail.toLowerCase(),
        input.endpoint,
        input.p256dh,
        input.auth,
        input.notifyMode,
        input.visible,
        input.lastActiveAt,
        input.updatedAt,
      ],
    );
    const row = result.rows[0];
    if (!row) throw new Error('push_endpoint_owned');
    return fromRow(row);
  }

  async listForUsers(emails: readonly string[]): Promise<PushSubscription[]> {
    if (emails.length === 0) return [];
    const result = await this.pool.query<Row>(
      `SELECT id, user_email, endpoint, p256dh, auth, notify_mode, is_visible, last_active_at, created_at, updated_at
       FROM push_subscriptions WHERE user_email = ANY($1::text[])`,
      [emails.map((email) => email.toLowerCase())],
    );
    return result.rows.map(fromRow);
  }

  async updatePresence(
    userEmail: string,
    endpoint: string,
    visible: boolean,
    at: number,
  ): Promise<boolean> {
    const result = await this.pool.query(
      `UPDATE push_subscriptions
       SET is_visible = $3, last_active_at = $4, updated_at = $4
       WHERE user_email = $1 AND endpoint = $2`,
      [userEmail.toLowerCase(), endpoint, visible, at],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async remove(userEmail: string, endpoint: string): Promise<boolean> {
    const result = await this.pool.query(
      'DELETE FROM push_subscriptions WHERE user_email = $1 AND endpoint = $2',
      [userEmail.toLowerCase(), endpoint],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async removeByEndpoint(endpoint: string): Promise<void> {
    await this.pool.query(
      'DELETE FROM push_subscriptions WHERE endpoint = $1',
      [endpoint],
    );
  }
}
