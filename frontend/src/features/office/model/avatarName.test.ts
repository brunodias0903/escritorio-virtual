import { describe, expect, it } from 'vitest';

import { formatAvatarShortName } from './avatarName';

describe('formatAvatarShortName', () => {
  it('abrevia o segundo nome para inicial com ponto', () => {
    expect(formatAvatarShortName('Bruno Dias')).toBe('Bruno D.');
    expect(formatAvatarShortName('Ana Paula Souza')).toBe('Ana P.');
  });

  it('ignora conectores em português ao escolher a inicial', () => {
    expect(formatAvatarShortName('Maria da Silva')).toBe('Maria S.');
    expect(formatAvatarShortName('João dos Santos')).toBe('João S.');
  });

  it('mantém nome simples sem ponto extra e trata espaços', () => {
    expect(formatAvatarShortName('  Bruno  ')).toBe('Bruno');
    expect(formatAvatarShortName('')).toBe('');
  });
});
