import { Clock, MessageSquareText, Send, SmilePlus } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';

import { calendarApi } from '@/app/api';
import { GifPicker } from '@/features/chat/components/GifPicker';
import { MEET_REACTION_EMOJIS } from '@/features/chat/model/gifCatalog';
import {
  MEETING_CHAT_RETENTION_DAYS,
  MEETING_CHAT_TEXT_MAX_LENGTH,
  errorMessage,
  normalizeEmail,
} from '@/shared/domain';
import { formatTime } from '@/shared/lib/formatTime';

import { useCalendarStore } from '../model/calendarStore';
import styles from './MeetingChatPanel.module.css';

type Props = {
  eventId: string;
  serverId: string;
  token: string;
  myEmail: string;
  meetingTitle?: string;
  compact?: boolean;
  onNotify?: (text: string) => void;
};

/**
 * Chat persistido vinculado a uma reunião da agenda.
 * Suporta texto, GIFs animados estilo Google Meet e reações em tempo real,
 * exibindo claramente a janela de retenção automática (padrão: 30 dias).
 */
export function MeetingChatPanel({
  eventId,
  serverId,
  token,
  myEmail,
  meetingTitle,
  compact = false,
  onNotify,
}: Props) {
  const entry = useCalendarStore((s) => s.meetingChatByEvent[eventId]);
  const setSnapshot = useCalendarStore((s) => s.setMeetingChatSnapshot);
  const upsertMessage = useCalendarStore((s) => s.upsertMeetingChatMessage);

  const [loadedEventId, setLoadedEventId] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [gifOpen, setGifOpen] = useState(false);
  const [reactingId, setReactingId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const myEmailNorm = normalizeEmail(myEmail);
  const messages = entry?.messages ?? [];
  const retentionDays = entry?.retentionDays ?? MEETING_CHAT_RETENTION_DAYS;
  const loading = !entry && loadedEventId !== eventId;

  useEffect(() => {
    let cancelled = false;
    void calendarApi
      .listMeetingMessages(token, serverId, eventId)
      .then((res) => {
        if (cancelled) return;
        setLoadedEventId(eventId);
        if (res.ok) {
          setSnapshot(eventId, {
            retentionDays: res.data.retentionDays,
            expiresAt: res.data.expiresAt,
            messages: res.data.messages,
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [eventId, serverId, token, setSnapshot]);

  useEffect(() => {
    const node = listRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages.length]);

  const sendPayload = async (payload: {
    text?: string;
    gifUrl?: string;
    gifTitle?: string;
  }) => {
    if (sending) return;
    setSending(true);
    const res = await calendarApi.sendMeetingMessage(
      token,
      serverId,
      eventId,
      payload,
    );
    setSending(false);
    if (!res.ok) {
      onNotify?.(errorMessage(res.error));
      return;
    }
    upsertMessage(res.data.message);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    setText('');
    void sendPayload({ text: clean });
  };

  const handleReact = async (messageId: string, emoji: string) => {
    setReactingId(null);
    const res = await calendarApi.reactMeetingMessage(
      token,
      serverId,
      eventId,
      messageId,
      emoji,
    );
    if (res.ok) {
      upsertMessage(res.data.message);
    }
  };

  return (
    <section
      className={`${styles.panel} ${compact ? styles.panelCompact : ''}`}
      aria-label={
        meetingTitle
          ? `Chat da reunião ${meetingTitle}`
          : 'Chat de texto da reunião'
      }
    >
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <MessageSquareText size={15} aria-hidden="true" />
          <span className={styles.title}>Chat da reunião</span>
          <span className={styles.count}>{messages.length}</span>
        </div>
        <div className={styles.retentionBanner} role="note">
          <Clock size={12} aria-hidden="true" />
          <span>
            Fica disponível por <strong>{retentionDays} dias</strong> para
            economizar armazenamento.
          </span>
        </div>
      </header>

      <div ref={listRef} className={styles.list}>
        {loading && messages.length === 0 ? (
          <div className={styles.empty}>Carregando mensagens da reunião…</div>
        ) : messages.length === 0 ? (
          <div className={styles.empty}>
            Nenhuma mensagem ainda. Envie anotações, links ou um GIF para o
            grupo!
          </div>
        ) : (
          messages.map((msg) => {
            const mine = normalizeEmail(msg.authorEmail) === myEmailNorm;
            const reactions = msg.reactions ?? [];
            return (
              <article
                key={msg.id}
                className={`${styles.msg} ${mine ? styles.msgMine : ''}`}
              >
                <div className={styles.msgTop}>
                  <span className={styles.author}>{msg.authorName}</span>
                  <span className={styles.time}>
                    {formatTime(msg.createdAt)}
                  </span>
                  <button
                    type="button"
                    className={styles.reactTrigger}
                    aria-label="Reagir à mensagem"
                    title="Reagir"
                    onClick={() =>
                      setReactingId((cur) => (cur === msg.id ? null : msg.id))
                    }
                  >
                    <SmilePlus size={13} />
                  </button>
                </div>

                {msg.text ? <p className={styles.text}>{msg.text}</p> : null}

                {msg.gifUrl ? (
                  <img
                    src={msg.gifUrl}
                    alt={msg.gifTitle || 'GIF animado'}
                    title={msg.gifTitle || 'GIF animado'}
                    className={styles.gifImg}
                    loading="lazy"
                  />
                ) : null}

                {reactingId === msg.id ? (
                  <div
                    className={styles.reactPicker}
                    role="toolbar"
                    aria-label="Escolher reação"
                  >
                    {MEET_REACTION_EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        className={styles.reactChoice}
                        onClick={() => void handleReact(msg.id, emoji)}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                ) : null}

                {reactions.length > 0 ? (
                  <div className={styles.reactionsRow}>
                    {reactions.map((r) => {
                      const active = r.users.includes(myEmailNorm);
                      return (
                        <button
                          key={r.emoji}
                          type="button"
                          className={`${styles.reactionPill} ${active ? styles.reactionPillActive : ''}`}
                          onClick={() => void handleReact(msg.id, r.emoji)}
                        >
                          <span>{r.emoji}</span>
                          <span>{r.users.length}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </article>
            );
          })
        )}
      </div>

      {gifOpen ? (
        <div className={styles.gifPopover}>
          <GifPicker
            onSelect={(gif) => {
              setGifOpen(false);
              void sendPayload({ gifUrl: gif.url, gifTitle: gif.title });
            }}
            onClose={() => setGifOpen(false)}
          />
        </div>
      ) : null}

      <form className={styles.composer} onSubmit={handleSubmit}>
        <button
          type="button"
          className={`${styles.gifBtn} ${gifOpen ? styles.gifBtnActive : ''}`}
          aria-label="Enviar GIF na reunião"
          title="Enviar GIF"
          onClick={() => setGifOpen((v) => !v)}
        >
          GIF
        </button>
        <input
          type="text"
          className={styles.input}
          maxLength={MEETING_CHAT_TEXT_MAX_LENGTH}
          placeholder="Escreva no chat da reunião…"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button
          type="submit"
          className={styles.sendBtn}
          aria-label="Enviar mensagem no chat da reunião"
          disabled={sending || !text.trim()}
        >
          <Send size={14} />
        </button>
      </form>
    </section>
  );
}
