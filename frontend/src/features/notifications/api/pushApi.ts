import { z } from 'zod';

import { API_URL } from '@/app/config';

const ConfigSchema = z.object({
  enabled: z.boolean(),
  publicKey: z.string().nullable(),
});
const StateSchema = z.object({ subscribed: z.boolean() });
const OkSchema = z.object({ ok: z.boolean() });

export type PushConfig = z.infer<typeof ConfigSchema>;

async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  token?: string,
  options: { method?: string; body?: unknown; keepalive?: boolean } = {},
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (options.body !== undefined)
      headers['Content-Type'] = 'application/json';
    const response = await fetch(`${API_URL}${path}`, {
      method: options.method ?? 'GET',
      headers,
      ...(options.body !== undefined
        ? { body: JSON.stringify(options.body) }
        : {}),
      ...(options.keepalive ? { keepalive: true } : {}),
    });
    const raw: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error =
        typeof raw === 'object' && raw !== null && 'error' in raw
          ? String(raw.error)
          : 'server_error';
      return { ok: false, error };
    }
    const parsed = schema.safeParse(raw);
    return parsed.success
      ? { ok: true, data: parsed.data }
      : { ok: false, error: 'server_error' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export const pushApi = {
  getConfig: () => request('/api/push/config', ConfigSchema),
  getState: (token: string) =>
    request('/api/push/subscription', StateSchema, token),
  saveSubscription: (
    token: string,
    subscription: PushSubscriptionJSON,
    notifyMode: string,
  ) =>
    request('/api/push/subscription', OkSchema, token, {
      method: 'POST',
      body: { subscription, notifyMode },
    }),
  removeSubscription: (token: string, endpoint: string) =>
    request('/api/push/subscription', OkSchema, token, {
      method: 'DELETE',
      body: { endpoint },
    }),
  updatePresence: (token: string, endpoint: string, visible: boolean) =>
    request('/api/push/presence', OkSchema, token, {
      method: 'POST',
      body: { endpoint, visible },
      keepalive: !visible,
    }),
};

export const decodeVapidKey = (base64: string): Uint8Array<ArrayBuffer> => {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let index = 0; index < raw.length; index += 1) {
    bytes[index] = raw.charCodeAt(index);
  }
  return bytes;
};
