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

const deriveKey = (secret: string, purpose: string): Buffer =>
  createHash('sha256').update(`${purpose}:${secret}`).digest();

/** Criptografa um segredo (ex.: token OAuth) com AES-256-GCM. */
export const encryptToken = (plaintext: string, secret: string): string => {
  const key = deriveKey(secret, 'google-calendar-token');
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64url');
};

/** Descriptografa um valor gerado por `encryptToken`. Lança erro se adulterado. */
export const decryptToken = (ciphertext: string, secret: string): string => {
  const raw = Buffer.from(ciphertext, 'base64url');
  if (raw.length <= IV_BYTES + AUTH_TAG_BYTES) {
    throw new Error('invalid_ciphertext');
  }
  const key = deriveKey(secret, 'google-calendar-token');
  const iv = raw.subarray(0, IV_BYTES);
  const tag = raw.subarray(IV_BYTES, IV_BYTES + AUTH_TAG_BYTES);
  const data = raw.subarray(IV_BYTES + AUTH_TAG_BYTES);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString(
    'utf8',
  );
};

export type OAuthStatePayload = {
  email: string;
  serverId: string;
  exp: number;
};

/** Gera um parâmetro `state` assinado (HMAC-SHA256) com validade curta contra CSRF. */
export const signOAuthState = (
  payload: { email: string; serverId: string },
  secret: string,
  now: number = Date.now(),
): string => {
  const body: OAuthStatePayload = {
    email: payload.email,
    serverId: payload.serverId,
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
    return {
      email: parsed.email,
      serverId: parsed.serverId,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
};
