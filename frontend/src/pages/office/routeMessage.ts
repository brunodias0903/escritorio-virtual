import { useAccessibilityStore } from '@/features/accessibility/accessibilityStore';
import { useCalendarStore } from '@/features/calendar/model/calendarStore';
import { useChatStore } from '@/features/chat/model/chatStore';
import { useDeskStore } from '@/features/desks/model/deskStore';
import { useCallReactionStore } from '@/features/media/model/callReactionStore';
import type { MediaAccess } from '@/features/media/model/callTypes';
import type { OfficeWorld } from '@/features/office/model/officeWorld';
import { usePeopleStore } from '@/features/office/model/peopleStore';
import { useServerStore } from '@/features/workspace/model/serverStore';
import {
  errorMessage,
  type AccountTier,
  type ClientMessage,
  type ServerMessage,
} from '@/shared/domain';

export type OfficeSend = (
  message: Exclude<ClientMessage, { type: 'join' }>,
) => void;

type MediaHandlers = {
  set: (access: MediaAccess | null) => void;
  setUnavailable: (unavailable: boolean) => void;
};

/** Roteia o que o servidor mandou para o mundo, o chat, as mesas, pessoas e chamada. */
export function routeServerMessage(
  message: ServerMessage,
  world: OfficeWorld,
  send: OfficeSend,
  media: MediaHandlers,
  notify: (text: string) => void,
  onDisplaced?: (displaced: boolean) => void,
  onModerated?: (
    action: 'banned' | 'kicked' | 'restricted' | 'removed',
    reason?: string,
  ) => void,
  onAccountUpdated?: (update: {
    tier: AccountTier;
    secondaryTiers: AccountTier[];
    admin: boolean;
    role: string;
  }) => void,
  onNudged?: (nudge: {
    fromEmail: string;
    fromName: string;
    source: 'desk' | 'people';
  }) => void,
  onNudgeResult?: (result: {
    ok: boolean;
    targetEmail?: string;
    targetName?: string;
    retryAfterMs?: number;
    reason?: 'sent' | 'offline' | 'cooldown' | 'desk_not_ready';
  }) => void,
): void {
  const chat = useChatStore.getState();
  switch (message.type) {
    case 'desks':
      useDeskStore.getState().setAll(message.desks);
      world.setDesks(message.desks);
      break;
    case 'desk':
      useDeskStore.getState().upsert(message.desk);
      world.upsertDesk(message.desk);
      break;
    case 'deskError':
      notify(errorMessage(message.code));
      break;
    case 'chat':
      if (chat.receive(message.message) === 'unknown-channel') {
        send({ type: 'channels' });
      }
      if (
        useAccessibilityStore.getState().prefs.visualAlerts &&
        message.message.authorId !== chat.me
      ) {
        notify(`Nova mensagem de ${message.message.author} no chat.`);
      }
      break;
    case 'chatUpdated':
      chat.updateMessage(message.message);
      break;
    case 'typing':
      chat.setTyping(
        message.channel,
        message.userId,
        message.name,
        message.typing,
      );
      break;
    case 'history':
      chat.setHistory(message.messages);
      break;
    case 'channels':
      chat.setChannels(message.channels);
      break;
    case 'channelsChanged':
      send({ type: 'channels' });
      break;
    case 'serverUnread':
      useServerStore
        .getState()
        .setServerUnread(message.serverId, message.unread, message.mentions);
      break;
    case 'calendarChanged': {
      const action = message.action ?? 'synced';
      const myEmail = chat.me ?? '';
      useCalendarStore.getState().applyRemoteChange({
        action,
        eventId: message.eventId,
        title: message.title,
        actorEmail: message.actorEmail,
        ...(myEmail ? { myEmail } : {}),
      });
      const meLower = myEmail.trim().toLowerCase();
      const actorLower = (message.actorEmail ?? '').trim().toLowerCase();
      const fromOther = Boolean(actorLower && actorLower !== meLower);
      const isAffected =
        !message.affectedEmails ||
        message.affectedEmails.some((e) => e.trim().toLowerCase() === meLower);
      const isNewlyInvited =
        Boolean(meLower) &&
        fromOther &&
        (action === 'created' || action === 'updated') &&
        Boolean(message.eventId) &&
        Boolean(
          message.newInvitees?.some((e) => e.trim().toLowerCase() === meLower),
        );
      if (isNewlyInvited && message.eventId) {
        useCalendarStore.getState().pushInvite({
          eventId: message.eventId,
          title: message.title ?? 'Nova reunião',
          organizerEmail: message.organizerEmail ?? message.actorEmail ?? '',
          ...(message.startsAt !== undefined
            ? { startsAt: message.startsAt }
            : {}),
          ...(message.endsAt !== undefined ? { endsAt: message.endsAt } : {}),
          map: message.map ?? null,
          areaId: message.areaId ?? null,
          spaceName: message.spaceName ?? null,
          receivedAt: Date.now(),
        });
      }
      if (fromOther && isAffected && action !== 'synced') {
        const titleLabel = message.title ? `"${message.title}"` : 'uma reunião';
        if (action === 'created') {
          const where = message.spaceName ? ` · ${message.spaceName}` : '';
          notify(`Nova reunião na agenda: ${titleLabel}${where}.`);
        } else if (action === 'updated') {
          notify(`Reunião atualizada na agenda: ${titleLabel}.`);
        } else if (action === 'cancelled') {
          notify(`Reunião cancelada na agenda: ${titleLabel}.`);
        } else if (action === 'rsvp') {
          notify(`Resposta de convite atualizada em ${titleLabel}.`);
        }
      }
      break;
    }
    case 'meetingChat':
      useCalendarStore.getState().upsertMeetingChatMessage(message.message);
      break;
    case 'callReaction':
      useCallReactionStore.getState().push({
        id: message.id,
        author: message.author,
        emoji: message.emoji,
      });
      break;
    case 'channelOpened':
      chat.addChannel(message.channel);
      chat.setActive(message.channel.id);
      send({ type: 'markRead', channel: message.channel.id });
      break;
    case 'thread':
      chat.setThread(message.threadId, message.messages);
      break;
    case 'directory':
      chat.setPeople(message.people);
      break;
    case 'chatError':
      chat.setError(message.code);
      break;
    case 'media':
      media.setUnavailable(false);
      media.set({
        url: message.url,
        token: message.token,
        zone: message.zone,
        map: world.map,
      });
      break;
    case 'mediaNone':
      media.set(null);
      break;
    case 'mediaUnavailable':
      media.setUnavailable(true);
      break;
    case 'people':
      usePeopleStore.getState().setPeople(message.people);
      break;
    case 'sessionDisplaced':
      media.set(null);
      onDisplaced?.(true);
      break;
    case 'multiDeviceNotice':
      if (message.activeElsewhere) {
        notify(
          'Sua conta está logada em mais de 1 dispositivo. O acesso pode ser movido a qualquer momento.',
        );
      }
      break;
    case 'accountModerated':
      media.set(null);
      onModerated?.(message.action, message.reason);
      break;
    case 'accountUpdated':
      onAccountUpdated?.({
        tier: message.tier,
        secondaryTiers: message.secondaryTiers,
        admin: message.admin,
        role: message.role,
      });
      send({ type: 'channels' });
      send({ type: 'people' });
      notify('Seus cargos e acessos neste servidor foram atualizados.');
      break;
    case 'nudged':
      onNudged?.({
        fromEmail: message.fromEmail,
        fromName: message.fromName,
        source: message.source,
      });
      break;
    case 'nudgeResult':
      if (onNudgeResult) {
        onNudgeResult({
          ok: message.ok,
          ...(message.targetEmail ? { targetEmail: message.targetEmail } : {}),
          ...(message.targetName ? { targetName: message.targetName } : {}),
          ...(message.retryAfterMs !== undefined
            ? { retryAfterMs: message.retryAfterMs }
            : {}),
          ...(message.reason ? { reason: message.reason } : {}),
        });
      } else if (message.ok) {
        notify(
          message.targetName
            ? `Você cutucou ${message.targetName}!`
            : 'Cutucada enviada!',
        );
      } else if (message.reason === 'offline') {
        notify('Essa pessoa não está online no momento.');
      } else if (message.reason === 'desk_not_ready') {
        notify(
          'Só é possível cutucar pela mesa quando o dono está nela com a mesa bloqueada.',
        );
      }
      break;
    default:
      world.apply(message);
  }
}
