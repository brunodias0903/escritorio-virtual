export type PushNotifyMode =
  'all' | 'mentions_and_dms' | 'mentions_only' | 'dms_only' | 'muted';

export type PushSubscription = {
  id: string;
  userEmail: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  notifyMode: PushNotifyMode;
  visible: boolean;
  lastActiveAt: number;
  createdAt: number;
  updatedAt: number;
};

export type NewPushSubscription = Omit<PushSubscription, 'id' | 'createdAt'>;

export interface PushSubscriptionRepository {
  upsert(subscription: NewPushSubscription): Promise<PushSubscription>;
  listForUsers(emails: readonly string[]): Promise<PushSubscription[]>;
  updatePresence(
    userEmail: string,
    endpoint: string,
    visible: boolean,
    at: number,
  ): Promise<boolean>;
  remove(userEmail: string, endpoint: string): Promise<boolean>;
  removeByEndpoint(endpoint: string): Promise<void>;
}
