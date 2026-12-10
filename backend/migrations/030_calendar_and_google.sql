-- Calendário em tempo real por servidor, reserva de salas/mesas e vínculo Google Agenda

CREATE TABLE IF NOT EXISTS calendar_events (
  id text PRIMARY KEY,
  server_id text NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  starts_at bigint NOT NULL,
  ends_at bigint NOT NULL,
  map_id text,
  area_id text,
  organizer_email text NOT NULL,
  google_event_id text,
  google_html_link text,
  status text NOT NULL DEFAULT 'active',
  created_at bigint NOT NULL DEFAULT 0,
  updated_at bigint NOT NULL DEFAULT 0,
  CHECK (ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_calendar_events_server_range
  ON calendar_events (server_id, status, starts_at, ends_at);

CREATE INDEX IF NOT EXISTS idx_calendar_events_space_range
  ON calendar_events (server_id, map_id, area_id, status, starts_at, ends_at);

CREATE TABLE IF NOT EXISTS calendar_event_attendees (
  event_id text NOT NULL REFERENCES calendar_events(id) ON DELETE CASCADE,
  email text NOT NULL,
  PRIMARY KEY (event_id, email)
);

CREATE INDEX IF NOT EXISTS idx_calendar_event_attendees_email
  ON calendar_event_attendees (email);

CREATE TABLE IF NOT EXISTS google_calendar_connections (
  email text PRIMARY KEY,
  google_email text NOT NULL,
  access_token_enc text NOT NULL,
  refresh_token_enc text NOT NULL,
  expires_at bigint NOT NULL,
  scope text NOT NULL DEFAULT '',
  last_synced_at bigint,
  last_error text,
  updated_at bigint NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS google_calendar_events_cache (
  email text NOT NULL REFERENCES google_calendar_connections(email) ON DELETE CASCADE,
  google_event_id text NOT NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  starts_at bigint NOT NULL,
  ends_at bigint NOT NULL,
  all_day boolean NOT NULL DEFAULT false,
  meet_link text,
  html_link text,
  response_status text NOT NULL DEFAULT 'accepted',
  updated_at bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (email, google_event_id)
);

CREATE INDEX IF NOT EXISTS idx_google_calendar_events_cache_range
  ON google_calendar_events_cache (email, starts_at, ends_at);
