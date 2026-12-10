import { describe, expect, it } from 'vitest';

import type { CalendarEvent, GoogleCalendarEvent } from '@/shared/domain';

import {
  decideAutoMeetingStatus,
  findActiveMeetingKey,
} from './meetingAutoStatus';

const sysEvent = (overrides: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: 'ev-1',
  serverId: 'default',
  title: 'Daily',
  description: '',
  startsAt: 1000,
  endsAt: 2000,
  map: 'lobby',
  areaId: 'sala-reuniao',
  spaceName: 'Sala de reunião (Recepção)',
  organizerEmail: 'ana@empresa.com',
  attendees: ['bob@empresa.com'],
  googleEventId: null,
  googleHtmlLink: null,
  status: 'active',
  createdAt: 1,
  updatedAt: 1,
  ...overrides,
});

const googleEvent = (
  overrides: Partial<GoogleCalendarEvent> = {},
): GoogleCalendarEvent => ({
  googleEventId: 'g-1',
  title: 'Meet',
  description: '',
  startsAt: 1000,
  endsAt: 2000,
  allDay: false,
  meetLink: null,
  htmlLink: null,
  responseStatus: 'accepted',
  ...overrides,
});

describe('findActiveMeetingKey', () => {
  it('identifica reunião ativa para organizador, participante ou evento Google aceito', () => {
    expect(
      findActiveMeetingKey([sysEvent()], [], 'ANA@empresa.com', 1500),
    ).toBe('sys:ev-1');
    expect(
      findActiveMeetingKey([sysEvent()], [], 'bob@empresa.com', 1500),
    ).toBe('sys:ev-1');
    expect(
      findActiveMeetingKey([sysEvent()], [], 'outro@empresa.com', 1500),
    ).toBeNull();
    expect(
      findActiveMeetingKey([sysEvent()], [], 'ana@empresa.com', 2000),
    ).toBeNull();
    expect(
      findActiveMeetingKey(
        [sysEvent({ status: 'cancelled' })],
        [],
        'ana@empresa.com',
        1500,
      ),
    ).toBeNull();

    expect(
      findActiveMeetingKey([], [googleEvent()], 'ana@empresa.com', 1500),
    ).toBe('gcal:g-1');
    expect(
      findActiveMeetingKey(
        [],
        [googleEvent({ allDay: true })],
        'ana@empresa.com',
        1500,
      ),
    ).toBeNull();
    expect(
      findActiveMeetingKey(
        [],
        [googleEvent({ responseStatus: 'declined' })],
        'ana@empresa.com',
        1500,
      ),
    ).toBeNull();
  });
});

describe('decideAutoMeetingStatus', () => {
  it('muda available -> meeting ao iniciar e volta meeting -> available ao encerrar', () => {
    const enter = decideAutoMeetingStatus({
      enabled: true,
      currentStatus: 'available',
      activeMeetingKey: 'sys:ev-1',
      autoManaged: false,
      manuallyOverriddenKey: null,
    });
    expect(enter).toEqual({
      nextStatus: 'meeting',
      autoManaged: true,
      manuallyOverriddenKey: null,
    });

    const leave = decideAutoMeetingStatus({
      enabled: true,
      currentStatus: 'meeting',
      activeMeetingKey: null,
      autoManaged: true,
      manuallyOverriddenKey: null,
    });
    expect(leave).toEqual({
      nextStatus: 'available',
      autoManaged: false,
      manuallyOverriddenKey: null,
    });
  });

  it('nunca sobrescreve busy/coffee/lunch/away nem override manual ou preferência desligada', () => {
    for (const status of ['busy', 'coffee', 'lunch', 'away'] as const) {
      expect(
        decideAutoMeetingStatus({
          enabled: true,
          currentStatus: status,
          activeMeetingKey: 'sys:ev-1',
          autoManaged: false,
          manuallyOverriddenKey: null,
        }).nextStatus,
      ).toBeNull();
    }

    expect(
      decideAutoMeetingStatus({
        enabled: true,
        currentStatus: 'available',
        activeMeetingKey: 'sys:ev-1',
        autoManaged: false,
        manuallyOverriddenKey: 'sys:ev-1',
      }).nextStatus,
    ).toBeNull();

    expect(
      decideAutoMeetingStatus({
        enabled: false,
        currentStatus: 'available',
        activeMeetingKey: 'sys:ev-1',
        autoManaged: false,
        manuallyOverriddenKey: null,
      }).nextStatus,
    ).toBeNull();

    // Se a pessoa selecionou 'meeting' manualmente, não reverte ao acabar
    expect(
      decideAutoMeetingStatus({
        enabled: true,
        currentStatus: 'meeting',
        activeMeetingKey: null,
        autoManaged: false,
        manuallyOverriddenKey: null,
      }).nextStatus,
    ).toBeNull();
  });
});
