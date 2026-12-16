import type {
  NewPushSubscription,
  PushSubscription,
  PushSubscriptionRepository,
} from '../../../modules/notifications/push.repository.js';

export class MemoryPushSubscriptionRepository implements PushSubscriptionRepository {
  private readonly subscriptions = new Map<string, PushSubscription>();

  async upsert(input: NewPushSubscription): Promise<PushSubscription> {
    const existing = this.subscriptions.get(input.endpoint);
    if (
      existing &&
      existing.userEmail.toLowerCase() !== input.userEmail.toLowerCase()
    ) {
      throw new Error('push_endpoint_owned');
    }
    const subscription: PushSubscription = {
      ...input,
      id: existing?.id ?? input.endpoint,
      visible: existing?.visible ?? input.visible,
      lastActiveAt: input.lastActiveAt,
      createdAt: existing?.createdAt ?? input.updatedAt,
    };
    this.subscriptions.set(input.endpoint, subscription);
    return { ...subscription };
  }

  async listForUsers(emails: readonly string[]): Promise<PushSubscription[]> {
    const wanted = new Set(emails.map((email) => email.toLowerCase()));
    return [...this.subscriptions.values()]
      .filter((entry) => wanted.has(entry.userEmail.toLowerCase()))
      .map((entry) => ({ ...entry }));
  }

  async updatePresence(
    userEmail: string,
    endpoint: string,
    visible: boolean,
    at: number,
  ): Promise<boolean> {
    const entry = this.subscriptions.get(endpoint);
    if (!entry || entry.userEmail.toLowerCase() !== userEmail.toLowerCase()) {
      return false;
    }
    this.subscriptions.set(endpoint, {
      ...entry,
      visible,
      lastActiveAt: at,
      updatedAt: at,
    });
    return true;
  }

  async remove(userEmail: string, endpoint: string): Promise<boolean> {
    const entry = this.subscriptions.get(endpoint);
    if (!entry || entry.userEmail.toLowerCase() !== userEmail.toLowerCase()) {
      return false;
    }
    return this.subscriptions.delete(endpoint);
  }

  async removeByEndpoint(endpoint: string): Promise<void> {
    this.subscriptions.delete(endpoint);
  }
}
