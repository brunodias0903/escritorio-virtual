import { ChatMessageToast, type ChatToastNotice } from './ChatMessageToast';
import styles from './ChatMessageToastStack.module.css';

export function ChatMessageToastStack({
  notices,
  onOpen,
  onDismiss,
}: {
  notices: ChatToastNotice[];
  onOpen: (notice: ChatToastNotice) => void;
  onDismiss: (id: string) => void;
}) {
  if (notices.length === 0) return null;
  return (
    <div className={styles.stack} aria-label="Mensagens novas">
      {notices.map((notice) => (
        <ChatMessageToast
          key={notice.id}
          notice={notice}
          onOpen={() => onOpen(notice)}
          onDismiss={() => onDismiss(notice.id)}
        />
      ))}
    </div>
  );
}
