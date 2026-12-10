import { describe, expect, it } from 'vitest';
import {
  decryptToken,
  encryptToken,
  signOAuthState,
  verifyOAuthState,
} from './token-crypto.js';

const SECRET = 'segredo-super-forte-para-testes-com-mais-de-32-chars';

describe('token-crypto', () => {
  it('criptografa e descriptografa tokens OAuth com AES-256-GCM', () => {
    const encrypted = encryptToken('ya29.access-token-exemplo', SECRET);
    expect(encrypted).not.toContain('ya29');
    expect(decryptToken(encrypted, SECRET)).toBe('ya29.access-token-exemplo');
  });

  it('rejeita ciphertext adulterado, curto ou com segredo errado', () => {
    const encrypted = encryptToken('refresh-token', SECRET);
    expect(() => decryptToken(encrypted, 'outro-segredo')).toThrow();
    expect(() => decryptToken('curto', SECRET)).toThrow('invalid_ciphertext');
    const tampered = `${encrypted.slice(0, -2)}AA`;
    expect(() => decryptToken(tampered, SECRET)).toThrow();
  });

  it('assina e valida state OAuth contra CSRF e expiração', () => {
    const now = 1_700_000_000_000;
    const state = signOAuthState(
      { email: 'ana@empresa.com', serverId: 'srv-1' },
      SECRET,
      now,
    );

    expect(verifyOAuthState(state, SECRET, now + 1000)).toEqual({
      email: 'ana@empresa.com',
      serverId: 'srv-1',
      exp: now + 10 * 60 * 1000,
    });
    expect(verifyOAuthState(state, SECRET, now + 11 * 60 * 1000)).toBeNull();
    expect(verifyOAuthState(state, 'outro-segredo', now)).toBeNull();
    expect(verifyOAuthState('invalido', SECRET, now)).toBeNull();
    expect(verifyOAuthState(`${state}x`, SECRET, now)).toBeNull();
  });
});
