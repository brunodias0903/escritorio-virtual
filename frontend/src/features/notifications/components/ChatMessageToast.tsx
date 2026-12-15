import { MessageCircle, X } from 'lucide-react';

import { defaultAppearance, type Appearance } from '@/shared/domain';
import { FaceAvatar } from '@/features/office/components/FaceAvatar';
import styles from './ChatMessageToast.module.css';

export type ChatToastNotice = {
  id: string;
  serverId: string;
  serverName: string;
  channelId: string;
  channelName: string;
  channelKind: 'public' | 'dm';
  senderId: string;
  senderName: string;
  text: string;
  appearance?: Appearance | null;
};

export function ChatMessageToast({
  notice,
  onOpen,
  onDismiss,
}: {
  notice: ChatToastNotice;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  const appearance =
    notice.appearance ??
    defaultAppearance(notice.senderId || notice.senderName);
  const isDirect = notice.channelKind === 'dm';

  return (
    <article className={styles.toast} aria-live="polite">
      <button
        type="button"
        className={styles.open}
        onClick={onOpen}
        aria-label={`Abrir ${isDirect ? `conversa com ${notice.senderName}` : notice.channelName} no servidor ${notice.serverName}`}
      >
        <span className={styles.avatar}>
          <FaceAvatar appearance={appearance} size={42} />
        </span>
        <span className={styles.content}>
          <span className={styles.heading}>
            <strong>{isDirect ? notice.senderName : notice.channelName}</strong>
            <span className={styles.server}>{notice.serverName}</span>
          </span>
          <span className={styles.body}>
            {isDirect ? notice.text : `${notice.senderName}: ${notice.text}`}
          </span>
        </span>
        <MessageCircle
          className={styles.actionIcon}
          size={17}
          aria-hidden="true"
        />
      </button>
      <button
        type="button"
        className={styles.dismiss}
        onClick={onDismiss}
        aria-label="Dispensar aviso de mensagem"
      >
        <X size={15} />
      </button>
    </article>
  );
}
