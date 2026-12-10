import { create } from 'zustand';

import type {
  CalendarEvent,
  GoogleCalendarConnectionStatus,
  GoogleCalendarEvent,
} from '@/shared/domain';

import {
  readAutoMeetingStatusPref,
  saveAutoMeetingStatusPref,
} from './meetingAutoStatus';
import {
  readReminderMinutesPref,
  saveReminderMinutesPref,
  type MeetingReminderMinutes,
} from './meetingReminder';

const DEFAULT_GOOGLE_CONNECTION: GoogleCalendarConnectionStatus = {
  configured: false,
  connected: false,
  googleEmail: null,
  lastSyncedAt: null,
  lastError: null,
};

type CalendarState = {
  events: CalendarEvent[];
  googleEvents: GoogleCalendarEvent[];
  googleConnection: GoogleCalendarConnectionStatus;
  /** Incrementado a cada `calendarChanged` do WebSocket para disparar refresh em tempo real. */
  revision: number;
  autoMeetingStatus: boolean;
  reminderMinutes: MeetingReminderMinutes;
  setSnapshot: (snapshot: {
    events: CalendarEvent[];
    googleEvents: GoogleCalendarEvent[];
    googleConnection: GoogleCalendarConnectionStatus;
  }) => void;
  setGoogleConnection: (conn: GoogleCalendarConnectionStatus) => void;
  bumpRevision: () => void;
  setAutoMeetingStatus: (enabled: boolean) => void;
  setReminderMinutes: (minutes: MeetingReminderMinutes) => void;
  reset: () => void;
};

export const useCalendarStore = create<CalendarState>((set) => ({
  events: [],
  googleEvents: [],
  googleConnection: DEFAULT_GOOGLE_CONNECTION,
  revision: 0,
  autoMeetingStatus: readAutoMeetingStatusPref(),
  reminderMinutes: readReminderMinutesPref(),
  setSnapshot: ({ events, googleEvents, googleConnection }) =>
    set({ events, googleEvents, googleConnection }),
  setGoogleConnection: (googleConnection) => set({ googleConnection }),
  bumpRevision: () => set((state) => ({ revision: state.revision + 1 })),
  setAutoMeetingStatus: (enabled) => {
    saveAutoMeetingStatusPref(enabled);
    set({ autoMeetingStatus: enabled });
  },
  setReminderMinutes: (minutes) => {
    saveReminderMinutesPref(minutes);
    set({ reminderMinutes: minutes });
  },
  reset: () =>
    set({
      events: [],
      googleEvents: [],
      googleConnection: DEFAULT_GOOGLE_CONNECTION,
    }),
}));
