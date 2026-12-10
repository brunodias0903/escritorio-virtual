import { beforeEach, describe, expect, it } from 'vitest';

import { useCalendarStore } from './calendarStore';

beforeEach(() => {
  useCalendarStore.getState().reset();
});

describe('useCalendarStore', () => {
  it('armazena snapshot, incrementa revision, alterna preferência e reseta ao trocar de servidor', () => {
    const store = useCalendarStore.getState();
    store.setSnapshot({
      events: [],
      googleEvents: [],
      googleConnection: {
        configured: true,
        connected: true,
        googleEmail: 'ana@gmail.com',
        lastSyncedAt: 1000,
        lastError: null,
      },
    });
    expect(useCalendarStore.getState().googleConnection.connected).toBe(true);

    const prevRev = useCalendarStore.getState().revision;
    store.bumpRevision();
    expect(useCalendarStore.getState().revision).toBe(prevRev + 1);

    store.setAutoMeetingStatus(false);
    expect(useCalendarStore.getState().autoMeetingStatus).toBe(false);
    store.setAutoMeetingStatus(true);
    expect(useCalendarStore.getState().autoMeetingStatus).toBe(true);

    store.setReminderMinutes(5);
    expect(useCalendarStore.getState().reminderMinutes).toBe(5);
    store.setReminderMinutes(10);
    expect(useCalendarStore.getState().reminderMinutes).toBe(10);

    store.reset();
    expect(useCalendarStore.getState().googleConnection.connected).toBe(false);
  });
});
