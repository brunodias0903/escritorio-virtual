import { describe, expect, it } from 'vitest';

import {
  CreateCalendarEventInputSchema,
  SendMeetingChatInputSchema,
  expandRecurringEvents,
  findBookableSpace,
  formatRecurrenceSummary,
  intervalsOverlap,
  isUnavailableStatus,
  listBookableSpaces,
  STATUS_LABELS,
  toIcsRrule,
} from './index';

describe('calendar domain', () => {
  it('lista exatamente os 12 espaços reserváveis sem incluir mesinhas pessoais', () => {
    const spaces = listBookableSpaces();
    expect(spaces).toHaveLength(12);
    expect(spaces.every((s) => !s.areaId.startsWith('mesa-'))).toBe(true);
    expect(findBookableSpace('lobby', 'sala-reuniao')?.private).toBe(true);
    expect(findBookableSpace('lobby', 'reuniao-4-1')?.capacity).toBe(4);
    expect(findBookableSpace('andar-2', 'andar2-1x1-1')?.capacity).toBe(2);
    expect(findBookableSpace('lobby', 'mesa-1')).toBeUndefined();
  });

  it('detecta sobreposição de intervalos corretamente (encostados não conflitam)', () => {
    expect(intervalsOverlap(100, 200, 150, 250)).toBe(true);
    expect(intervalsOverlap(100, 200, 200, 300)).toBe(false);
    expect(intervalsOverlap(200, 300, 100, 200)).toBe(false);
  });

  it('valida entrada de criação de evento (intervalo, duração e par map/areaId)', () => {
    const valid = CreateCalendarEventInputSchema.safeParse({
      title: 'Daily',
      startsAt: 1000,
      endsAt: 2000,
      map: 'lobby',
      areaId: 'sala-reuniao',
    });
    expect(valid.success).toBe(true);

    const badTime = CreateCalendarEventInputSchema.safeParse({
      title: 'Daily',
      startsAt: 2000,
      endsAt: 1000,
    });
    expect(badTime.success).toBe(false);

    const mismatchedSpace = CreateCalendarEventInputSchema.safeParse({
      title: 'Daily',
      startsAt: 1000,
      endsAt: 2000,
      map: 'lobby',
      areaId: null,
    });
    expect(mismatchedSpace.success).toBe(false);
  });

  it('mantém status "Em reunião" habilitado para chamadas LiveKit', () => {
    expect(STATUS_LABELS.meeting).toBe('Em reunião');
    expect(isUnavailableStatus('meeting')).toBe(false);
    expect(isUnavailableStatus('busy')).toBe(true);
  });

  it('expande reuniões recorrentes, gera RRULE e valida chat de reunião', () => {
    const mon = Date.UTC(2026, 5, 1, 11, 30, 0);
    const dayMs = 24 * 60 * 60 * 1000;
    const expanded = expandRecurringEvents(
      [
        {
          id: 'daily',
          startsAt: mon,
          endsAt: mon + 30 * 60_000,
          recurrence: {
            freq: 'weekly',
            byDay: [1, 2, 3, 4, 5],
            until: mon + 4 * dayMs,
            tzOffsetMin: -180,
          },
        },
        {
          id: 'single',
          startsAt: mon + dayMs,
          endsAt: mon + dayMs + 30 * 60_000,
          recurrence: null,
        },
      ],
      mon - 3600_000,
      mon + 7 * dayMs,
    );
    expect(expanded.filter((e) => e.id === 'daily')).toHaveLength(5);
    expect(expanded.filter((e) => e.id === 'single')).toHaveLength(1);

    expect(
      toIcsRrule({ freq: 'weekly', byDay: [1, 3, 5], until: mon + 4 * dayMs }),
    ).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;UNTIL=');
    expect(
      formatRecurrenceSummary({ freq: 'weekly', byDay: [0, 1, 2, 3, 4, 5, 6] }),
    ).toBe('Todos os dias');
    expect(
      formatRecurrenceSummary({ freq: 'weekly', byDay: [1, 2, 3, 4, 5] }),
    ).toBe('Seg–Sex (dias úteis)');
    expect(formatRecurrenceSummary({ freq: 'weekly', byDay: [1, 3] })).toBe(
      'Toda semana (Seg, Qua)',
    );
    expect(formatRecurrenceSummary(null)).toBeNull();

    expect(SendMeetingChatInputSchema.safeParse({ text: '' }).success).toBe(
      false,
    );
    expect(
      SendMeetingChatInputSchema.safeParse({
        text: '',
        gifUrl: 'http://bad.com/x.gif',
      }).success,
    ).toBe(false);
    expect(
      SendMeetingChatInputSchema.safeParse({
        text: '',
        gifUrl: 'https://cdn.example.com/party.gif',
      }).success,
    ).toBe(true);
  });
});
