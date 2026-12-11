-- Reuniões recorrentes, modo remoto/presencial e chat persistido da reunião com retenção automática

ALTER TABLE calendar_events
  ADD COLUMN IF NOT EXISTS meeting_mode TEXT NOT NULL DEFAULT 'remote',
  ADD COLUMN IF NOT EXISTS in_person_location TEXT,
  ADD COLUMN IF NOT EXISTS recurrence JSONB;

CREATE TABLE IF NOT EXISTS calendar_meeting_messages (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES calendar_events(id) ON DELETE CASCADE,
  server_id TEXT NOT NULL DEFAULT 'default',
  author_email TEXT NOT NULL,
  author_name TEXT NOT NULL,
  text TEXT NOT NULL DEFAULT '',
  gif_url TEXT,
  gif_title TEXT,
  reactions JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_calendar_meeting_messages_event
  ON calendar_meeting_messages (event_id, created_at);

CREATE INDEX IF NOT EXISTS idx_calendar_meeting_messages_expires
  ON calendar_meeting_messages (expires_at);
