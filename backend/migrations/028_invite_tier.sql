ALTER TABLE server_email_invites
  ADD COLUMN IF NOT EXISTS tier text NOT NULL DEFAULT 'member';

ALTER TABLE server_invites
  ADD COLUMN IF NOT EXISTS tier text NOT NULL DEFAULT 'member';
