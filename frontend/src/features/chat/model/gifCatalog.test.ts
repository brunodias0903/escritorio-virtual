import { describe, expect, it } from 'vitest';
import {
  encodeGifMessage,
  GIF_CATALOG,
  isSafeGifUrl,
  MEET_REACTION_EMOJIS,
  parseGifMessage,
  searchGifCatalog,
} from './gifCatalog';

describe('gifCatalog', () => {
  it('busca GIFs no catálogo corporativo com normalização de acentos', () => {
    expect(GIF_CATALOG.length).toBeGreaterThanOrEqual(12);
    expect(MEET_REACTION_EMOJIS).toContain('💖');
    expect(searchGifCatalog('')).toHaveLength(GIF_CATALOG.length);
    const found = searchGifCatalog('parabens');
    expect(found.some((g) => g.id === 'parabens')).toBe(true);
    expect(searchGifCatalog('nao-existe-xyz')).toHaveLength(0);
  });

  it('valida URLs seguras e codifica/decodifica mensagens de GIF', () => {
    const first = GIF_CATALOG[0]!;
    expect(isSafeGifUrl(first.url)).toBe(true);
    expect(isSafeGifUrl('https://media.example.com/a.gif')).toBe(true);
    expect(isSafeGifUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeGifUrl('http://inseguro.com/a.gif')).toBe(false);
    expect(isSafeGifUrl('')).toBe(false);

    const encodedCatalog = encodeGifMessage(first);
    expect(encodedCatalog).toBe(`[gif:${first.id}]`);
    expect(parseGifMessage(encodedCatalog)).toEqual({
      url: first.url,
      title: first.title,
    });

    const encodedExternal = encodeGifMessage({
      url: 'https://media.example.com/ok.gif',
      title: 'OK',
    });
    expect(parseGifMessage(encodedExternal)).toEqual({
      url: 'https://media.example.com/ok.gif',
      title: 'GIF',
    });
    expect(parseGifMessage('texto normal')).toBeNull();
    expect(parseGifMessage('[gif:inexistente]')).toBeNull();
  });
});
