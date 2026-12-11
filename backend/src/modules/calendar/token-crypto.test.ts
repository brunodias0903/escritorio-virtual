import { describe, expect, it } from 'vitest';
import {
  decryptToken,
  encryptToken,
  signGoogleHandoff,
  signOAuthState,
  verifyGoogleHandoff,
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
      purpose: 'calendar',
      exp: now + 10 * 60 * 1000,
    });
    expect(verifyOAuthState(state, SECRET, now + 11 * 60 * 1000)).toBeNull();
    expect(verifyOAuthState(state, 'outro-segredo', now)).toBeNull();
    expect(verifyOAuthState('invalido', SECRET, now)).toBeNull();
    expect(verifyOAuthState(`${state}x`, SECRET, now)).toBeNull();

    const authState = signOAuthState(
      { email: '', serverId: 'default', purpose: 'auth' },
      SECRET,
      now,
    );
    expect(verifyOAuthState(authState, SECRET, now + 1000)).toEqual({
      email: '',
      serverId: 'default',
      purpose: 'auth',
      exp: now + 10 * 60 * 1000,
    });
  });

  it('criptografa e valida handoff do Google Auth com expiração de 15 minutos', () => {
    const now = 1_700_000_000_000;
    const token = signGoogleHandoff(
      {
        kind: 'register',
        email: 'bruno.dias@executive.com.br',
        fullName: 'Bruno Dias',
        suggestedNickname: 'bruno.dias',
        googleWorkspaceDomain: 'executive.com.br',
        accessToken: 'ya29.acc',
        refreshToken: '1//ref',
        expiresAt: now + 3600_000,
        scope: 'calendar.events',
      },
      SECRET,
      now,
    );
    expect(token).not.toContain('ya29.acc');
    expect(token).not.toContain('1//ref');

    expect(verifyGoogleHandoff(token, SECRET, now + 5_000)).toEqual({
      kind: 'register',
      email: 'bruno.dias@executive.com.br',
      fullName: 'Bruno Dias',
      suggestedNickname: 'bruno.dias',
      googleWorkspaceDomain: 'executive.com.br',
      accessToken: 'ya29.acc',
      refreshToken: '1//ref',
      expiresAt: now + 3600_000,
      scope: 'calendar.events',
      exp: now + 15 * 60 * 1000,
    });

    expect(verifyGoogleHandoff(token, SECRET, now + 16 * 60 * 1000)).toBeNull();
    expect(verifyGoogleHandoff(token, 'outro-segredo', now)).toBeNull();
    expect(verifyGoogleHandoff('invalido', SECRET, now)).toBeNull();
  });
});
