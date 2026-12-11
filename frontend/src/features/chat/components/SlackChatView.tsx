import {
  ArrowLeft,
  GripVertical,
  Hash,
  Lock,
  Pin,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from 'react';

import { workspaceApi } from '@/app/api';
import { useServerStore } from '@/features/workspace/model/serverStore';
import {
  ACCOUNT_TIERS,
  canManageServer,
  canWriteInChannel,
  errorMessage,
  type AccountTier,
  type ChannelInfo,
  type ClientMessage,
} from '@/shared/domain';
import { useI18n } from '@/shared/i18n';

import { channelTitle, useChatStore, type Person } from '../model/chatStore';
import { groupMessages } from '../model/groupMessages';
import { Composer } from './Composer';
import { MessageRow } from './MessageRow';
import styles from './SlackChatView.module.css';

type Send = (message: Exclude<ClientMessage, { type: 'join' }>) => void;

type Props = {
  send: Send;
  section?: 'channels' | 'dms' | 'all';
  expanded?: boolean;
  userTier?: AccountTier;
  userTiers?: readonly AccountTier[];
  token?: string;
  onNotify?: (text: string) => void;
};

const isRestrictedChannel = (item: ChannelInfo): boolean =>
  (item.viewTiers !== undefined &&
    item.viewTiers.length > 0 &&
    !ACCOUNT_TIERS.every((tier) => item.viewTiers!.includes(tier))) ||
  (item.blockedEmails?.length ?? 0) > 0;

/**
 * Chat integrado no painel flutuante Liquid Glass:
 * - Controle segmentado monocromático `Canais | Mensagens` + botão `+`;
 * - Superfície interna limpa (`--bg-surface`) com lista compacta acima do feed e composer em cápsula.
 */
export function SlackChatView({
  send,
  section = 'all',
  userTier = 'tester',
  userTiers,
  token,
  onNotify,
}: Props) {
  const { t } = useI18n();
  const activeServerId = useServerStore((s) => s.activeServerId);
  const channels = useChatStore((s) => s.channels);
  const active = useChatStore((s) => s.active);
  const me = useChatStore((s) => s.me);
  const people = useChatStore((s) => s.people);
  const allMessages = useChatStore((s) => s.messages);
  const typingByChannel = useChatStore((s) => s.typingByChannel);
  const thread = useChatStore((s) => s.thread);
  const error = useChatStore((s) => s.error);
  const setActive = useChatStore((s) => s.setActive);
  const reorderPublicChannels = useChatStore((s) => s.reorderPublicChannels);
  const openThread = useChatStore((s) => s.openThread);
  const closeThread = useChatStore((s) => s.closeThread);
  const setError = useChatStore((s) => s.setError);

  const [tabOverride, setTabOverride] = useState<{
    activeId: string | null;
    tab: 'channels' | 'dms';
  } | null>(null);
  const [mode, setMode] = useState<'none' | 'channel' | 'person'>('none');
  const [newChannel, setNewChannel] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [pinsOpen, setPinsOpen] = useState(false);
  const [dragChannelId, setDragChannelId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    item: ChannelInfo;
    x: number;
    y: number;
  } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const effectiveTiers = userTiers ?? [userTier];
  const canManageChannels = canManageServer(effectiveTiers);
  const canReorder = Boolean(token) && canManageChannels;

  const publicChannels = channels.filter((c) => c.kind === 'public');
  const lastDmAt = (channelId: string): number => {
    const list = allMessages[channelId];
    return list?.[list.length - 1]?.at ?? 0;
  };
  const dmChannels = [...channels.filter((c) => c.kind === 'dm')].sort(
    (a, b) => lastDmAt(b.id) - lastDmAt(a.id),
  );

  const activeObj = channels.find((c) => c.id === active) ?? null;
  const activeChannelKind = activeObj?.kind ?? null;
  const derivedScope: 'channels' | 'dms' =
    tabOverride && tabOverride.activeId === active
      ? tabOverride.tab
      : activeChannelKind === 'dm'
        ? 'dms'
        : 'channels';

  const effectiveScope: 'channels' | 'dms' =
    section === 'channels'
      ? 'channels'
      : section === 'dms'
        ? 'dms'
        : derivedScope;

  const visibleList =
    effectiveScope === 'channels' ? publicChannels : dmChannels;
  const dmUnreadCount = dmChannels.reduce((acc, c) => acc + c.unread, 0);
  const channelUnreadCount = publicChannels.reduce(
    (acc, c) => acc + c.unread,
    0,
  );

  const channel = activeObj;
  const activeId = channel?.id ?? null;
  const messages = activeId ? allMessages[activeId] : undefined;
  const title = channel ? channelTitle(channel, me) : '';
  const prefix = channel?.kind === 'dm' ? '@' : '#';
  const pinnedMessages = (messages ?? []).filter(
    (m) => Boolean(m.pinnedAt) && !m.deletedAt,
  );
  const normalizedSearch = searchQuery.trim().toLowerCase();
  const visibleMessages = normalizedSearch
    ? (messages ?? []).filter((m) => {
        if (m.deletedAt) return false;
        const attNames = (m.attachments ?? []).map((a) => a.name).join(' ');
        const pollText = m.poll
          ? `${m.poll.question} ${m.poll.options.map((o) => o.label).join(' ')}`
          : '';
        return `${m.author} ${m.text} ${attNames} ${pollText}`
          .toLowerCase()
          .includes(normalizedSearch);
      })
    : (messages ?? []);
  const rows = groupMessages(visibleMessages);
  const lastMessageId = messages?.[messages.length - 1]?.id;
  const others: Person[] = people.filter((p) => p.email !== me);

  const [prevActiveId, setPrevActiveId] = useState(activeId);
  if (prevActiveId !== activeId) {
    setPrevActiveId(activeId);
    setSearchOpen(false);
    setSearchQuery('');
    setPinsOpen(false);
  }

  useEffect(() => {
    const node = listRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [activeId, lastMessageId, thread?.messages.length]);

  useEffect(() => {
    if (mode === 'none') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMode('none');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  const select = (id: string) => {
    setError(null);
    setActive(id);
    send({ type: 'markRead', channel: id });
  };

  const toggleCreate = (next: 'channel' | 'person') => {
    const opening = mode !== next;
    setMode(opening ? next : 'none');
    if (opening && next === 'person') send({ type: 'directory' });
  };

  const handleQuickAdd = () => {
    if (effectiveScope === 'channels' && canManageChannels) {
      toggleCreate('channel');
    } else {
      setTabOverride({ activeId: active, tab: 'dms' });
      toggleCreate('person');
    }
  };

  const submitChannel = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!newChannel.trim()) return;
    send({ type: 'createChannel', name: newChannel.trim() });
    setNewChannel('');
    setMode('none');
  };

  const commitOrder = async (nextIds: string[]) => {
    if (!token || reordering) return;
    const prevIds = publicChannels.map((c) => c.id);
    if (prevIds.join('|') === nextIds.join('|')) return;
    reorderPublicChannels(nextIds);
    setReordering(true);
    const res = await workspaceApi.reorderChannels(
      token,
      { channelIds: nextIds },
      activeServerId,
    );
    setReordering(false);
    if (!res.ok) {
      reorderPublicChannels(prevIds);
      setError(res.error);
      return;
    }
    onNotify?.(t('server.channels.reordered'));
  };

  const handleDragStart = (event: DragEvent<HTMLDivElement>, id: string) => {
    if (!canReorder) return;
    setDragChannelId(id);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', id);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>, id: string) => {
    if (!canReorder || !dragChannelId || dragChannelId === id) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (dropTargetId !== id) setDropTargetId(id);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>, targetId: string) => {
    event.preventDefault();
    const sourceId = dragChannelId || event.dataTransfer.getData('text/plain');
    setDragChannelId(null);
    setDropTargetId(null);
    if (!canReorder || !sourceId || sourceId === targetId) return;
    const ids = publicChannels.map((c) => c.id);
    const fromIdx = ids.indexOf(sourceId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = ids.splice(fromIdx, 1);
    if (!moved) return;
    ids.splice(toIdx, 0, moved);
    void commitOrder(ids);
  };

  const startThread = (rootId: string) => {
    if (activeId && activeId !== active) setActive(activeId);
    openThread(rootId);
    send({ type: 'thread', threadId: rootId });
  };

  const canSendInActive =
    !channel ||
    channel.kind !== 'public' ||
    canWriteInChannel(
      channel.writeTiers,
      effectiveTiers,
      channel,
      me ?? undefined,
    );

  const typingUsers = activeId
    ? Object.entries(typingByChannel[activeId] ?? {})
        .filter(([email]) => email !== me)
        .map(([, info]) => info.name)
    : [];

  return (
    <div className={styles.root}>
      {/* Controle segmentado monocromático: Canais | Mensagens + botão + */}
      {section === 'all' ? (
        <div className={styles.segmentedBar}>
          <div
            role="tablist"
            aria-label="Navegação do chat"
            className={styles.segmentedControl}
          >
            <button
              type="button"
              role="tab"
              aria-selected={effectiveScope === 'channels'}
              className={`${styles.segmentBtn} ${effectiveScope === 'channels' ? styles.segmentBtnActive : ''}`}
              onClick={() => {
                setTabOverride({ activeId: active, tab: 'channels' });
                setMode('none');
              }}
            >
              <span>Canais</span>
              {channelUnreadCount > 0 && effectiveScope !== 'channels' ? (
                <span className={styles.segmentUnreadDot} aria-hidden="true" />
              ) : null}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={effectiveScope === 'dms'}
              className={`${styles.segmentBtn} ${effectiveScope === 'dms' ? styles.segmentBtnActive : ''}`}
              onClick={() => {
                setTabOverride({ activeId: active, tab: 'dms' });
                setMode('none');
              }}
            >
              <span>Mensagens</span>
              {dmUnreadCount > 0 ? (
                <span className={styles.segmentUnreadDot} aria-hidden="true" />
              ) : null}
            </button>
          </div>
          <button
            type="button"
            className={styles.createCircleBtn}
            aria-label={
              effectiveScope === 'channels' && canManageChannels
                ? 'Criar novo canal'
                : 'Nova conversa direta'
            }
            title={
              effectiveScope === 'channels' && canManageChannels
                ? 'Criar novo canal'
                : 'Nova conversa direta'
            }
            onClick={handleQuickAdd}
          >
            <Plus size={16} strokeWidth={1.75} aria-hidden={true} />
          </button>
        </div>
      ) : null}

      {/* Superfície limpa de leitura e conversa */}
      <div className={styles.contentSurface}>
        <div className={styles.navBlock}>
          <div className={styles.navScroll}>
            {effectiveScope === 'channels' &&
            canManageChannels &&
            mode === 'channel' ? (
              <form className={styles.inlineForm} onSubmit={submitChannel}>
                <input
                  type="text"
                  className={styles.inlineInput}
                  value={newChannel}
                  onChange={(e) => setNewChannel(e.target.value)}
                  placeholder="nome-do-canal"
                  autoCapitalize="none"
                  maxLength={30}
                  autoFocus
                  aria-label="Nome do novo canal"
                />
                <span className={styles.inlineHint}>
                  Minúsculas, números e hífen. Enter cria.
                </span>
              </form>
            ) : null}

            {effectiveScope === 'dms' && mode === 'person' ? (
              <div className={styles.picker}>
                {others.length === 0 ? (
                  <span className={styles.inlineHint}>
                    Ninguém mais entrou ainda.
                  </span>
                ) : (
                  others.map((person) => (
                    <button
                      key={person.email}
                      type="button"
                      className={styles.pickerRow}
                      onClick={() => {
                        send({ type: 'openDm', email: person.email });
                        setMode('none');
                      }}
                    >
                      <span className={styles.pickerName}>{person.name}</span>
                      <span className={styles.inlineHint}>{person.email}</span>
                    </button>
                  ))
                )}
              </div>
            ) : null}

            <div
              className={styles.list}
              role="tablist"
              aria-label={
                effectiveScope === 'channels'
                  ? 'Canais do servidor'
                  : 'Conversas diretas'
              }
            >
              {visibleList.length === 0 ? (
                <p className={styles.emptySmall}>
                  {effectiveScope === 'channels'
                    ? 'Nenhum canal disponível para o seu cargo.'
                    : 'Nenhuma DM aberta. Clique em + para iniciar.'}
                </p>
              ) : (
                visibleList.map((item) => {
                  const isActive = item.id === activeId;
                  const bold = isActive || item.unread > 0;
                  const isPublic = item.kind === 'public';
                  const restricted = isPublic && isRestrictedChannel(item);
                  const isDragging = dragChannelId === item.id;
                  const isDropTarget = dropTargetId === item.id;

                  return (
                    <div
                      key={item.id}
                      draggable={isPublic && canReorder}
                      onDragStart={(e) =>
                        isPublic && handleDragStart(e, item.id)
                      }
                      onDragOver={(e) => isPublic && handleDragOver(e, item.id)}
                      onDragLeave={() => {
                        if (dropTargetId === item.id) setDropTargetId(null);
                      }}
                      onDrop={(e) => isPublic && handleDrop(e, item.id)}
                      onDragEnd={() => {
                        setDragChannelId(null);
                        setDropTargetId(null);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setContextMenu({
                          item,
                          x: e.clientX,
                          y: e.clientY,
                        });
                      }}
                      className={`${styles.channelRow} ${isDragging ? styles.channelRowDragging : ''} ${isDropTarget ? styles.channelRowDropTarget : ''}`}
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => select(item.id)}
                        className={`${styles.item} ${isActive ? styles.itemActive : ''}`}
                      >
                        {isPublic && canReorder ? (
                          <span
                            className={styles.dragGrip}
                            aria-hidden="true"
                            title="Arraste para reordenar"
                          >
                            <GripVertical size={12} aria-hidden={true} />
                          </span>
                        ) : null}
                        <span className={isPublic ? styles.hash : styles.at}>
                          {isPublic ? (
                            restricted ? (
                              <Lock size={13} aria-hidden={true} />
                            ) : (
                              <Hash size={13} aria-hidden={true} />
                            )
                          ) : (
                            '@'
                          )}
                        </span>
                        <span
                          className={`${styles.itemLabel} ${bold ? styles.itemBold : ''}`}
                        >
                          {channelTitle(item, me)}
                        </span>
                        {item.mentions > 0 ? (
                          <span
                            className={`${styles.badge} ${styles.badgeMention}`}
                          >
                            @{item.mentions}
                          </span>
                        ) : item.unread > 0 ? (
                          <span className={styles.badge}>{item.unread}</span>
                        ) : null}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Conversa ativa */}
        <div className={styles.chatArea}>
          {channel ? (
            <>
              <div className={styles.chatHeader}>
                {thread ? (
                  <>
                    <button
                      type="button"
                      onClick={closeThread}
                      className={styles.back}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      <ArrowLeft size={14} aria-hidden={true} />
                      <span>Voltar</span>
                    </button>
                    <span className={styles.chatTitle}>
                      Thread em {prefix}
                      {title}
                    </span>
                  </>
                ) : (
                  <>
                    <div className={styles.chatHeaderMeta}>
                      <span className={styles.chatTitle}>
                        {prefix}
                        {title}
                      </span>
                      {channel.topic ? (
                        <span className={styles.chatTopic}>
                          {channel.topic}
                        </span>
                      ) : null}
                    </div>
                    <div className={styles.chatHeaderTools}>
                      {pinnedMessages.length > 0 ? (
                        <button
                          type="button"
                          className={`${styles.headerToolBtn} ${pinsOpen ? styles.headerToolBtnActive : ''}`}
                          onClick={() => setPinsOpen((v) => !v)}
                          aria-label="Ver mensagens fixadas"
                          title="Mensagens fixadas"
                        >
                          <Pin size={13} />
                          <span>{pinnedMessages.length}</span>
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className={`${styles.headerToolBtn} ${searchOpen ? styles.headerToolBtnActive : ''}`}
                        onClick={() => {
                          setSearchOpen((v) => !v);
                          if (searchOpen) setSearchQuery('');
                        }}
                        aria-label="Buscar nesta conversa"
                        title="Buscar mensagens, códigos e arquivos"
                      >
                        <Search size={13} />
                      </button>
                    </div>
                  </>
                )}
              </div>

              {!thread && searchOpen ? (
                <div className={styles.searchBar}>
                  <Search size={13} aria-hidden="true" />
                  <input
                    type="search"
                    className={styles.searchInput}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar texto, código ou arquivo…"
                    aria-label="Buscar nesta conversa"
                    autoFocus
                  />
                  {searchQuery ? (
                    <button
                      type="button"
                      className={styles.searchClearBtn}
                      aria-label="Limpar busca"
                      onClick={() => setSearchQuery('')}
                    >
                      <X size={13} />
                    </button>
                  ) : null}
                </div>
              ) : null}

              {!thread && pinsOpen && pinnedMessages.length > 0 ? (
                <div
                  className={styles.pinnedDrawer}
                  aria-label="Mensagens fixadas"
                >
                  <div className={styles.pinnedDrawerHeader}>
                    <span>
                      <Pin size={11} aria-hidden="true" /> Fixadas (
                      {pinnedMessages.length})
                    </span>
                    <button
                      type="button"
                      className={styles.searchClearBtn}
                      aria-label="Fechar mensagens fixadas"
                      onClick={() => setPinsOpen(false)}
                    >
                      <X size={13} />
                    </button>
                  </div>
                  {pinnedMessages.map((pm) => (
                    <div key={pm.id} className={styles.pinnedItem}>
                      <div className={styles.pinnedItemText}>
                        <strong>{pm.author}:</strong>{' '}
                        {pm.text ||
                          pm.poll?.question ||
                          pm.attachments?.[0]?.name ||
                          'Anexo'}
                      </div>
                      <button
                        type="button"
                        className={styles.unpinBtn}
                        onClick={() =>
                          activeId &&
                          send({
                            type: 'pinChat',
                            channel: activeId,
                            messageId: pm.id,
                            pinned: false,
                          })
                        }
                      >
                        Desafixar
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}

              <div ref={listRef} className={styles.messages}>
                {thread ? (
                  groupMessages(thread.messages).map((row) => (
                    <MessageRow
                      key={row.message.id}
                      message={row.message}
                      showHeader={row.showHeader}
                      me={me}
                      token={token}
                      serverId={activeServerId}
                      onReact={(messageId, emoji) =>
                        activeId &&
                        send({
                          type: 'reactChat',
                          channel: activeId,
                          messageId,
                          emoji,
                        })
                      }
                      onVotePoll={(messageId, optionId) =>
                        activeId &&
                        send({
                          type: 'votePoll',
                          channel: activeId,
                          messageId,
                          optionId,
                        })
                      }
                      onEdit={(messageId, text) =>
                        activeId &&
                        send({
                          type: 'editChat',
                          channel: activeId,
                          messageId,
                          text,
                        })
                      }
                      onDelete={(messageId) =>
                        activeId &&
                        send({
                          type: 'deleteChat',
                          channel: activeId,
                          messageId,
                        })
                      }
                    />
                  ))
                ) : rows.length === 0 ? (
                  <p className={styles.empty}>
                    {normalizedSearch
                      ? `Nenhum resultado encontrado para "${searchQuery}".`
                      : `Nenhuma mensagem em ${prefix}${title}. Comece a conversa!`}
                  </p>
                ) : (
                  rows.map((row) => (
                    <MessageRow
                      key={row.message.id}
                      message={row.message}
                      showHeader={row.showHeader}
                      me={me}
                      token={token}
                      serverId={activeServerId}
                      onOpenThread={startThread}
                      onReact={(messageId, emoji) =>
                        activeId &&
                        send({
                          type: 'reactChat',
                          channel: activeId,
                          messageId,
                          emoji,
                        })
                      }
                      onVotePoll={(messageId, optionId) =>
                        activeId &&
                        send({
                          type: 'votePoll',
                          channel: activeId,
                          messageId,
                          optionId,
                        })
                      }
                      onPin={(messageId, pinned) =>
                        activeId &&
                        send({
                          type: 'pinChat',
                          channel: activeId,
                          messageId,
                          pinned,
                        })
                      }
                      onEdit={(messageId, text) =>
                        activeId &&
                        send({
                          type: 'editChat',
                          channel: activeId,
                          messageId,
                          text,
                        })
                      }
                      onDelete={(messageId) =>
                        activeId &&
                        send({
                          type: 'deleteChat',
                          channel: activeId,
                          messageId,
                        })
                      }
                    />
                  ))
                )}
              </div>

              {typingUsers.length > 0 ? (
                <div
                  className={styles.typingBar}
                  role="status"
                  aria-live="polite"
                >
                  <span>
                    {typingUsers.length === 1
                      ? `${typingUsers[0]} está digitando`
                      : `${typingUsers.slice(0, 2).join(', ')} estão digitando`}
                  </span>
                  <span className={styles.typingDots} aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                </div>
              ) : null}

              {error ? (
                <p className={styles.error} role="alert">
                  {errorMessage(error)}
                </p>
              ) : null}

              {!canSendInActive ? (
                <div
                  className={styles.readOnlyNotice}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  <Lock size={13} aria-hidden={true} />
                  <span>{t('chat.readOnlyChannel', { channel: title })}</span>
                </div>
              ) : (
                <Composer
                  placeholder={
                    thread
                      ? 'Responder na thread…'
                      : `Mensagem em ${prefix}${title}...`
                  }
                  channelId={activeId}
                  serverId={activeServerId}
                  token={token}
                  onNotify={onNotify}
                  onTyping={(typing) => {
                    if (!activeId) return;
                    send({ type: 'typing', channel: activeId, typing });
                  }}
                  onSend={(payload) => {
                    if (!activeId) return;
                    setError(null);
                    send({
                      type: 'chat',
                      channel: activeId,
                      text: payload.text,
                      ...(thread ? { threadId: thread.rootId } : {}),
                      ...(payload.attachmentIds?.length
                        ? { attachmentIds: payload.attachmentIds }
                        : {}),
                      ...(payload.poll ? { poll: payload.poll } : {}),
                    });
                  }}
                />
              )}
            </>
          ) : (
            <div className={styles.emptyState}>
              <p className={styles.empty}>
                {effectiveScope === 'dms'
                  ? 'Selecione uma conversa direta para visualizar as mensagens.'
                  : 'Selecione um canal ou conversa direta para visualizar as mensagens.'}
              </p>
              {effectiveScope === 'dms' || dmChannels.length === 0 ? (
                <button
                  type="button"
                  className={styles.emptyActionBtn}
                  onClick={() => {
                    setTabOverride({ activeId: active, tab: 'dms' });
                    toggleCreate('person');
                  }}
                >
                  + Nova conversa direta
                </button>
              ) : null}
            </div>
          )}
        </div>
      </div>

      {contextMenu ? (
        <div
          className={styles.contextMenu}
          style={{ left: contextMenu.x, top: contextMenu.y }}
          role="menu"
          aria-label="Opções da conversa"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            className={styles.contextMenuItem}
            onClick={() => {
              send({ type: 'markRead', channel: contextMenu.item.id });
              setContextMenu(null);
            }}
          >
            Marcar como lido
          </button>
          {contextMenu.item.kind === 'dm' ||
          (canReorder && contextMenu.item.name !== 'geral') ? (
            <button
              type="button"
              role="menuitem"
              className={`${styles.contextMenuItem} ${styles.contextMenuDanger}`}
              onClick={() => {
                send({ type: 'archiveChannel', id: contextMenu.item.id });
                if (active === contextMenu.item.id) setActive('');
                setContextMenu(null);
              }}
            >
              {contextMenu.item.kind === 'dm'
                ? 'Apagar conversa'
                : 'Apagar canal'}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
