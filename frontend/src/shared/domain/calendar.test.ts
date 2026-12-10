import { describe, expect, it } from 'vitest';

import {
  CreateCalendarEventInputSchema,
  findBookableSpace,
  intervalsOverlap,
  isUnavailableStatus,
  listBookableSpaces,
  STATUS_LABELS,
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
});
