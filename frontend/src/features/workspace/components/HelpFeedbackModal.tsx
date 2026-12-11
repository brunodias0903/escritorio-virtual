import {
  AlertCircle,
  Armchair,
  BookOpen,
  Bug,
  Check,
  CheckCircle2,
  ChevronDown,
  Compass,
  Copy,
  FlaskConical,
  GitBranch,
  Globe,
  HelpCircle,
  Lightbulb,
  Link2,
  Lock,
  Megaphone,
  MessageSquare,
  Mic,
  Plus,
  RotateCcw,
  Search,
  Send,
  Server,
  Smartphone,
  Wrench,
} from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  Accordion,
  Button,
  Separator,
  Spinner,
  Tabs,
  Text,
  XStack,
  YStack,
  useMedia,
} from 'tamagui';

import { workspaceApi } from '@/app/api';
import { useThemeStore } from '@/features/theme/themeStore';
import {
  ACCOUNT_TIER_LABELS,
  FEEDBACK_KINDS,
  FEEDBACK_STATUSES,
  canAttachFeedbackMr,
  canProgressFeedback,
  canResolveFeedback,
  canSeeFeedbackMr,
  canViewGlobalFeedback,
  effectiveTiersOf,
  errorMessage,
  suggestedFeedbackBranch,
  type AccountTier,
  type FeedbackItem,
  type FeedbackKind,
  type FeedbackStatus,
  type Session,
} from '@/shared/domain';
import { useI18n, type TranslationKey } from '@/shared/i18n';
import {
  ActionButton,
  EmptyState,
  ModalFrame,
  StatusBadge,
  SurfaceCard,
  TextAreaField,
  TextField,
  type StatusBadgeTone,
} from '@/shared/ui/tamagui';

type Props = {
  session: Session;
  serverId?: string;
  serverName?: string;
  serverTiers?: readonly AccountTier[];
  initialScope?: 'server' | 'all';
  onClose: () => void;
  onNotify: (msg: string) => void;
};

type Tab = 'guide' | 'feedback';

const KIND_KEY: Record<FeedbackKind, TranslationKey> = {
  suggestion: 'feedback.kind.suggestion',
  bug: 'feedback.kind.bug',
  complaint: 'feedback.kind.complaint',
  question: 'feedback.kind.question',
};

const STATUS_KEY: Record<FeedbackStatus, TranslationKey> = {
  open: 'feedback.status.open',
  in_progress: 'feedback.status.in_progress',
  testing: 'feedback.status.testing',
  done: 'feedback.status.done',
  closed: 'feedback.status.closed',
};

const STATUS_TONE: Record<FeedbackStatus, StatusBadgeTone> = {
  open: 'accent',
  in_progress: 'warning',
  testing: 'accent',
  done: 'success',
  closed: 'neutral',
};

type KindPalette = {
  bg: string;
  border: string;
  text: string;
  activeBg: string;
  activeText: string;
  icon: string;
};

/** Paleta semântica das 4 categorias de feedback (Stitch 8A/8B) com contraste WCAG AA nos modos escuro e claro. */
const KIND_PALETTE: Record<
  'dark' | 'light',
  Record<FeedbackKind, KindPalette>
> = {
  dark: {
    suggestion: {
      bg: '#0F2922',
      border: 'rgba(16, 185, 129, 0.45)',
      text: '#34D399',
      activeBg: '#10B981',
      activeText: '#052E22',
      icon: '#10B981',
    },
    bug: {
      bg: '#2D1619',
      border: 'rgba(239, 68, 68, 0.5)',
      text: '#FCA5A5',
      activeBg: '#EF4444',
      activeText: '#FFFFFF',
      icon: '#EF4444',
    },
    complaint: {
      bg: '#2B2112',
      border: 'rgba(245, 158, 11, 0.48)',
      text: '#FCD34D',
      activeBg: '#F59E0B',
      activeText: '#1F1404',
      icon: '#F59E0B',
    },
    question: {
      bg: '#142238',
      border: 'rgba(59, 130, 246, 0.52)',
      text: '#93C5FD',
      activeBg: '#3B82F6',
      activeText: '#FFFFFF',
      icon: '#3B82F6',
    },
  },
  light: {
    suggestion: {
      bg: '#ECFDF5',
      border: 'rgba(5, 150, 105, 0.35)',
      text: '#065F46',
      activeBg: '#059669',
      activeText: '#FFFFFF',
      icon: '#059669',
    },
    bug: {
      bg: '#FEF2F2',
      border: 'rgba(220, 38, 38, 0.35)',
      text: '#991B1B',
      activeBg: '#DC2626',
      activeText: '#FFFFFF',
      icon: '#DC2626',
    },
    complaint: {
      bg: '#FFFBEB',
      border: 'rgba(217, 119, 6, 0.38)',
      text: '#92400E',
      activeBg: '#D97706',
      activeText: '#FFFFFF',
      icon: '#D97706',
    },
    question: {
      bg: '#EFF6FF',
      border: 'rgba(37, 99, 235, 0.35)',
      text: '#1E40AF',
      activeBg: '#2563EB',
      activeText: '#FFFFFF',
      icon: '#2563EB',
    },
  },
};

const renderKindIcon = (
  kind: FeedbackKind,
  size = 14,
  color?: string,
): ReactNode => {
  switch (kind) {
    case 'suggestion':
      return (
        <Lightbulb
          size={size}
          strokeWidth={1.75}
          color={color}
          aria-hidden={true}
        />
      );
    case 'bug':
      return (
        <Bug size={size} strokeWidth={1.75} color={color} aria-hidden={true} />
      );
    case 'complaint':
      return (
        <Megaphone
          size={size}
          strokeWidth={1.75}
          color={color}
          aria-hidden={true}
        />
      );
    case 'question':
      return (
        <HelpCircle
          size={size}
          strokeWidth={1.75}
          color={color}
          aria-hidden={true}
        />
      );
  }
};

function ShortcutBadge({ children }: { children: string }) {
  return (
    <YStack
      paddingHorizontal="$2"
      paddingVertical="$1"
      borderRadius="$sm"
      backgroundColor="$bgSurface"
      borderWidth={1}
      borderColor="$borderSubtle"
    >
      <Text
        fontFamily="$mono"
        fontSize="$1"
        fontWeight="600"
        color="$textPrimary"
      >
        {children}
      </Text>
    </YStack>
  );
}

/**
 * Central de Ajuda & Feedback (Stitch 8A / 8B / 8C):
 * - Folha concêntrica Liquid Glass (`920px`) com seletor segmentado monocromático;
 * - 8A: Nova solicitação com 4 botões semânticos coloridos;
 * - 8B: Lista de tickets com busca, filtros, thread expandida e workflow Dev/QA;
 * - 8C: Grade 2x2 de dúvidas rápidas e atalhos de teclado/gestos.
 */
export function HelpFeedbackModal({
  session,
  serverId = 'default',
  serverName,
  serverTiers,
  initialScope = 'server',
  onClose,
  onNotify,
}: Props) {
  const { t } = useI18n();
  const themeMode = useThemeStore((s) => s.mode);
  const media = useMedia();
  const isMobile = Boolean((media as Record<string, boolean>).mobile);
  const kindColors = KIND_PALETTE[themeMode];

  const tiers =
    serverTiers ??
    effectiveTiersOf(
      session.user.tier ?? 'tester',
      session.user.secondaryTiers,
    );
  const canGlobal = canViewGlobalFeedback(tiers);
  const showMr = canSeeFeedbackMr(tiers);
  const canEditMr = canAttachFeedbackMr(tiers);
  const canResolve = canResolveFeedback(tiers);
  const canProgress = canProgressFeedback(tiers);

  const [tab, setTab] = useState<Tab>('feedback');
  const [scope, setScope] = useState<'server' | 'all'>(
    canGlobal && initialScope === 'all' ? 'all' : 'server',
  );
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<FeedbackStatus | 'all'>('all');
  const [kindFilter, setKindFilter] = useState<FeedbackKind | 'all'>('all');
  const [serverFilter, setServerFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [creating, setCreating] = useState(false);

  const [kind, setKind] = useState<FeedbackKind>('suggestion');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [mrDrafts, setMrDrafts] = useState<Record<string, string>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>(
    {},
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyText = (key: string, value: string, message: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    onNotify(message);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1800);
  };

  useEffect(() => {
    let alive = true;
    void workspaceApi
      .listFeedback(session.token, serverId, scope)
      .then((res) => {
        if (!alive) return;
        setLoading(false);
        if (res.ok) {
          setItems(res.data.items);
        } else {
          setError(errorMessage(res.error));
        }
      });
    return () => {
      alive = false;
    };
  }, [session.token, serverId, scope]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) return;
    setSubmitting(true);
    setError('');
    const res = await workspaceApi.createFeedback(
      session.token,
      {
        kind,
        title: title.trim(),
        description: description.trim(),
      },
      serverId,
    );
    setSubmitting(false);
    if (!res.ok) {
      setError(errorMessage(res.error));
      return;
    }
    setItems((prev) => [res.data.item, ...prev]);
    setTitle('');
    setDescription('');
    setCreating(false);
    onNotify('Solicitação enviada!');
  };

  const handleUpdate = async (
    id: string,
    patch: { status?: FeedbackStatus; mrUrl?: string | null },
  ) => {
    setBusyId(id);
    setError('');
    const res = await workspaceApi.updateFeedback(session.token, id, patch);
    setBusyId(null);
    if (!res.ok) {
      setError(errorMessage(res.error));
      return;
    }
    setItems((prev) => prev.map((it) => (it.id === id ? res.data.item : it)));
  };

  const handleComment = async (id: string, e: FormEvent) => {
    e.preventDefault();
    const body = (commentDrafts[id] ?? '').trim();
    if (!body) return;
    setBusyId(id);
    setError('');
    const res = await workspaceApi.addFeedbackComment(session.token, id, {
      body,
    });
    setBusyId(null);
    if (!res.ok) {
      setError(errorMessage(res.error));
      return;
    }
    setItems((prev) =>
      prev.map((it) =>
        it.id === id
          ? { ...it, comments: [...it.comments, res.data.comment] }
          : it,
      ),
    );
    setCommentDrafts((prev) => ({ ...prev, [id]: '' }));
  };

  const availableServers = Array.from(
    new Map(
      items.map((it) => [
        it.serverId ?? 'default',
        it.serverName ?? it.serverId ?? 'Servidor',
      ]),
    ).entries(),
  );
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filtered = items.filter((it) => {
    if (filter !== 'all' && it.status !== filter) return false;
    if (kindFilter !== 'all' && it.kind !== kindFilter) return false;
    if (
      scope === 'all' &&
      serverFilter !== 'all' &&
      (it.serverId ?? 'default') !== serverFilter
    ) {
      return false;
    }
    if (normalizedQuery) {
      const haystack =
        `${it.ticketKey ?? ''} ${it.title} ${it.description} ${it.authorName} ${it.serverName ?? ''}`.toLowerCase();
      if (!haystack.includes(normalizedQuery)) return false;
    }
    return true;
  });

  const guideItems: Array<{
    icon: ReactNode;
    title: string;
    desc: string;
    footer: ReactNode;
  }> = [
    {
      icon: (
        <Compass
          size={17}
          strokeWidth={1.5}
          color="var(--text-primary)"
          aria-hidden={true}
        />
      ),
      title: t('help.guide.moveTitle'),
      desc: 'Use WASD ou as setas para andar. Para explorar o mapa sem mover o personagem, arraste com 2 dedos no touchpad (ou arraste na tela) — ao andar, a câmera centraliza em você.',
      footer: (
        <XStack alignItems="center" flexWrap="wrap" gap="$1.5">
          <ShortcutBadge>W A S D</ShortcutBadge>
          <Text fontFamily="$body" fontSize="$1" color="$textMuted">
            ou
          </Text>
          <ShortcutBadge>↑ ↓ ← →</ShortcutBadge>
          <ShortcutBadge>2 dedos / arrastar</ShortcutBadge>
        </XStack>
      ),
    },
    {
      icon: (
        <Armchair
          size={17}
          strokeWidth={1.5}
          color="var(--text-primary)"
          aria-hidden={true}
        />
      ),
      title: t('help.guide.desksTitle'),
      desc: t('help.guide.desksDesc'),
      footer: <ShortcutBadge>1-clique no balão da mesa</ShortcutBadge>,
    },
    {
      icon: (
        <Mic
          size={17}
          strokeWidth={1.5}
          color="var(--text-primary)"
          aria-hidden={true}
        />
      ),
      title: t('help.guide.callsTitle'),
      desc: t('help.guide.callsDesc'),
      footer: (
        <XStack alignItems="center" flexWrap="wrap" gap="$1.5">
          <ShortcutBadge>^ ou segurar</ShortcutBadge>
          <Text fontFamily="$body" fontSize="$1" color="$textMuted">
            para trocar dispositivos
          </Text>
        </XStack>
      ),
    },
    {
      icon: (
        <Smartphone
          size={17}
          strokeWidth={1.5}
          color="var(--text-primary)"
          aria-hidden={true}
        />
      ),
      title: t('help.guide.pwaTitle'),
      desc: t('help.guide.pwaDesc'),
      footer: <ShortcutBadge>PWA · iOS &amp; Android</ShortcutBadge>,
    },
  ];

  return (
    <ModalFrame
      title={t('help.modal.title')}
      subtitle="Tire dúvidas rápidas sobre o escritório ou acompanhe sugestões e melhorias."
      icon={
        <HelpCircle
          size={18}
          strokeWidth={1.5}
          color="var(--text-primary)"
          aria-hidden={true}
        />
      }
      maxWidth={920}
      height="min(720px, 88dvh)"
      noPadding
      bodyScroll={false}
      onClose={onClose}
      headerActions={
        tab === 'feedback' && !creating ? (
          <ActionButton
            size="sm"
            icon={<Plus size={14} strokeWidth={1.75} aria-hidden={true} />}
            onPress={() => setCreating(true)}
          >
            {t('feedback.new')}
          </ActionButton>
        ) : undefined
      }
    >
      <Tabs
        value={tab}
        onValueChange={(val) => {
          setTab(val as Tab);
          if (val === 'guide') setCreating(false);
        }}
        orientation="horizontal"
        flexDirection="column"
        flex={1}
        minHeight={0}
        padding={isMobile ? '$3' : '$4'}
        gap="$3.5"
        overflow="hidden"
      >
        {/* Barra superior: seletor segmentado monocromático + escopo */}
        <XStack
          alignItems="center"
          justifyContent="space-between"
          gap="$3"
          flexWrap="wrap"
          flexShrink={0}
        >
          <Tabs.List
            backgroundColor="$bgSurfaceSubtle"
            padding={4}
            borderRadius="$pill"
            borderWidth={1}
            borderColor="$borderSubtle"
            gap="$1"
            flex={isMobile ? 1 : undefined}
            width={
              isMobile ? '100%' : canGlobal && tab === 'feedback' ? 440 : '100%'
            }
          >
            <Tabs.Tab
              value="feedback"
              flex={1}
              minHeight={36}
              paddingHorizontal={isMobile ? '$2' : '$3'}
              paddingVertical="$1.5"
              borderRadius="$pill"
              backgroundColor={tab === 'feedback' ? '$accent' : 'transparent'}
              borderWidth={0}
              cursor="pointer"
              minWidth={0}
            >
              <XStack
                alignItems="center"
                justifyContent="center"
                gap="$1.5"
                minWidth={0}
              >
                <MessageSquare
                  size={14}
                  strokeWidth={1.5}
                  color={
                    tab === 'feedback'
                      ? 'var(--on-primary)'
                      : 'var(--text-muted)'
                  }
                  aria-hidden={true}
                />
                <Text
                  fontFamily="$body"
                  fontSize={isMobile ? '$2' : '$3'}
                  fontWeight="600"
                  color={tab === 'feedback' ? '$onPrimary' : '$textMuted'}
                  whiteSpace={isMobile ? 'normal' : 'nowrap'}
                  textAlign="center"
                >
                  {isMobile
                    ? `Feedback (${items.length})`
                    : `${t('help.tab.feedback')} (${items.length})`}
                </Text>
              </XStack>
            </Tabs.Tab>

            <Tabs.Tab
              value="guide"
              flex={1}
              minHeight={36}
              paddingHorizontal={isMobile ? '$2' : '$3'}
              paddingVertical="$1.5"
              borderRadius="$pill"
              backgroundColor={tab === 'guide' ? '$accent' : 'transparent'}
              borderWidth={0}
              cursor="pointer"
              minWidth={0}
            >
              <XStack
                alignItems="center"
                justifyContent="center"
                gap="$1.5"
                minWidth={0}
              >
                <BookOpen
                  size={14}
                  strokeWidth={1.5}
                  color={
                    tab === 'guide' ? 'var(--on-primary)' : 'var(--text-muted)'
                  }
                  aria-hidden={true}
                />
                <Text
                  fontFamily="$body"
                  fontSize={isMobile ? '$2' : '$3'}
                  fontWeight="600"
                  color={tab === 'guide' ? '$onPrimary' : '$textMuted'}
                  whiteSpace={isMobile ? 'normal' : 'nowrap'}
                  textAlign="center"
                >
                  {isMobile ? 'Dúvidas' : t('help.tab.guide')}
                </Text>
              </XStack>
            </Tabs.Tab>
          </Tabs.List>

          {canGlobal && tab === 'feedback' && !creating ? (
            <XStack gap="$1.5" alignItems="center">
              <Button
                paddingHorizontal="$3"
                paddingVertical="$1.5"
                minHeight={32}
                borderRadius="$pill"
                backgroundColor={
                  scope === 'server' ? '$bgSurfaceSubtle' : 'transparent'
                }
                borderColor={
                  scope === 'server' ? '$borderSubtle' : 'transparent'
                }
                borderWidth={1}
                cursor="pointer"
                onPress={() => {
                  if (scope !== 'server') {
                    setLoading(true);
                    setError('');
                    setScope('server');
                  }
                  setServerFilter('all');
                }}
              >
                <XStack alignItems="center" gap="$1.5">
                  <Server
                    size={13}
                    strokeWidth={1.5}
                    color={
                      scope === 'server'
                        ? 'var(--text-primary)'
                        : 'var(--text-muted)'
                    }
                    aria-hidden={true}
                  />
                  <Text
                    fontFamily="$body"
                    fontSize="$2"
                    fontWeight={scope === 'server' ? '600' : '500'}
                    color={scope === 'server' ? '$textPrimary' : '$textMuted'}
                  >
                    Este servidor
                  </Text>
                </XStack>
              </Button>
              <Button
                paddingHorizontal="$3"
                paddingVertical="$1.5"
                minHeight={32}
                borderRadius="$pill"
                backgroundColor={
                  scope === 'all' ? '$bgSurfaceSubtle' : 'transparent'
                }
                borderColor={scope === 'all' ? '$borderSubtle' : 'transparent'}
                borderWidth={1}
                cursor="pointer"
                onPress={() => {
                  if (scope !== 'all') {
                    setLoading(true);
                    setError('');
                    setScope('all');
                  }
                }}
              >
                <XStack alignItems="center" gap="$1.5">
                  <Globe
                    size={13}
                    strokeWidth={1.5}
                    color={
                      scope === 'all'
                        ? 'var(--text-primary)'
                        : 'var(--text-muted)'
                    }
                    aria-hidden={true}
                  />
                  <Text
                    fontFamily="$body"
                    fontSize="$2"
                    fontWeight={scope === 'all' ? '600' : '500'}
                    color={scope === 'all' ? '$textPrimary' : '$textMuted'}
                  >
                    Todos
                  </Text>
                </XStack>
              </Button>
            </XStack>
          ) : null}
        </XStack>

        {error ? (
          <SurfaceCard
            variant="danger"
            padding="$3"
            flexDirection="row"
            alignItems="center"
            gap="$2"
            flexShrink={0}
          >
            <AlertCircle
              size={15}
              color="var(--danger-text)"
              aria-hidden={true}
            />
            <Text fontFamily="$body" fontSize="$3" color="$dangerText" flex={1}>
              {error}
            </Text>
          </SurfaceCard>
        ) : null}

        {/* Superfície interna concêntrica limpa (16px) */}
        <YStack
          flex={1}
          minHeight={0}
          backgroundColor="$bgSurface"
          borderRadius="$lg"
          borderWidth={1}
          borderColor="$borderSubtle"
          padding={isMobile ? '$3.5' : '$5'}
          gap="$4"
          style={{
            overflowY: 'auto',
            overflowX: 'hidden',
            overscrollBehavior: 'contain',
          }}
        >
          {tab === 'guide' ? (
            /* 8C: Grade 2x2 de dúvidas rápidas e atalhos */
            <XStack flexWrap="wrap" gap="$3.5">
              {guideItems.map((card) => (
                <YStack
                  key={card.title}
                  flexBasis={isMobile ? '100%' : '47%'}
                  flexGrow={1}
                  minWidth={260}
                  padding="$4"
                  borderRadius="$lg"
                  backgroundColor="$bgSurfaceElevated"
                  borderWidth={1}
                  borderColor="$borderSubtle"
                  justifyContent="space-between"
                  gap="$3.5"
                >
                  <YStack gap="$2.5">
                    <XStack alignItems="center" gap="$2.5">
                      <YStack
                        width={36}
                        height={36}
                        borderRadius="$pill"
                        backgroundColor="$bgSurfaceSubtle"
                        borderWidth={1}
                        borderColor="$borderSubtle"
                        alignItems="center"
                        justifyContent="center"
                        flexShrink={0}
                      >
                        {card.icon}
                      </YStack>
                      <Text
                        fontFamily="$heading"
                        fontSize="$4"
                        fontWeight="600"
                        color="$textPrimary"
                        flex={1}
                      >
                        {card.title}
                      </Text>
                    </XStack>
                    <Text
                      fontFamily="$body"
                      fontSize="$3"
                      color="$textMuted"
                      lineHeight="19px"
                    >
                      {card.desc}
                    </Text>
                  </YStack>
                  {card.footer}
                </YStack>
              ))}
            </XStack>
          ) : creating ? (
            /* 8A: Nova solicitação (foco limpo + 4 pílulas coloridas por tipo) */
            <form
              onSubmit={(e) => void handleCreate(e)}
              style={{ display: 'flex', flexDirection: 'column', gap: 18 }}
            >
              <XStack
                alignItems="center"
                justifyContent="space-between"
                gap="$3"
                paddingBottom="$3.5"
                borderBottomWidth={1}
                borderBottomColor="$borderSubtle"
              >
                <YStack flex={1} gap="$0.5">
                  <Text
                    fontFamily="$heading"
                    fontSize="$5"
                    fontWeight="600"
                    color="$textPrimary"
                  >
                    Nova solicitação
                  </Text>
                  <Text fontFamily="$body" fontSize="$3" color="$textMuted">
                    Escolha a categoria e descreva sua ideia, problema ou dúvida
                    para a equipe.
                  </Text>
                </YStack>
                <ActionButton
                  variant="secondary"
                  size="sm"
                  onPress={() => setCreating(false)}
                >
                  {t('common.cancel')}
                </ActionButton>
              </XStack>

              <YStack gap="$2">
                <Text
                  fontFamily="$body"
                  fontSize="$2"
                  fontWeight="600"
                  color="$textMuted"
                  textTransform="uppercase"
                  letterSpacing={0.5}
                >
                  Tipo de solicitação
                </Text>
                <XStack gap="$2" flexWrap="wrap">
                  {FEEDBACK_KINDS.map((k) => {
                    const active = kind === k;
                    const p = kindColors[k];
                    return (
                      <Button
                        key={k}
                        flex={1}
                        minWidth={130}
                        minHeight={42}
                        paddingHorizontal="$3"
                        paddingVertical="$2"
                        borderRadius="$lg"
                        borderWidth={1}
                        aria-pressed={active}
                        cursor="pointer"
                        style={{
                          backgroundColor: active ? p.activeBg : p.bg,
                          borderColor: active ? p.activeBg : p.border,
                          boxShadow: active
                            ? `0 0 0 2px ${p.border}`
                            : undefined,
                        }}
                        onPress={() => setKind(k)}
                      >
                        <XStack
                          alignItems="center"
                          justifyContent="center"
                          gap="$2"
                        >
                          {renderKindIcon(
                            k,
                            15,
                            active ? p.activeText : p.icon,
                          )}
                          <Text
                            fontFamily="$body"
                            fontSize="$3"
                            fontWeight="600"
                            style={{ color: active ? p.activeText : p.text }}
                          >
                            {t(KIND_KEY[k])}
                          </Text>
                        </XStack>
                      </Button>
                    );
                  })}
                </XStack>
              </YStack>

              <YStack gap="$3">
                <TextField
                  id="feedback-title"
                  label="Título"
                  value={title}
                  onChangeText={setTitle}
                  placeholder={t('feedback.form.titlePlaceholder')}
                  maxLength={120}
                  required
                />
                <TextAreaField
                  id="feedback-desc"
                  label="Descrição"
                  value={description}
                  onChangeText={setDescription}
                  placeholder={t('feedback.form.descriptionPlaceholder')}
                  maxLength={2000}
                  numberOfLines={4}
                  required
                />
              </YStack>

              <XStack
                alignItems="center"
                justifyContent="space-between"
                gap="$3"
                flexWrap="wrap"
                paddingTop="$3"
                borderTopWidth={1}
                borderTopColor="$borderSubtle"
              >
                <XStack alignItems="center" gap="$2">
                  <Text fontFamily="$body" fontSize="$2" color="$textMuted">
                    Destino:
                  </Text>
                  <YStack
                    paddingHorizontal="$2.5"
                    paddingVertical="$1"
                    borderRadius="$pill"
                    backgroundColor="$bgSurfaceElevated"
                    borderWidth={1}
                    borderColor="$borderSubtle"
                  >
                    <Text
                      fontFamily="$body"
                      fontSize="$2"
                      fontWeight="500"
                      color="$textPrimary"
                    >
                      {serverName || 'Escritório Virtual'}
                    </Text>
                  </YStack>
                </XStack>

                <ActionButton
                  type="submit"
                  size="md"
                  loading={submitting}
                  icon={<Send size={14} strokeWidth={1.5} aria-hidden={true} />}
                >
                  {submitting ? t('common.sending') : 'Enviar solicitação'}
                </ActionButton>
              </XStack>
            </form>
          ) : (
            /* 8B: Busca compacta + filtros + tickets expansíveis */
            <YStack gap="$3.5">
              <XStack
                gap="$2"
                flexWrap="wrap"
                alignItems="center"
                paddingBottom="$3"
                borderBottomWidth={1}
                borderBottomColor="$borderSubtle"
              >
                <XStack
                  flex={1}
                  minWidth={220}
                  alignItems="center"
                  gap="$2"
                  paddingHorizontal="$3"
                  minHeight={36}
                  borderRadius="$pill"
                  backgroundColor="$bgSurfaceElevated"
                  borderWidth={1}
                  borderColor="$borderSubtle"
                >
                  <Search
                    size={14}
                    strokeWidth={1.5}
                    color="var(--text-muted)"
                    aria-hidden={true}
                  />
                  <input
                    id="feedback-search"
                    type="search"
                    aria-label="Buscar solicitações"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar por título, autor, ticket..."
                    style={{
                      flex: 1,
                      width: '100%',
                      background: 'transparent',
                      border: 0,
                      outline: 'none',
                      color: 'var(--text-primary)',
                      fontSize: isMobile ? 16 : 13,
                      padding: '6px 0',
                    }}
                  />
                </XStack>

                <select
                  aria-label="Filtrar por tipo"
                  value={kindFilter}
                  onChange={(e) =>
                    setKindFilter(e.target.value as FeedbackKind | 'all')
                  }
                  style={{
                    height: isMobile ? 42 : 36,
                    padding: '0 12px',
                    borderRadius: 9999,
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-surface-elevated)',
                    color: 'var(--text-primary)',
                    fontSize: isMobile ? 16 : 12.5,
                    fontWeight: 500,
                    maxWidth: '100%',
                  }}
                >
                  <option value="all">Todos os tipos</option>
                  {FEEDBACK_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {t(KIND_KEY[k])}
                    </option>
                  ))}
                </select>

                {scope === 'all' && availableServers.length > 0 ? (
                  <select
                    aria-label="Filtrar por servidor"
                    value={serverFilter}
                    onChange={(e) => setServerFilter(e.target.value)}
                    style={{
                      height: isMobile ? 42 : 36,
                      padding: '0 12px',
                      borderRadius: 9999,
                      border: '1px solid var(--border-subtle)',
                      background: 'var(--bg-surface-elevated)',
                      color: 'var(--text-primary)',
                      fontSize: isMobile ? 16 : 12.5,
                      fontWeight: 500,
                      maxWidth: '100%',
                    }}
                  >
                    <option value="all">Todos os servidores</option>
                    {availableServers.map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                ) : null}

                <XStack
                  gap="$1.5"
                  flexWrap="wrap"
                  alignItems="center"
                  width="100%"
                  minWidth={0}
                >
                  <Button
                    paddingHorizontal="$3"
                    paddingVertical="$1.5"
                    minHeight={30}
                    borderRadius="$pill"
                    backgroundColor={
                      filter === 'all' ? '$accent' : '$bgSurfaceElevated'
                    }
                    borderColor={filter === 'all' ? '$accent' : '$borderSubtle'}
                    borderWidth={1}
                    cursor="pointer"
                    onPress={() => setFilter('all')}
                  >
                    <Text
                      fontFamily="$body"
                      fontSize="$2"
                      fontWeight="600"
                      color={filter === 'all' ? '$onPrimary' : '$textMuted'}
                    >
                      {t('feedback.status.all')}
                    </Text>
                  </Button>
                  {FEEDBACK_STATUSES.map((st) => {
                    const active = filter === st;
                    return (
                      <Button
                        key={st}
                        paddingHorizontal="$3"
                        paddingVertical="$1.5"
                        minHeight={30}
                        borderRadius="$pill"
                        backgroundColor={
                          active ? '$accent' : '$bgSurfaceElevated'
                        }
                        borderColor={active ? '$accent' : '$borderSubtle'}
                        borderWidth={1}
                        cursor="pointer"
                        onPress={() => setFilter(st)}
                      >
                        <Text
                          fontFamily="$body"
                          fontSize="$2"
                          fontWeight="600"
                          color={active ? '$onPrimary' : '$textMuted'}
                        >
                          {t(STATUS_KEY[st])}
                        </Text>
                      </Button>
                    );
                  })}
                </XStack>
              </XStack>

              {loading ? (
                <XStack
                  alignItems="center"
                  justifyContent="center"
                  padding="$6"
                  gap="$2"
                >
                  <Spinner size="small" color="$accent" />
                  <Text fontFamily="$body" fontSize="$3" color="$textMuted">
                    {t('common.loading')}
                  </Text>
                </XStack>
              ) : filtered.length === 0 ? (
                <EmptyState
                  icon={
                    <MessageSquare
                      size={20}
                      color="var(--text-muted)"
                      aria-hidden={true}
                    />
                  }
                  title={t('feedback.empty')}
                  description="Use o botão '+ Nova solicitação' no topo para enviar uma sugestão, relatar um bug ou tirar uma dúvida."
                />
              ) : (
                <Accordion type="single" collapsible gap="$2.5">
                  {filtered.map((item) => {
                    const mrDraft = mrDrafts[item.id] ?? item.mrUrl ?? '';
                    const commentDraft = commentDrafts[item.id] ?? '';
                    const busy = busyId === item.id;
                    const ticketTag =
                      item.ticketKey ??
                      `EV-${item.id.slice(0, 6).toUpperCase()}`;
                    const branchName = suggestedFeedbackBranch(item);
                    const kp = kindColors[item.kind];

                    return (
                      <Accordion.Item
                        key={item.id}
                        value={item.id}
                        borderRadius="$lg"
                        borderWidth={1}
                        borderColor="$borderSubtle"
                        backgroundColor="$bgSurfaceElevated"
                        overflow="hidden"
                      >
                        <Accordion.Trigger
                          backgroundColor="transparent"
                          borderWidth={0}
                          padding="$3.5"
                        >
                          {({ open }: { open: boolean }) => (
                            <XStack
                              alignItems="flex-start"
                              justifyContent="space-between"
                              gap="$3"
                              width="100%"
                            >
                              <YStack
                                flex={1}
                                gap="$1.5"
                                alignItems="flex-start"
                              >
                                <XStack
                                  gap="$1.5"
                                  flexWrap="wrap"
                                  alignItems="center"
                                >
                                  <YStack
                                    paddingHorizontal="$2"
                                    paddingVertical={2}
                                    borderRadius="$pill"
                                    backgroundColor="$bgSurface"
                                    borderWidth={1}
                                    borderColor="$borderSubtle"
                                  >
                                    <Text
                                      fontFamily="$mono"
                                      fontSize="$1"
                                      fontWeight="600"
                                      color="$textPrimary"
                                    >
                                      {ticketTag}
                                    </Text>
                                  </YStack>
                                  {scope === 'all' ? (
                                    <StatusBadge
                                      tone="accent"
                                      icon={
                                        <Server size={11} aria-hidden={true} />
                                      }
                                    >
                                      {item.serverName ??
                                        item.serverId ??
                                        'Servidor'}
                                    </StatusBadge>
                                  ) : null}
                                  <XStack
                                    alignItems="center"
                                    gap="$1"
                                    paddingHorizontal="$2.5"
                                    paddingVertical={2}
                                    borderRadius="$pill"
                                    borderWidth={1}
                                    style={{
                                      backgroundColor: kp.bg,
                                      borderColor: kp.border,
                                    }}
                                  >
                                    {renderKindIcon(item.kind, 11, kp.icon)}
                                    <Text
                                      fontFamily="$body"
                                      fontSize="$1"
                                      fontWeight="600"
                                      style={{ color: kp.text }}
                                    >
                                      {t(KIND_KEY[item.kind])}
                                    </Text>
                                  </XStack>
                                  <StatusBadge tone={STATUS_TONE[item.status]}>
                                    {t(STATUS_KEY[item.status])}
                                  </StatusBadge>
                                  {showMr && item.mrUrl ? (
                                    <StatusBadge
                                      tone="accent"
                                      icon={
                                        <GitBranch
                                          size={11}
                                          aria-hidden={true}
                                        />
                                      }
                                    >
                                      MR
                                    </StatusBadge>
                                  ) : null}
                                </XStack>
                                <Text
                                  fontFamily="$heading"
                                  fontSize="$4"
                                  fontWeight="600"
                                  color="$textPrimary"
                                  textAlign="left"
                                >
                                  {item.title}
                                </Text>
                                <Text
                                  fontFamily="$body"
                                  fontSize="$2"
                                  color="$textMuted"
                                >
                                  {item.authorName} ·{' '}
                                  {new Date(item.createdAt).toLocaleDateString(
                                    'pt-BR',
                                  )}{' '}
                                  ·{' '}
                                  {t('feedback.comments.count', {
                                    count: item.comments.length,
                                  })}
                                </Text>
                              </YStack>
                              <YStack
                                width={30}
                                height={30}
                                borderRadius="$pill"
                                backgroundColor="$bgSurface"
                                borderWidth={1}
                                borderColor="$borderSubtle"
                                alignItems="center"
                                justifyContent="center"
                                flexShrink={0}
                              >
                                <ChevronDown
                                  size={15}
                                  strokeWidth={1.5}
                                  color="var(--text-muted)"
                                  aria-hidden={true}
                                  style={{
                                    transform: open
                                      ? 'rotate(180deg)'
                                      : 'rotate(0deg)',
                                    transition: 'transform 160ms ease',
                                  }}
                                />
                              </YStack>
                            </XStack>
                          )}
                        </Accordion.Trigger>

                        <Accordion.Content
                          backgroundColor="$bgSurfaceElevated"
                          paddingHorizontal="$3.5"
                          paddingTop={0}
                          paddingBottom="$3.5"
                        >
                          <YStack gap="$3">
                            <Separator
                              flex={0}
                              width="100%"
                              borderColor="$borderSubtle"
                            />

                            <Text
                              fontFamily="$body"
                              fontSize="$3"
                              color="$textBody"
                              lineHeight="20px"
                            >
                              {item.description}
                            </Text>

                            {showMr ? (
                              <YStack
                                padding="$3"
                                borderRadius="$md"
                                backgroundColor="$bgSurface"
                                borderWidth={1}
                                borderColor="$borderSubtle"
                                gap="$2.5"
                              >
                                <XStack
                                  alignItems="center"
                                  justifyContent="space-between"
                                  gap="$2"
                                  flexWrap="wrap"
                                >
                                  <XStack
                                    alignItems="center"
                                    gap="$2"
                                    flexWrap="wrap"
                                  >
                                    <Text
                                      fontFamily="$body"
                                      fontSize="$2"
                                      color="$textMuted"
                                    >
                                      Branch sugerida:
                                    </Text>
                                    <Text
                                      fontFamily="$mono"
                                      fontSize="$2"
                                      color="$textPrimary"
                                      backgroundColor="$bgSurfaceElevated"
                                      borderWidth={1}
                                      borderColor="$borderSubtle"
                                      paddingHorizontal="$2"
                                      paddingVertical="$0.5"
                                      borderRadius="$sm"
                                    >
                                      {branchName}
                                    </Text>
                                  </XStack>
                                  <ActionButton
                                    variant="secondary"
                                    size="sm"
                                    icon={
                                      copiedKey === `branch:${item.id}` ? (
                                        <Check size={12} aria-hidden={true} />
                                      ) : (
                                        <Copy size={12} aria-hidden={true} />
                                      )
                                    }
                                    onPress={() =>
                                      copyText(
                                        `branch:${item.id}`,
                                        branchName,
                                        `Branch ${branchName} copiada!`,
                                      )
                                    }
                                  >
                                    {copiedKey === `branch:${item.id}`
                                      ? 'Copiado'
                                      : 'Copiar'}
                                  </ActionButton>
                                </XStack>

                                {item.mrUrl ? (
                                  <XStack alignItems="center" gap="$1.5">
                                    <Link2
                                      size={13}
                                      color="var(--text-muted)"
                                      aria-hidden={true}
                                    />
                                    <a
                                      href={item.mrUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      style={{
                                        color: 'var(--accent-link)',
                                        fontSize: 12.5,
                                        wordBreak: 'break-all',
                                      }}
                                    >
                                      {t('feedback.mr.view')}: {item.mrUrl}
                                    </a>
                                  </XStack>
                                ) : null}

                                {canEditMr ? (
                                  <XStack
                                    gap="$2"
                                    flexWrap="wrap"
                                    alignItems="center"
                                  >
                                    <YStack flex={1} minWidth={200}>
                                      <TextField
                                        id={`mr-url-${item.id}`}
                                        compact
                                        value={mrDraft}
                                        placeholder={t(
                                          'feedback.mr.placeholder',
                                        )}
                                        onChangeText={(val) =>
                                          setMrDrafts((prev) => ({
                                            ...prev,
                                            [item.id]: val,
                                          }))
                                        }
                                      />
                                    </YStack>
                                    <ActionButton
                                      variant="secondary"
                                      size="sm"
                                      disabled={busy || !mrDraft.trim()}
                                      onPress={() =>
                                        void handleUpdate(item.id, {
                                          mrUrl: mrDraft.trim(),
                                          status: 'in_progress',
                                        })
                                      }
                                    >
                                      {t('feedback.mr.saveProgress')}
                                    </ActionButton>
                                    <ActionButton
                                      variant="secondary"
                                      size="sm"
                                      disabled={busy || !mrDraft.trim()}
                                      onPress={() =>
                                        void handleUpdate(item.id, {
                                          mrUrl: mrDraft.trim(),
                                          status: 'testing',
                                        })
                                      }
                                    >
                                      {t('feedback.mr.saveTesting')}
                                    </ActionButton>
                                  </XStack>
                                ) : null}
                              </YStack>
                            ) : null}

                            {canProgress || canResolve ? (
                              <XStack
                                alignItems="center"
                                justifyContent="space-between"
                                gap="$2"
                                flexWrap="wrap"
                              >
                                <XStack gap="$2" flexWrap="wrap">
                                  {canProgress &&
                                  item.status !== 'in_progress' ? (
                                    <ActionButton
                                      variant="secondary"
                                      size="sm"
                                      disabled={busy}
                                      icon={
                                        <Wrench size={13} aria-hidden={true} />
                                      }
                                      onPress={() =>
                                        void handleUpdate(item.id, {
                                          status: 'in_progress',
                                        })
                                      }
                                    >
                                      {t('feedback.action.inProgress')}
                                    </ActionButton>
                                  ) : null}
                                  {canProgress && item.status !== 'testing' ? (
                                    <ActionButton
                                      variant="secondary"
                                      size="sm"
                                      disabled={busy}
                                      icon={
                                        <FlaskConical
                                          size={13}
                                          aria-hidden={true}
                                        />
                                      }
                                      onPress={() =>
                                        void handleUpdate(item.id, {
                                          status: 'testing',
                                        })
                                      }
                                    >
                                      {t('feedback.action.testing')}
                                    </ActionButton>
                                  ) : null}
                                  {canResolve && item.status !== 'done' ? (
                                    <ActionButton
                                      size="sm"
                                      disabled={busy}
                                      icon={
                                        <CheckCircle2
                                          size={13}
                                          aria-hidden={true}
                                        />
                                      }
                                      onPress={() =>
                                        void handleUpdate(item.id, {
                                          status: 'done',
                                        })
                                      }
                                    >
                                      {t('feedback.action.markDone')}
                                    </ActionButton>
                                  ) : null}
                                  {canResolve &&
                                  (item.status === 'done' ||
                                    item.status === 'closed') ? (
                                    <ActionButton
                                      variant="secondary"
                                      size="sm"
                                      disabled={busy}
                                      icon={
                                        <RotateCcw
                                          size={13}
                                          aria-hidden={true}
                                        />
                                      }
                                      onPress={() =>
                                        void handleUpdate(item.id, {
                                          status: 'open',
                                        })
                                      }
                                    >
                                      {t('feedback.action.reopen')}
                                    </ActionButton>
                                  ) : null}
                                </XStack>
                                {canResolve && item.status !== 'closed' ? (
                                  <ActionButton
                                    variant="danger"
                                    size="sm"
                                    disabled={busy}
                                    icon={<Lock size={13} aria-hidden={true} />}
                                    onPress={() =>
                                      void handleUpdate(item.id, {
                                        status: 'closed',
                                      })
                                    }
                                  >
                                    {t('feedback.action.close')}
                                  </ActionButton>
                                ) : null}
                              </XStack>
                            ) : null}

                            <YStack gap="$2">
                              {item.comments.map((c) => (
                                <YStack
                                  key={c.id}
                                  padding="$2.5"
                                  borderRadius="$md"
                                  backgroundColor="$bgSurface"
                                  borderWidth={1}
                                  borderColor="$borderSubtle"
                                  gap="$1"
                                >
                                  <XStack alignItems="center" gap="$2">
                                    <Text
                                      fontFamily="$body"
                                      fontSize="$2"
                                      fontWeight="600"
                                      color="$textPrimary"
                                    >
                                      {c.authorName}
                                    </Text>
                                    <StatusBadge tone="neutral">
                                      {ACCOUNT_TIER_LABELS[c.authorTier]}
                                    </StatusBadge>
                                  </XStack>
                                  <Text
                                    fontFamily="$body"
                                    fontSize="$3"
                                    color="$textSecondary"
                                  >
                                    {c.body}
                                  </Text>
                                </YStack>
                              ))}

                              <form
                                onSubmit={(e) => void handleComment(item.id, e)}
                              >
                                <XStack gap="$2" alignItems="center">
                                  <YStack flex={1}>
                                    <TextField
                                      id={`comment-${item.id}`}
                                      compact
                                      value={commentDraft}
                                      maxLength={1000}
                                      placeholder={t(
                                        'feedback.comments.placeholder',
                                      )}
                                      onChangeText={(val) =>
                                        setCommentDrafts((prev) => ({
                                          ...prev,
                                          [item.id]: val,
                                        }))
                                      }
                                    />
                                  </YStack>
                                  <ActionButton
                                    type="submit"
                                    size="sm"
                                    disabled={busy || !commentDraft.trim()}
                                    icon={<Send size={13} aria-hidden={true} />}
                                  >
                                    {t('common.send')}
                                  </ActionButton>
                                </XStack>
                              </form>
                            </YStack>
                          </YStack>
                        </Accordion.Content>
                      </Accordion.Item>
                    );
                  })}
                </Accordion>
              )}
            </YStack>
          )}
        </YStack>
      </Tabs>
    </ModalFrame>
  );
}
