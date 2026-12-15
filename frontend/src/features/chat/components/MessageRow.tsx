import { Ban, CornerUpLeft, MessageSquare, Pin, SmilePlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { FaceAvatar } from '@/features/office/components/FaceAvatar';
import { usePeopleStore } from '@/features/office/model/peopleStore';
import { defaultAppearance, type ChatMessage } from '@/shared/domain';
import { formatTime } from '@/shared/lib/formatTime';

import styles from './MessageRow.module.css';
import { RichMessageContent } from './RichMessageContent';

const QUICK_EMOJIS = [
  '👍',
  '❤️',
  '😂',
  '🎉',
  '👀',
  '✅',
  '🚀',
  '🔥',
  '👏',
  '🙏',
];

type Props = {
  message: ChatMessage;
  showHeader: boolean;
  /** E-mail de quem está usando o app, para alinhar à direita e destacar menções. */
  me: string | null;
  token?: string;
  serverId?: string;
  /** Mostra o botão de respostas (fora da tela de conversa). */
  onOpenThread?: (rootId: string) => void;
  onEdit?: (messageId: string, text: string) => void;
  onDelete?: (messageId: string) => void;
  onReact?: (messageId: string, emoji: string) => void;
  onVotePoll?: (messageId: string, optionId: string) => void;
  onPin?: (messageId: string, pinned: boolean) => void;
};

export function MessageRow({
  message,
  showHeader,
  me,
  token,
  serverId,
  onOpenThread,
  onEdit,
  onDelete,
  onReact,
  onVotePoll,
  onPin,
}: Props) {
  const isMine = me !== null && message.authorId === me;
  const mentionsMe = me !== null && message.mentions.includes(me);
  const isDeleted = Boolean(message.deletedAt);
  const isPinned = Boolean(message.pinnedAt);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.text);
  const [pickerOpen, setPickerOpen] = useState(false);

  const senderAppearance = usePeopleStore(
    (s) => s.people.find((p) => p.email === message.authorId)?.appearance,
  );
  const avatarAppearance =
    senderAppearance ?? defaultAppearance(message.authorId);

  const submitEdit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || !onEdit) return;
    if (trimmed !== message.text) {
      onEdit(message.id, trimmed);
    }
    setEditing(false);
  };

  const avatarNode = showHeader ? (
    <div className={styles.avatar} aria-hidden="true">
      <FaceAvatar appearance={avatarAppearance} size={30} />
    </div>
  ) : (
    <div className={styles.avatarSpace} />
  );

  const reactions = message.reactions ?? [];

  return (
    <div
      className={`${styles.row} ${isMine ? styles.rowMine : styles.rowOther} ${showHeader ? styles.rowWithHeader : ''} ${mentionsMe ? styles.rowMentioned : ''}`}
    >
      {!isMine ? avatarNode : null}

      <div className={`${styles.bubble} ${isMine ? styles.bubbleMine : ''}`}>
        {showHeader || isPinned || (message.editedAt && !isDeleted) ? (
          <div className={`${styles.meta} ${isMine ? styles.metaMine : ''}`}>
            {showHeader ? (
              <>
                <span className={styles.author}>
                  {isMine ? 'Você' : message.author}
                </span>
                <span>{formatTime(message.at)}</span>
              </>
            ) : null}
            {isPinned && !isDeleted ? (
              <span className={styles.pinnedTag}>
                <Pin size={10} aria-hidden="true" />
                Fixada
              </span>
            ) : null}
            {message.editedAt && !isDeleted ? (
              <span className={styles.editedTag}>(editada)</span>
            ) : null}
          </div>
        ) : null}

        {isDeleted ? (
          <p
            className={styles.deletedText}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Ban size={13} aria-hidden={true} />
            <span>Mensagem apagada</span>
          </p>
        ) : editing ? (
          <form className={styles.editForm} onSubmit={submitEdit}>
            <textarea
              className={styles.editInput}
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setDraft(message.text);
                  setEditing(false);
                }
              }}
              autoFocus
              aria-label="Editar mensagem"
            />
            <div className={styles.editActions}>
              <button type="submit" className={styles.editSaveBtn}>
                Salvar
              </button>
              <button
                type="button"
                className={styles.editCancelBtn}
                onClick={() => {
                  setDraft(message.text);
                  setEditing(false);
                }}
              >
                Cancelar
              </button>
            </div>
          </form>
        ) : (
          <RichMessageContent
            text={message.text}
            attachments={message.attachments}
            poll={message.poll}
            me={me}
            token={token}
            serverId={serverId}
            onVotePoll={
              onVotePoll
                ? (optionId) => onVotePoll(message.id, optionId)
                : undefined
            }
          />
        )}

        {!isDeleted && reactions.length > 0 ? (
          <div className={styles.reactionsRow}>
            {reactions.map((r) => {
              const mineReacted = me !== null && r.users.includes(me);
              return (
                <button
                  key={r.emoji}
                  type="button"
                  className={`${styles.reactionPill} ${mineReacted ? styles.reactionPillActive : ''}`}
                  onClick={() => onReact?.(message.id, r.emoji)}
                  aria-pressed={mineReacted}
                  title={r.users.join(', ')}
                >
                  <span>{r.emoji}</span>
                  <span className={styles.reactionCount}>{r.users.length}</span>
                </button>
              );
            })}
          </div>
        ) : null}

        {pickerOpen && !isDeleted && onReact ? (
          <div
            className={styles.emojiBar}
            role="toolbar"
            aria-label="Reagir com emoji"
          >
            {QUICK_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                className={styles.emojiPickBtn}
                onClick={() => {
                  onReact(message.id, emoji);
                  setPickerOpen(false);
                }}
              >
                {emoji}
              </button>
            ))}
          </div>
        ) : null}

        <div className={styles.footerRow}>
          {onOpenThread && !isDeleted ? (
            <button
              type="button"
              className={styles.replies}
              onClick={() => onOpenThread(message.id)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              {message.replyCount > 0 ? (
                <>
                  <MessageSquare size={12} aria-hidden={true} />
                  <span>
                    {message.replyCount}{' '}
                    {message.replyCount === 1 ? 'resposta' : 'respostas'}
                  </span>
                </>
              ) : (
                <>
                  <CornerUpLeft size={12} aria-hidden={true} />
                  <span>Responder</span>
                </>
              )}
            </button>
          ) : (
            <span />
          )}

          {!isDeleted && !editing ? (
            <div className={styles.msgActions}>
              {onReact ? (
                <button
                  type="button"
                  className={styles.msgActionBtn}
                  aria-label="Reagir com emoji"
                  title="Reagir com emoji"
                  onClick={() => setPickerOpen((v) => !v)}
                >
                  <SmilePlus size={13} />
                </button>
              ) : null}
              {onPin && !message.threadId ? (
                <button
                  type="button"
                  className={styles.msgActionBtn}
                  aria-label={
                    isPinned ? 'Desafixar mensagem' : 'Fixar mensagem'
                  }
                  title={isPinned ? 'Desafixar mensagem' : 'Fixar mensagem'}
                  onClick={() => onPin(message.id, !isPinned)}
                >
                  <Pin size={12} />
                </button>
              ) : null}
              {isMine && onEdit && message.text ? (
                <button
                  type="button"
                  className={styles.msgActionBtn}
                  onClick={() => {
                    setDraft(message.text);
                    setEditing(true);
                  }}
                >
                  Editar
                </button>
              ) : null}
              {isMine && onDelete ? (
                <button
                  type="button"
                  className={`${styles.msgActionBtn} ${styles.msgActionDanger}`}
                  onClick={() => onDelete(message.id)}
                >
                  Apagar
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {isMine ? avatarNode : null}
    </div>
  );
}
