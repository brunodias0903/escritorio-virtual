-- Mídia rica no chat (anexos com deduplicação SHA-256, reações, enquetes e mensagens fixadas)

ALTER TABLE chat_messages
  ADD COLUMN IF NOT EXISTS attachments text NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS reactions text NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS poll text,
  ADD COLUMN IF NOT EXISTS pinned_at bigint,
  ADD COLUMN IF NOT EXISTS pinned_by text;

CREATE INDEX IF NOT EXISTS idx_chat_messages_pinned
  ON chat_messages (channel, pinned_at DESC);

CREATE TABLE IF NOT EXISTS chat_attachments (
  id text PRIMARY KEY,
  server_id text NOT NULL DEFAULT 'default',
  channel_id text NOT NULL,
  message_id text,
  uploader_email text NOT NULL,
  kind text NOT NULL,
  name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL,
  original_size_bytes bigint NOT NULL DEFAULT 0,
  stored_size_bytes bigint NOT NULL DEFAULT 0,
  content_encoding text NOT NULL DEFAULT 'identity',
  sha256 text NOT NULL,
  storage_key text NOT NULL,
  width integer,
  height integer,
  duration_ms integer,
  waveform text,
  created_at bigint NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_chat_attachments_sha256
  ON chat_attachments (sha256);

CREATE INDEX IF NOT EXISTS idx_chat_attachments_channel
  ON chat_attachments (channel_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_chat_attachments_message
  ON chat_attachments (message_id);
