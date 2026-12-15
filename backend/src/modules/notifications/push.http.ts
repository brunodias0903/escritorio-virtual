import { isIP } from 'node:net';
import { z } from 'zod';
import type { ApiRequest, ApiResponse } from '../auth/auth.http.js';
import type { AuthService } from '../auth/auth.service.js';
import { PushNotificationService } from './push.service.js';

const isSafePushEndpoint = (raw: string): boolean => {
  try {
    const url = new URL(raw);
    const hostname = url.hostname.toLowerCase();
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !isIP(hostname.replace(/^\[|\]$/g, '')) &&
      hostname !== 'localhost' &&
      !hostname.endsWith('.localhost') &&
      !hostname.endsWith('.local') &&
      !hostname.endsWith('.internal')
    );
  } catch {
    return false;
  }
};

const PushEndpointSchema = z
  .string()
  .url()
  .max(2048)
  .refine(isSafePushEndpoint);

const NotifyModeSchema = z.enum([
  'all',
  'mentions_and_dms',
  'mentions_only',
  'dms_only',
  'muted',
]);

const SubscriptionSchema = z.object({
  subscription: z.object({
    endpoint: PushEndpointSchema,
    keys: z.object({
      p256dh: z.string().min(20).max(200),
      auth: z.string().min(10).max(100),
    }),
  }),
  notifyMode: NotifyModeSchema.default('all'),
});

const UnsubscribeSchema = z.object({ endpoint: PushEndpointSchema });
const PresenceSchema = z.object({
  endpoint: PushEndpointSchema,
  visible: z.boolean(),
});

const json = (status: number, body: unknown): ApiResponse => ({ status, body });
const error = (status: number, code: string): ApiResponse =>
  json(status, { error: code });

const bearer = (authorization: string | undefined): string | null => {
  const match = /^Bearer (\S+)$/.exec(authorization ?? '');
  return match?.[1] ?? null;
};

export const handlePushRoutes = async (
  auth: AuthService,
  push: PushNotificationService,
  req: ApiRequest,
): Promise<ApiResponse | null> => {
  if (!req.path.startsWith('/api/push')) return null;
  const { method, path, body } = req;

  if (path === '/api/push/config') {
    if (method !== 'GET') return error(405, 'method_not_allowed');
    return json(200, push.getConfig());
  }

  const token = bearer(req.authorization);
  const claims = token ? await auth.authenticate(token) : null;
  if (!claims) return error(401, 'unauthorized');

  if (path === '/api/push/subscription' && method === 'GET') {
    return json(200, { subscribed: await push.isSubscribed(claims.email) });
  }

  if (path === '/api/push/subscription' && method === 'POST') {
    const parsed = SubscriptionSchema.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_request');
    if (!push.getConfig().enabled) return error(503, 'push_unavailable');
    try {
      await push.subscribe(
        claims.email,
        parsed.data.subscription,
        parsed.data.notifyMode,
      );
      return json(201, { ok: true });
    } catch (caught) {
      return error(
        caught instanceof Error && caught.message === 'push_endpoint_owned'
          ? 409
          : 503,
        caught instanceof Error && caught.message === 'push_endpoint_owned'
          ? 'subscription_conflict'
          : 'push_unavailable',
      );
    }
  }

  if (path === '/api/push/presence' && method === 'POST') {
    const parsed = PresenceSchema.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_request');
    await push.updatePresence(
      claims.email,
      parsed.data.endpoint,
      parsed.data.visible,
    );
    return json(200, { ok: true });
  }

  if (path === '/api/push/subscription' && method === 'DELETE') {
    const parsed = UnsubscribeSchema.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_request');
    await push.unsubscribe(claims.email, parsed.data.endpoint);
    return json(200, { ok: true });
  }

  if (path === '/api/push/subscription')
    return error(405, 'method_not_allowed');
  return error(404, 'not_found');
};
