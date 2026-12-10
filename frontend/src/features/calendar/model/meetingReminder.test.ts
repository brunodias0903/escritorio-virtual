import { describe, expect, it } from 'vitest';

import type { CalendarEvent, GoogleCalendarEvent } from '@/shared/domain';

import {
  findDueMeetingReminder,
  formatReminderLabel,
  isReminderOption,
} from './meetingReminder';

const MIN = 60_000;
const NOW = 10_000_000;

const makeEvent = (overrides: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: 'ev-1',
  serverId: 'default',
  title: 'Alinhamento de Produto',
  description: '',
  startsAt: NOW + 5 * MIN,
  endsAt: NOW + 35 * MIN,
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

const makeGoogle = (
  overrides: Partial<GoogleCalendarEvent> = {},
): GoogleCalendarEvent => ({
  googleEventId: 'g-1',
  title: 'Reunião Google Meet',
  description: '',
  startsAt: NOW + 3 * MIN,
  endsAt: NOW + 33 * MIN,
  allDay: false,
  meetLink: 'https://meet.google.com/abc-defg-hij',
  htmlLink: null,
  responseStatus: 'accepted',
  ...overrides,
});

describe('meetingReminder', () => {
  it('valida e formata opções de antecedência (10, 5, 3, 1 min e desativado)', () => {
    expect(isReminderOption(10)).toBe(true);
    expect(isReminderOption(5)).toBe(true);
    expect(isReminderOption(3)).toBe(true);
    expect(isReminderOption(1)).toBe(true);
    expect(isReminderOption(0)).toBe(true);
    expect(isReminderOption(7)).toBe(false);

    expect(formatReminderLabel(10)).toBe('10 minutos antes');
    expect(formatReminderLabel(1)).toBe('1 minuto antes');
    expect(formatReminderLabel(0)).toBe('Desativado');
  });

  it('dispara lembrete respeitando a janela escolhida (10, 5, 3, 1 min) e ignora dispensados', () => {
    const eventIn8Min = makeEvent({
      startsAt: NOW + 8 * MIN,
      endsAt: NOW + 38 * MIN,
    });

    // Com preferência de 10 min: dispara!
    const due10 = findDueMeetingReminder({
      events: [eventIn8Min],
      googleEvents: [],
      userEmail: 'bob@empresa.com',
      now: NOW,
      reminderMinutes: 10,
      dismissedKeys: new Set(),
    });
    expect(due10).toMatchObject({
      key: 'sys:ev-1',
      minutesUntilStart: 8,
      map: 'lobby',
      areaId: 'sala-reuniao',
    });

    // Com preferência de 5 min: ainda não dispara (faltam 8 min)!
    expect(
      findDueMeetingReminder({
        events: [eventIn8Min],
        googleEvents: [],
        userEmail: 'bob@empresa.com',
        now: NOW,
        reminderMinutes: 5,
        dismissedKeys: new Set(),
      }),
    ).toBeNull();

    // Com lembrete desativado (0): não dispara
    expect(
      findDueMeetingReminder({
        events: [eventIn8Min],
        googleEvents: [],
        userEmail: 'bob@empresa.com',
        now: NOW,
        reminderMinutes: 0,
        dismissedKeys: new Set(),
      }),
    ).toBeNull();

    // Se já foi ignorado/dispensado: não reaparece
    expect(
      findDueMeetingReminder({
        events: [eventIn8Min],
        googleEvents: [],
        userEmail: 'bob@empresa.com',
        now: NOW,
        reminderMinutes: 10,
        dismissedKeys: new Set(['sys:ev-1']),
      }),
    ).toBeNull();

    // Não dispara para quem não participa da reunião
    expect(
      findDueMeetingReminder({
        events: [eventIn8Min],
        googleEvents: [],
        userEmail: 'outro@empresa.com',
        now: NOW,
        reminderMinutes: 10,
        dismissedKeys: new Set(),
      }),
    ).toBeNull();
  });

  it('suporta lembretes do Google Agenda (sem duplicar espelhados) e prioriza a reunião mais próxima', () => {
    const sysLater = makeEvent({
      id: 'ev-later',
      startsAt: NOW + 4 * MIN,
      endsAt: NOW + 34 * MIN,
      googleEventId: 'g-mirrored',
    });
    const gMirrored = makeGoogle({
      googleEventId: 'g-mirrored',
      startsAt: NOW + 4 * MIN,
    });
    const gSooner = makeGoogle({
      googleEventId: 'g-sooner',
      startsAt: NOW + 2 * MIN,
    });

    const due = findDueMeetingReminder({
      events: [sysLater],
      googleEvents: [gMirrored, gSooner],
      userEmail: 'ana@empresa.com',
      now: NOW,
      reminderMinutes: 5,
      dismissedKeys: new Set(),
    });
    expect(due?.key).toBe('gcal:g-sooner');
    expect(due?.meetLink).toBe('https://meet.google.com/abc-defg-hij');

    // Depois de dispensar o do Google, mostra o do sistema (e ignora o espelhado duplicado)
    const next = findDueMeetingReminder({
      events: [sysLater],
      googleEvents: [gMirrored, gSooner],
      userEmail: 'ana@empresa.com',
      now: NOW,
      reminderMinutes: 5,
      dismissedKeys: new Set(['gcal:g-sooner']),
    });
    expect(next?.key).toBe('sys:ev-later');

    // Não dispara para reuniões que começaram há mais de 2 minutos
    const startedLongAgo = makeEvent({
      startsAt: NOW - 5 * MIN,
      endsAt: NOW + 25 * MIN,
    });
    expect(
      findDueMeetingReminder({
        events: [startedLongAgo],
        googleEvents: [],
        userEmail: 'ana@empresa.com',
        now: NOW,
        reminderMinutes: 10,
        dismissedKeys: new Set(),
      }),
    ).toBeNull();
  });
});
