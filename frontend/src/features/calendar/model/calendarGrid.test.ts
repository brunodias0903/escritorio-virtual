import { describe, expect, it } from 'vitest';

import type { CalendarEvent, GoogleCalendarEvent } from '@/shared/domain';

import {
  buildMonthDays,
  buildWeekDays,
  computeRangeForView,
  formatTimeRange,
  itemsForDay,
  mergeCalendarItems,
  parseLocalDateTime,
  shiftAnchor,
  startOfLocalDay,
  toLocalDateInput,
  toLocalTimeInput,
} from './calendarGrid';

const makeSys = (overrides: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: 'ev-1',
  serverId: 'default',
  title: 'Reunião Interna',
  description: '',
  startsAt: new Date(2026, 11, 10, 10, 0).getTime(),
  endsAt: new Date(2026, 11, 10, 11, 0).getTime(),
  map: 'lobby',
  areaId: 'sala-reuniao',
  spaceName: 'Sala de reunião (Recepção)',
  organizerEmail: 'ana@empresa.com',
  attendees: [],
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
  title: 'Call Google Meet',
  description: '',
  startsAt: new Date(2026, 11, 10, 14, 0).getTime(),
  endsAt: new Date(2026, 11, 10, 15, 0).getTime(),
  allDay: false,
  meetLink: 'https://meet.google.com/abc',
  htmlLink: null,
  responseStatus: 'accepted',
  ...overrides,
});

describe('calendarGrid', () => {
  it('calcula janelas e navegação para dia, semana, mês e próximas', () => {
    const anchor = new Date(2026, 11, 10, 9, 30).getTime();

    const dayRange = computeRangeForView(anchor, 'day');
    expect(dayRange.to - dayRange.from).toBe(24 * 60 * 60 * 1000);

    const weekDays = buildWeekDays(anchor);
    expect(weekDays).toHaveLength(7);
    expect(new Date(weekDays[0]!).getDay()).toBe(0);

    const monthDays = buildMonthDays(anchor);
    expect(monthDays.length).toBeGreaterThanOrEqual(28);
    expect(monthDays.length % 7).toBe(0);

    const upcoming = computeRangeForView(anchor, 'upcoming');
    expect(upcoming.to).toBeGreaterThan(upcoming.from);

    expect(shiftAnchor(anchor, 'day', 1)).toBeGreaterThan(anchor);
    expect(shiftAnchor(anchor, 'week', -1)).toBeLessThan(anchor);
    expect(shiftAnchor(anchor, 'month', 1)).toBeGreaterThan(anchor);
    expect(shiftAnchor(anchor, 'upcoming', 1)).toBeGreaterThan(anchor);
  });

  it('mescla eventos do servidor e Google Agenda deduplicando eventos espelhados', () => {
    const sysMirrored = makeSys({ id: 'ev-m', googleEventId: 'g-dup' });
    const gDup = makeGoogle({ googleEventId: 'g-dup' });
    const gExternal = makeGoogle({ googleEventId: 'g-ext' });

    const merged = mergeCalendarItems([sysMirrored], [gDup, gExternal]);
    expect(merged).toHaveLength(2);
    expect(merged.map((i) => i.key)).toEqual(['sys:ev-m', 'gcal:g-ext']);

    const dayStart = startOfLocalDay(sysMirrored.startsAt);
    expect(itemsForDay(merged, dayStart)).toHaveLength(2);
  });

  it('converte e formata datas e horários locais', () => {
    const ts = parseLocalDateTime('2026-12-10', '14:30');
    expect(toLocalDateInput(ts)).toBe('2026-12-10');
    expect(toLocalTimeInput(ts)).toBe('14:30');
    expect(Number.isNaN(parseLocalDateTime('bad', 'time'))).toBe(true);
    expect(formatTimeRange(ts, ts + 30 * 60 * 1000)).toBe('14:30 – 15:00');
    expect(formatTimeRange(ts, ts + 30 * 60 * 1000, true)).toBe('Dia inteiro');
  });
});
