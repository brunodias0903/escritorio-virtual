import type { GoogleCalendarEvent } from '../../shared/domain/index.js';

export type GoogleCalendarConfig = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  encryptionKey?: string;
};

export type GoogleTokenExchange = {
  accessToken: string;
  refreshToken: string | null;
  expiresInSec: number;
  scope: string;
};

export type GoogleMirrorPayload = {
  title: string;
  description: string;
  startsAt: number;
  endsAt: number;
  location: string | null;
  attendees: string[];
  recurrence?: string[];
};

export type GoogleCreatedEvent = {
  id: string;
  htmlLink: string | null;
};

export type GoogleUserProfile = {
  email: string;
  name: string;
  givenName: string;
  familyName: string;
  /** Domínio Google Workspace (hosted domain), quando a conta pertence a uma organização. */
  hd: string | null;
};

export interface GoogleCalendarClient {
  buildAuthUrl(state: string, options?: { loginHint?: string }): string;
  exchangeCode(code: string): Promise<GoogleTokenExchange>;
  refreshAccessToken(refreshToken: string): Promise<GoogleTokenExchange>;
  fetchUserEmail(accessToken: string): Promise<string>;
  fetchUserProfile?(accessToken: string): Promise<GoogleUserProfile>;
  listEvents(
    accessToken: string,
    timeMin: number,
    timeMax: number,
  ): Promise<GoogleCalendarEvent[]>;
  createEvent(
    accessToken: string,
    payload: GoogleMirrorPayload,
  ): Promise<GoogleCreatedEvent>;
  updateEvent(
    accessToken: string,
    googleEventId: string,
    payload: GoogleMirrorPayload,
  ): Promise<GoogleCreatedEvent>;
  deleteEvent(accessToken: string, googleEventId: string): Promise<void>;
  revokeToken(token: string): Promise<void>;
}

export const GOOGLE_CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
].join(' ');

const GOOGLE_TIMEOUT_MS = 8_000;
const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke';
const GOOGLE_USERINFO_ENDPOINT =
  'https://www.googleapis.com/oauth2/v2/userinfo';
const GOOGLE_CALENDAR_BASE =
  'https://www.googleapis.com/calendar/v3/calendars/primary/events';

type RawGoogleEvent = {
  id?: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  hangoutLink?: string;
  conferenceData?: {
    entryPoints?: Array<{ entryPointType?: string; uri?: string }>;
  };
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  attendees?: Array<{ self?: boolean; responseStatus?: string }>;
};

const parseGoogleTimestamp = (
  part: { dateTime?: string; date?: string } | undefined,
): { ts: number; allDay: boolean } | null => {
  if (!part) return null;
  if (part.dateTime) {
    const parsed = Date.parse(part.dateTime);
    return Number.isFinite(parsed) ? { ts: parsed, allDay: false } : null;
  }
  if (part.date) {
    const parsed = Date.parse(`${part.date}T00:00:00Z`);
    return Number.isFinite(parsed) ? { ts: parsed, allDay: true } : null;
  }
  return null;
};

const extractMeetLink = (raw: RawGoogleEvent): string | null => {
  if (raw.hangoutLink) return raw.hangoutLink;
  const videoEntry = raw.conferenceData?.entryPoints?.find(
    (entry) => entry.entryPointType === 'video' && entry.uri,
  );
  return videoEntry?.uri ?? null;
};

export const mapRawGoogleEvent = (
  raw: RawGoogleEvent,
): GoogleCalendarEvent | null => {
  if (!raw.id || raw.status === 'cancelled') return null;
  const start = parseGoogleTimestamp(raw.start);
  const end = parseGoogleTimestamp(raw.end);
  if (!start || !end || end.ts <= start.ts) return null;
  const selfAttendee = raw.attendees?.find((a) => a.self);
  const location = (raw.location ?? '').trim().slice(0, 300);
  return {
    googleEventId: raw.id,
    title: raw.summary?.trim() || '(Sem título)',
    description: (raw.description ?? '').slice(0, 2000),
    ...(location ? { location } : {}),
    startsAt: start.ts,
    endsAt: end.ts,
    allDay: start.allDay,
    meetLink: extractMeetLink(raw),
    htmlLink: raw.htmlLink ?? null,
    responseStatus: selfAttendee?.responseStatus ?? 'accepted',
  };
};

/**
 * Cliente REST para Google Calendar API v3 usando `fetch` nativo com timeout rígido (8s).
 * Isola falhas de rede/latência para nunca impactar o servidor principal.
 */
export class HttpGoogleCalendarClient implements GoogleCalendarClient {
  private readonly config: GoogleCalendarConfig;
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;

  constructor(
    config: GoogleCalendarConfig,
    options: { fetchFn?: typeof fetch; timeoutMs?: number } = {},
  ) {
    this.config = config;
    this.fetchFn = options.fetchFn ?? globalThis.fetch;
    this.timeoutMs = options.timeoutMs ?? GOOGLE_TIMEOUT_MS;
  }

  private async request(url: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await this.fetchFn(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  buildAuthUrl(state: string, options?: { loginHint?: string }): string {
    const params = new URLSearchParams({
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      response_type: 'code',
      scope: GOOGLE_CALENDAR_SCOPES,
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true',
      state,
    });
    const loginHint = options?.loginHint?.trim();
    if (loginHint) {
      params.set('login_hint', loginHint);
    }
    return `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`;
  }

  async exchangeCode(code: string): Promise<GoogleTokenExchange> {
    const body = new URLSearchParams({
      code,
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
      redirect_uri: this.config.redirectUri,
      grant_type: 'authorization_code',
    });
    const res = await this.request(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!res.ok) {
      throw new Error(`google_token_exchange_${res.status}`);
    }
    const data = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
    };
    if (!data.access_token) throw new Error('google_missing_access_token');
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? null,
      expiresInSec: Number(data.expires_in ?? 3600),
      scope: data.scope ?? GOOGLE_CALENDAR_SCOPES,
    };
  }

  async refreshAccessToken(refreshToken: string): Promise<GoogleTokenExchange> {
    const body = new URLSearchParams({
      refresh_token: refreshToken,
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
      grant_type: 'refresh_token',
    });
    const res = await this.request(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!res.ok) {
      throw new Error(`google_token_refresh_${res.status}`);
    }
    const data = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
    };
    if (!data.access_token) throw new Error('google_missing_access_token');
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? refreshToken,
      expiresInSec: Number(data.expires_in ?? 3600),
      scope: data.scope ?? GOOGLE_CALENDAR_SCOPES,
    };
  }

  async fetchUserProfile(accessToken: string): Promise<GoogleUserProfile> {
    const res = await this.request(GOOGLE_USERINFO_ENDPOINT, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      throw new Error(`google_userinfo_${res.status}`);
    }
    const data = (await res.json()) as {
      email?: string;
      name?: string;
      given_name?: string;
      family_name?: string;
      hd?: string;
    };
    if (!data.email) throw new Error('google_missing_email');
    return {
      email: data.email.trim().toLowerCase(),
      name: (data.name ?? '').trim(),
      givenName: (data.given_name ?? '').trim(),
      familyName: (data.family_name ?? '').trim(),
      hd: data.hd?.trim().toLowerCase() || null,
    };
  }

  async fetchUserEmail(accessToken: string): Promise<string> {
    const profile = await this.fetchUserProfile(accessToken);
    return profile.email;
  }

  async listEvents(
    accessToken: string,
    timeMin: number,
    timeMax: number,
  ): Promise<GoogleCalendarEvent[]> {
    const params = new URLSearchParams({
      singleEvents: 'true',
      orderBy: 'startTime',
      maxResults: '250',
      timeMin: new Date(timeMin).toISOString(),
      timeMax: new Date(timeMax).toISOString(),
    });
    const res = await this.request(
      `${GOOGLE_CALENDAR_BASE}?${params.toString()}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );
    if (!res.ok) {
      throw new Error(`google_list_events_${res.status}`);
    }
    const data = (await res.json()) as { items?: RawGoogleEvent[] };
    const mapped: GoogleCalendarEvent[] = [];
    for (const item of data.items ?? []) {
      const parsed = mapRawGoogleEvent(item);
      if (parsed) mapped.push(parsed);
    }
    return mapped;
  }

  async createEvent(
    accessToken: string,
    payload: GoogleMirrorPayload,
  ): Promise<GoogleCreatedEvent> {
    const res = await this.request(`${GOOGLE_CALENDAR_BASE}?sendUpdates=all`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        summary: payload.title,
        description: payload.description,
        ...(payload.location ? { location: payload.location } : {}),
        start: { dateTime: new Date(payload.startsAt).toISOString() },
        end: { dateTime: new Date(payload.endsAt).toISOString() },
        ...(payload.recurrence && payload.recurrence.length > 0
          ? { recurrence: payload.recurrence }
          : {}),
        attendees: payload.attendees.map((email) => ({ email })),
      }),
    });
    if (!res.ok) {
      throw new Error(`google_create_event_${res.status}`);
    }
    const data = (await res.json()) as { id?: string; htmlLink?: string };
    if (!data.id) throw new Error('google_missing_event_id');
    return { id: data.id, htmlLink: data.htmlLink ?? null };
  }

  async updateEvent(
    accessToken: string,
    googleEventId: string,
    payload: GoogleMirrorPayload,
  ): Promise<GoogleCreatedEvent> {
    const res = await this.request(
      `${GOOGLE_CALENDAR_BASE}/${encodeURIComponent(googleEventId)}?sendUpdates=all`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          summary: payload.title,
          description: payload.description,
          location: payload.location ?? '',
          start: { dateTime: new Date(payload.startsAt).toISOString() },
          end: { dateTime: new Date(payload.endsAt).toISOString() },
          ...(payload.recurrence ? { recurrence: payload.recurrence } : {}),
          attendees: payload.attendees.map((email) => ({ email })),
        }),
      },
    );
    if (!res.ok) {
      throw new Error(`google_update_event_${res.status}`);
    }
    const data = (await res.json()) as { id?: string; htmlLink?: string };
    return { id: data.id ?? googleEventId, htmlLink: data.htmlLink ?? null };
  }

  async deleteEvent(accessToken: string, googleEventId: string): Promise<void> {
    const res = await this.request(
      `${GOOGLE_CALENDAR_BASE}/${encodeURIComponent(googleEventId)}?sendUpdates=all`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );
    if (!res.ok && res.status !== 404 && res.status !== 410) {
      throw new Error(`google_delete_event_${res.status}`);
    }
  }

  async revokeToken(token: string): Promise<void> {
    const body = new URLSearchParams({ token });
    await this.request(GOOGLE_REVOKE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    }).catch(() => {});
  }
}
