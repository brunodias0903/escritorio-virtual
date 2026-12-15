-- Assinaturas Push por conta e dispositivo
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id text PRIMARY KEY,
  user_email text NOT NULL,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  notify_mode text NOT NULL DEFAULT 'all'
    CHECK (notify_mode IN ('all', 'mentions_and_dms', 'mentions_only', 'dms_only', 'muted')),
  is_visible boolean NOT NULL DEFAULT false,
  last_active_at bigint NOT NULL DEFAULT 0,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_email
  ON push_subscriptions (user_email);
