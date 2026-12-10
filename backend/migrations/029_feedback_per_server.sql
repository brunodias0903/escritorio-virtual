ALTER TABLE feedback_items
  ADD COLUMN IF NOT EXISTS server_id text NOT NULL DEFAULT 'default';

CREATE INDEX IF NOT EXISTS idx_feedback_items_server_id
  ON feedback_items (server_id, updated_at DESC);

UPDATE feedback_items
SET server_id = COALESCE(
  (SELECT id FROM servers WHERE name ILIKE '%Smart Line Balance%' LIMIT 1),
  'default'
);
