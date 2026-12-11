import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const STATE_TTL_MS = 10 * 60 * 1000;
const HANDOFF_TTL_MS = 15 * 60 * 1000;

const deriveKey = (secret: string, purpose: string): Buffer =>
  createHash('sha256').update(`${purpose}:${secret}`).digest();

const encryptWithPurpose = (
  plaintext: string,
  secret: string,
  purpose: string,
): string => {
  const key = deriveKey(secret, purpose);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64url');
};

const decryptWithPurpose = (
  ciphertext: string,
  secret: string,
  purpose: string,
): string => {
  const raw = Buffer.from(ciphertext, 'base64url');
  if (raw.length <= IV_BYTES + AUTH_TAG_BYTES) {
    throw new Error('invalid_ciphertext');
  }
  const key = deriveKey(secret, purpose);
  const iv = raw.subarray(0, IV_BYTES);
  const tag = raw.subarray(IV_BYTES, IV_BYTES + AUTH_TAG_BYTES);
  const data = raw.subarray(IV_BYTES + AUTH_TAG_BYTES);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString(
    'utf8',
  );
};

/** Criptografa um segredo (ex.: token OAuth) com AES-256-GCM. */
export const encryptToken = (plaintext: string, secret: string): string =>
  encryptWithPurpose(plaintext, secret, 'google-calendar-token');

/** Descriptografa um valor gerado por `encryptToken`. Lança erro se adulterado. */
export const decryptToken = (ciphertext: string, secret: string): string =>
  decryptWithPurpose(ciphertext, secret, 'google-calendar-token');

export type OAuthStatePurpose = 'calendar' | 'auth';

export type OAuthStatePayload = {
  email: string;
  serverId: string;
  purpose?: OAuthStatePurpose;
  exp: number;
};

/** Gera um parâmetro `state` assinado (HMAC-SHA256) com validade curta contra CSRF. */
export const signOAuthState = (
  payload: { email: string; serverId: string; purpose?: OAuthStatePurpose },
  secret: string,
  now: number = Date.now(),
): string => {
  const body: OAuthStatePayload = {
    email: payload.email,
    serverId: payload.serverId,
    ...(payload.purpose && payload.purpose !== 'calendar'
      ? { purpose: payload.purpose }
      : {}),
    exp: now + STATE_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(body), 'utf8').toString(
    'base64url',
  );
  const sig = createHmac('sha256', deriveKey(secret, 'google-oauth-state'))
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
};

/** Valida assinatura e expiração de um `state` OAuth. Devolve null se inválido ou expirado. */
export const verifyOAuthState = (
  token: string,
  secret: string,
  now: number = Date.now(),
): OAuthStatePayload | null => {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expected = createHmac('sha256', deriveKey(secret, 'google-oauth-state'))
    .update(encoded)
    .digest();
  const received = Buffer.from(sig, 'base64url');
  if (
    expected.length !== received.length ||
    !timingSafeEqual(expected, received)
  ) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as Partial<OAuthStatePayload>;
    if (
      typeof parsed.email !== 'string' ||
      typeof parsed.serverId !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < now
    ) {
      return null;
    }
    const purpose: OAuthStatePurpose =
      parsed.purpose === 'auth' ? 'auth' : 'calendar';
    return {
      email: parsed.email,
      serverId: parsed.serverId,
      purpose,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
};

export type GoogleAuthHandoffPayload = {
  kind: 'login' | 'register';
  email: string;
  fullName: string;
  suggestedNickname: string;
  googleWorkspaceDomain: string | null;
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
  scope: string;
  exp: number;
};

/**
 * Gera um token criptografado (AES-256-GCM) de curta duração (15 min) para transferir
 * o resultado do OAuth do Google ao frontend sem expor tokens OAuth em claro.
 */
export const signGoogleHandoff = (
  payload: Omit<GoogleAuthHandoffPayload, 'exp'>,
  secret: string,
  now: number = Date.now(),
): string => {
  const body: GoogleAuthHandoffPayload = {
    ...payload,
    exp: now + HANDOFF_TTL_MS,
  };
  return encryptWithPurpose(
    JSON.stringify(body),
    secret,
    'google-auth-handoff',
  );
};

/** Valida e descriptografa um token gerado por `signGoogleHandoff`. */
export const verifyGoogleHandoff = (
  token: string,
  secret: string,
  now: number = Date.now(),
): GoogleAuthHandoffPayload | null => {
  try {
    const raw = decryptWithPurpose(token, secret, 'google-auth-handoff');
    const parsed = JSON.parse(raw) as Partial<GoogleAuthHandoffPayload>;
    if (
      (parsed.kind !== 'login' && parsed.kind !== 'register') ||
      typeof parsed.email !== 'string' ||
      typeof parsed.fullName !== 'string' ||
      typeof parsed.suggestedNickname !== 'string' ||
      typeof parsed.accessToken !== 'string' ||
      typeof parsed.expiresAt !== 'number' ||
      typeof parsed.scope !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < now
    ) {
      return null;
    }
    return {
      kind: parsed.kind,
      email: parsed.email,
      fullName: parsed.fullName,
      suggestedNickname: parsed.suggestedNickname,
      googleWorkspaceDomain:
        typeof parsed.googleWorkspaceDomain === 'string'
          ? parsed.googleWorkspaceDomain
          : null,
      accessToken: parsed.accessToken,
      refreshToken:
        typeof parsed.refreshToken === 'string' ? parsed.refreshToken : null,
      expiresAt: parsed.expiresAt,
      scope: parsed.scope,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
};
