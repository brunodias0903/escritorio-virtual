-- RSVP dos convidados em reuniões do calendário e local em cache do Google Agenda

ALTER TABLE calendar_event_attendees
  ADD COLUMN IF NOT EXISTS rsvp_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS responded_at bigint;

ALTER TABLE google_calendar_events_cache
  ADD COLUMN IF NOT EXISTS location text NOT NULL DEFAULT '';
