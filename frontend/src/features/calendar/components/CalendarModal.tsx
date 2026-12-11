import {
  Building2,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  HelpCircle,
  MapPin,
  Plus,
  RefreshCw,
  Repeat,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { calendarApi } from '@/app/api';
import { useDeskStore } from '@/features/desks/model/deskStore';
import {
  errorMessage,
  formatRecurrenceSummary,
  listBookableSpaces,
  normalizeEmail,
  type AttendeeRsvpStatus,
  type BookableSpaceAvailability,
  type CalendarEvent,
  type MapId,
  type MeetingMode,
  type Person,
  type Session,
} from '@/shared/domain';

import {
  buildMonthDays,
  buildWeekDays,
  computeRangeForView,
  formatTimeLabel,
  formatTimeRange,
  itemsForDay,
  mergeCalendarItems,
  parseLocalDateTime,
  shiftAnchor,
  startOfLocalDay,
  toLocalDateInput,
  toLocalTimeInput,
  type CalendarViewMode,
  type UnifiedCalendarItem,
} from '../model/calendarGrid';
import { useCalendarStore } from '../model/calendarStore';
import {
  MEETING_REMINDER_OPTIONS,
  formatReminderLabel,
  isReminderOption,
} from '../model/meetingReminder';
import styles from './CalendarModal.module.css';
import { MeetingChatPanel } from './MeetingChatPanel';
import { SpacePreviewThumb } from './SpacePreviewThumb';

const RSVP_LABELS: Record<AttendeeRsvpStatus, string> = {
  accepted: 'Aceitou',
  maybe: 'Talvez',
  declined: 'Recusou',
  pending: 'Pendente',
};

type Props = {
  session: Session;
  serverId: string;
  serverName: string;
  canManageAll: boolean;
  people: readonly Person[];
  onGoToSpace: (map: MapId, areaId: string) => void;
  onNotify: (text: string) => void;
  onClose: () => void;
};

type SubMode =
  | { kind: 'browse' }
  | { kind: 'form'; editing: CalendarEvent | null }
  | { kind: 'detail'; item: UnifiedCalendarItem };

const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const nextHalfHour = (): { start: number; end: number } => {
  const now = new Date();
  now.setSeconds(0, 0);
  const mins = now.getMinutes();
  now.setMinutes(mins < 30 ? 30 : 60);
  const start = now.getTime();
  return { start, end: start + 30 * 60 * 1000 };
};

const formatDateLong = (ts: number): string =>
  new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(new Date(ts));

const formatPeriodTitle = (
  anchorMs: number,
  view: CalendarViewMode,
): string => {
  const d = new Date(anchorMs);
  if (view === 'day') {
    return new Intl.DateTimeFormat('pt-BR', {
      weekday: 'short',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    }).format(d);
  }
  if (view === 'week') {
    const days = buildWeekDays(anchorMs);
    const startDate = new Date(days[0]!);
    const endDate = new Date(days[6]!);
    const sameYear = startDate.getFullYear() === endDate.getFullYear();
    const fmtStart = new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: 'short',
      ...(sameYear ? {} : { year: 'numeric' }),
    });
    const fmtEnd = new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    return `${fmtStart.format(startDate)} – ${fmtEnd.format(endDate)}`;
  }
  if (view === 'upcoming') {
    return `Próximos 30 dias · ${d.getFullYear()}`;
  }
  return new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    year: 'numeric',
  }).format(d);
};

export function CalendarModal({
  session,
  serverId,
  serverName,
  canManageAll,
  people,
  onGoToSpace,
  onNotify,
  onClose,
}: Props) {
  const events = useCalendarStore((s) => s.events);
  const googleEvents = useCalendarStore((s) => s.googleEvents);
  const googleConnection = useCalendarStore((s) => s.googleConnection);
  const hasLoaded = useCalendarStore((s) => s.hasLoaded);
  const revision = useCalendarStore((s) => s.revision);
  const autoMeetingStatus = useCalendarStore((s) => s.autoMeetingStatus);
  const setAutoMeetingStatus = useCalendarStore((s) => s.setAutoMeetingStatus);
  const reminderMinutes = useCalendarStore((s) => s.reminderMinutes);
  const setReminderMinutes = useCalendarStore((s) => s.setReminderMinutes);
  const desks = useDeskStore((s) => s.desks);
  const requestIdRef = useRef(0);
  const myEmailLower = normalizeEmail(session.user.email);
  const [rsvpBusyId, setRsvpBusyId] = useState<string | null>(null);

  const [view, setView] = useState<CalendarViewMode>('week');
  const [todayMs] = useState(() => startOfLocalDay(Date.now()));
  const [anchorMs, setAnchorMs] = useState(todayMs);
  const [mode, setMode] = useState<SubMode>({ kind: 'browse' });
  const [loading, setLoading] = useState(false);
  const [syncingGoogle, setSyncingGoogle] = useState(false);
  const [error, setError] = useState('');

  // Campos do formulário de criação/edição
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dateStr, setDateStr] = useState(() =>
    toLocalDateInput(nextHalfHour().start),
  );
  const [startTimeStr, setStartTimeStr] = useState(() =>
    toLocalTimeInput(nextHalfHour().start),
  );
  const [endTimeStr, setEndTimeStr] = useState(() =>
    toLocalTimeInput(nextHalfHour().end),
  );
  const [selectedSpace, setSelectedSpace] = useState<{
    map: MapId;
    areaId: string;
  } | null>(null);
  const [meetingMode, setMeetingMode] = useState<MeetingMode>('remote');
  const [inPersonLocation, setInPersonLocation] = useState('');
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrenceDays, setRecurrenceDays] = useState<number[]>([
    1, 2, 3, 4, 5,
  ]);
  const [recurrenceUntilStr, setRecurrenceUntilStr] = useState('');
  const [selectedAttendees, setSelectedAttendees] = useState<string[]>([]);
  const [customAttendee, setCustomAttendee] = useState('');
  const [syncToGoogle, setSyncToGoogle] = useState(false);
  const [availability, setAvailability] = useState<BookableSpaceAvailability[]>(
    () =>
      listBookableSpaces().map((space) => ({
        ...space,
        available: true,
        conflicts: [],
      })),
  );
  const [checkingSpaces, setCheckingSpaces] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const range = useMemo(
    () => computeRangeForView(anchorMs, view),
    [anchorMs, view],
  );

  const fetchRange = useCallback(
    async (silent = false) => {
      const reqId = ++requestIdRef.current;
      if (!silent) setLoading(true);
      setError('');
      const res = await calendarApi.listEvents(
        session.token,
        serverId,
        range.from,
        range.to,
      );
      if (reqId !== requestIdRef.current) return;
      if (!silent) setLoading(false);
      if (!res.ok) {
        if (!silent) setError(errorMessage(res.error));
        return;
      }
      useCalendarStore.getState().mergeSnapshot({
        serverId,
        from: range.from,
        to: range.to,
        ...res.data,
      });
    },
    [session.token, serverId, range.from, range.to],
  );

  useEffect(() => {
    const store = useCalendarStore.getState();
    store.hydrateForServer(serverId);
    store.clearUnseenUpdate();
  }, [serverId]);

  useEffect(() => {
    const delay = revision > 0 ? 50 : 0;
    const timer = window.setTimeout(() => {
      void fetchRange(revision > 0);
    }, delay);
    const interval = window.setInterval(() => {
      void fetchRange(true);
    }, 45_000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, [fetchRange, revision]);

  // Esc fecha o modal (ou volta do formulário/detalhes para a grade).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (mode.kind !== 'browse') {
        setMode({ kind: 'browse' });
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode.kind, onClose]);

  const editingEventId =
    mode.kind === 'form' ? (mode.editing?.id ?? undefined) : undefined;

  const formStartsAt = parseLocalDateTime(dateStr, startTimeStr);
  const formEndsAt = parseLocalDateTime(dateStr, endTimeStr);
  const formTimeValid =
    Number.isFinite(formStartsAt) &&
    Number.isFinite(formEndsAt) &&
    formEndsAt > formStartsAt;

  // Verifica disponibilidade de todas as salas/mesas sempre que data/hora mudam no formulário (apenas remoto).
  useEffect(() => {
    if (mode.kind !== 'form' || !formTimeValid || meetingMode !== 'remote') {
      return;
    }
    let alive = true;
    const timer = window.setTimeout(() => {
      setCheckingSpaces(true);
      void calendarApi
        .getAvailability(
          session.token,
          serverId,
          formStartsAt,
          formEndsAt,
          editingEventId,
        )
        .then((res) => {
          if (!alive) return;
          setCheckingSpaces(false);
          if (res.ok) setAvailability(res.data.spaces);
        });
    }, 150);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [
    mode.kind,
    meetingMode,
    formTimeValid,
    formStartsAt,
    formEndsAt,
    editingEventId,
    session.token,
    serverId,
    revision,
  ]);

  const items = useMemo(
    () => mergeCalendarItems(events, googleEvents),
    [events, googleEvents],
  );

  const openCreateForm = (presetDayMs?: number) => {
    const base = nextHalfHour();
    const startTs = presetDayMs
      ? parseLocalDateTime(
          toLocalDateInput(presetDayMs),
          toLocalTimeInput(base.start),
        )
      : base.start;
    const endTs = startTs + 30 * 60 * 1000;
    setTitle('');
    setDescription('');
    setDateStr(toLocalDateInput(startTs));
    setStartTimeStr(toLocalTimeInput(startTs));
    setEndTimeStr(toLocalTimeInput(endTs));
    setMeetingMode('remote');
    setInPersonLocation('');
    setIsRecurring(false);
    setRecurrenceDays([new Date(startTs).getDay()]);
    setRecurrenceUntilStr('');
    setSelectedSpace(null);
    setSelectedAttendees([]);
    setCustomAttendee('');
    setSyncToGoogle(googleConnection.connected);
    setError('');
    setMode({ kind: 'form', editing: null });
  };

  const openEditForm = (event: CalendarEvent) => {
    setTitle(event.title);
    setDescription(event.description);
    setDateStr(toLocalDateInput(event.startsAt));
    setStartTimeStr(toLocalTimeInput(event.startsAt));
    setEndTimeStr(toLocalTimeInput(event.endsAt));
    setMeetingMode(event.meetingMode ?? 'remote');
    setInPersonLocation(event.inPersonLocation ?? '');
    if (event.recurrence && event.recurrence.byDay.length > 0) {
      setIsRecurring(true);
      setRecurrenceDays([...event.recurrence.byDay]);
      setRecurrenceUntilStr(
        event.recurrence.until ? toLocalDateInput(event.recurrence.until) : '',
      );
    } else {
      setIsRecurring(false);
      setRecurrenceDays([new Date(event.startsAt).getDay()]);
      setRecurrenceUntilStr('');
    }
    setSelectedSpace(
      event.map && event.areaId
        ? { map: event.map, areaId: event.areaId }
        : null,
    );
    setSelectedAttendees([...event.attendees]);
    setCustomAttendee('');
    setSyncToGoogle(Boolean(event.googleEventId));
    setError('');
    setMode({ kind: 'form', editing: event });
  };

  const toggleRecurrenceDay = (day: number) => {
    setRecurrenceDays((prev) => {
      if (prev.includes(day)) {
        return prev.length > 1 ? prev.filter((d) => d !== day) : prev;
      }
      return [...prev, day].sort((a, b) => a - b);
    });
  };

  const toggleAttendee = (email: string) => {
    const normalized = email.trim().toLowerCase();
    if (!normalized || normalized === session.user.email.toLowerCase()) return;
    setSelectedAttendees((prev) =>
      prev.includes(normalized)
        ? prev.filter((item) => item !== normalized)
        : [...prev, normalized],
    );
  };

  const handleAddCustomAttendee = () => {
    const trimmed = customAttendee.trim().toLowerCase();
    if (!trimmed || !trimmed.includes('@')) return;
    if (
      trimmed !== session.user.email.toLowerCase() &&
      !selectedAttendees.includes(trimmed)
    ) {
      setSelectedAttendees((prev) => [...prev, trimmed]);
    }
    setCustomAttendee('');
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Informe um título para a reunião.');
      return;
    }
    if (!formTimeValid) {
      setError('O horário de término precisa ser posterior ao início.');
      return;
    }
    if (isRecurring && recurrenceDays.length === 0) {
      setError('Escolha pelo menos um dia da semana para a recorrência.');
      return;
    }
    if (meetingMode === 'remote' && selectedSpace) {
      const target = availability.find(
        (s) => s.map === selectedSpace.map && s.areaId === selectedSpace.areaId,
      );
      if (target && !target.available) {
        setError(
          'Esta sala ou mesa já está ocupada nesse horário. Escolha outro espaço disponível.',
        );
        return;
      }
    }

    setSubmitting(true);
    setError('');

    const untilMs =
      isRecurring && recurrenceUntilStr
        ? parseLocalDateTime(recurrenceUntilStr, '23:59')
        : null;
    const recurrence = isRecurring
      ? {
          freq: 'weekly' as const,
          byDay: recurrenceDays,
          until: untilMs && Number.isFinite(untilMs) ? untilMs : null,
          tzOffsetMin: -new Date().getTimezoneOffset(),
        }
      : null;

    const payload = {
      title: title.trim(),
      description: description.trim(),
      startsAt: formStartsAt,
      endsAt: formEndsAt,
      meetingMode,
      inPersonLocation:
        meetingMode === 'in_person' ? inPersonLocation.trim() || null : null,
      recurrence,
      map: meetingMode === 'remote' ? (selectedSpace?.map ?? null) : null,
      areaId: meetingMode === 'remote' ? (selectedSpace?.areaId ?? null) : null,
      attendees: selectedAttendees,
      syncToGoogle,
    };

    const res =
      mode.kind === 'form' && mode.editing
        ? await calendarApi.updateEvent(
            session.token,
            serverId,
            mode.editing.id,
            payload,
          )
        : await calendarApi.createEvent(session.token, serverId, payload);

    setSubmitting(false);

    if (!res.ok) {
      setError(errorMessage(res.error));
      if (res.error === 'space_unavailable') {
        const refreshed = await calendarApi.getAvailability(
          session.token,
          serverId,
          formStartsAt,
          formEndsAt,
          editingEventId,
        );
        if (refreshed.ok) setAvailability(refreshed.data.spaces);
      }
      return;
    }

    useCalendarStore.getState().upsertEvent(res.data.event);
    onNotify(
      res.data.googleSyncWarning ??
        (mode.kind === 'form' && mode.editing
          ? 'Reunião atualizada no calendário.'
          : 'Reunião agendada com sucesso!'),
    );
    setMode({ kind: 'browse' });
    void fetchRange();
  };

  const handleCancelEvent = async (event: CalendarEvent) => {
    setSubmitting(true);
    setError('');
    const res = await calendarApi.cancelEvent(
      session.token,
      serverId,
      event.id,
    );
    setSubmitting(false);
    if (!res.ok) {
      setError(errorMessage(res.error));
      return;
    }
    useCalendarStore.getState().removeEvent(event.id);
    onNotify(res.data.googleSyncWarning ?? 'Reunião cancelada.');
    setMode({ kind: 'browse' });
    void fetchRange();
  };

  const handleRsvp = async (
    eventId: string,
    status: Exclude<AttendeeRsvpStatus, 'pending'>,
  ) => {
    setRsvpBusyId(eventId);
    setError('');
    const res = await calendarApi.respondEvent(
      session.token,
      serverId,
      eventId,
      status,
    );
    setRsvpBusyId(null);
    if (!res.ok) {
      setError(errorMessage(res.error));
      return;
    }
    const store = useCalendarStore.getState();
    store.upsertEvent(res.data.event);
    store.dismissInvite(eventId);
    const label =
      status === 'accepted'
        ? 'Presença confirmada!'
        : status === 'maybe'
          ? 'Marcado como "Talvez".'
          : 'Convite recusado.';
    onNotify(label);
  };

  const handleConnectGoogle = async () => {
    setError('');
    const res = await calendarApi.getGoogleAuthUrl(session.token, serverId);
    if (!res.ok) {
      setError(errorMessage(res.error));
      return;
    }
    window.location.href = res.data.url;
  };

  const handleSyncGoogle = async () => {
    setSyncingGoogle(true);
    setError('');
    const res = await calendarApi.syncGoogle(session.token);
    setSyncingGoogle(false);
    if (!res.ok) {
      setError(errorMessage(res.error));
      return;
    }
    useCalendarStore.getState().setGoogleConnection(res.data.googleConnection);
    if (res.data.warning) {
      setError(res.data.warning);
    } else {
      onNotify(`Google Agenda sincronizado (${res.data.count} evento(s)).`);
      void fetchRange();
    }
  };

  const handleDisconnectGoogle = async () => {
    setSyncingGoogle(true);
    const res = await calendarApi.disconnectGoogle(session.token);
    setSyncingGoogle(false);
    if (!res.ok) {
      setError(errorMessage(res.error));
      return;
    }
    onNotify('Google Agenda desconectado.');
    void fetchRange();
  };

  const availableCount = availability.filter((s) => s.available).length;
  const otherPeople = people.filter(
    (p) => p.email.toLowerCase() !== session.user.email.toLowerCase(),
  );

  const renderItemChip = (item: UnifiedCalendarItem) => (
    <button
      key={item.key}
      type="button"
      className={`${styles.eventChip} ${item.source === 'google' ? styles.eventChipGoogle : ''}`}
      onClick={() => setMode({ kind: 'detail', item })}
    >
      <span className={styles.eventChipTitle}>{item.title}</span>
      <span className={styles.eventChipMeta}>
        {formatTimeRange(item.startsAt, item.endsAt, item.allDay)}
        {item.source === 'system' && item.event.recurrence ? ' · ↻' : ''}
        {item.source === 'system' && item.event.meetingMode === 'in_person'
          ? ` · Presencial${item.event.inPersonLocation ? ` (${item.event.inPersonLocation})` : ''}`
          : item.spaceName
            ? ` · ${item.spaceName}`
            : ''}
        {item.source === 'google' ? ' · Google Agenda' : ''}
      </span>
    </button>
  );

  const renderEventList = (list: UnifiedCalendarItem[]) => {
    if (list.length === 0) {
      return (
        <div className={styles.emptyState}>
          Nenhuma reunião encontrada neste período.
        </div>
      );
    }
    return (
      <div className={styles.listStack}>
        {list.map((item) => (
          <div
            key={item.key}
            role="button"
            tabIndex={0}
            className={`${styles.eventRow} ${item.source === 'google' ? styles.eventRowGoogle : ''}`}
            onClick={() => setMode({ kind: 'detail', item })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setMode({ kind: 'detail', item });
              }
            }}
          >
            <div className={styles.eventRowMain}>
              <div className={styles.eventRowTitle}>
                <span>{item.title}</span>
                {item.source === 'google' ? (
                  <span className={`${styles.badge} ${styles.badgeGoogle}`}>
                    Google Agenda
                  </span>
                ) : (
                  <span className={styles.badge}>Escritório</span>
                )}
                {item.spaceName ? (
                  <span className={`${styles.badge} ${styles.badgeSpace}`}>
                    <MapPin size={10} />
                    {item.spaceName}
                  </span>
                ) : null}
              </div>
              <span className={styles.eventRowSub}>
                {new Intl.DateTimeFormat('pt-BR', {
                  weekday: 'short',
                  day: '2-digit',
                  month: 'short',
                }).format(new Date(item.startsAt))}{' '}
                · {formatTimeRange(item.startsAt, item.endsAt, item.allDay)}
                {item.source === 'system' && item.event.attendees.length > 0
                  ? ` · ${item.event.attendees.length + 1} participante(s)`
                  : ''}
              </span>
            </div>
            {item.source === 'system' && item.map && item.areaId ? (
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={(e) => {
                  e.stopPropagation();
                  onGoToSpace(item.map!, item.areaId!);
                  onClose();
                }}
              >
                <MapPin size={13} />
                Ir para a sala
              </button>
            ) : item.source === 'google' && item.meetLink ? (
              <a
                href={item.meetLink}
                target="_blank"
                rel="noreferrer"
                className={styles.secondaryBtn}
                onClick={(e) => e.stopPropagation()}
              >
                <Video size={13} />
                Abrir Meet
              </a>
            ) : null}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-label="Calendário de reuniões"
      onClick={onClose}
    >
      <div className={styles.dialog} onClick={(e) => e.stopPropagation()}>
        <header className={styles.header}>
          <div className={styles.titleGroup}>
            <h2 className={styles.titleText}>Calendário · {serverName}</h2>
            {googleConnection.connected ? (
              <span className={styles.googlePill}>
                <span
                  className={`${styles.googleDot} ${styles.googleDotOn}`}
                  aria-hidden="true"
                />
                <span>Google Agenda conectado</span>
              </span>
            ) : googleConnection.configured ? (
              <button
                type="button"
                className={styles.googlePillBtn}
                onClick={() => void handleConnectGoogle()}
              >
                <span className={styles.googleDot} aria-hidden="true" />
                <span>Conectar Google Agenda</span>
              </button>
            ) : null}
          </div>

          <div className={styles.headerActions}>
            {mode.kind === 'browse' ? (
              <>
                <div className={styles.viewTabs} role="tablist">
                  {(
                    [
                      ['day', 'Dia'],
                      ['week', 'Semana'],
                      ['month', 'Mês'],
                      ['upcoming', 'Próximas'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={view === id}
                      className={`${styles.viewTab} ${view === id ? styles.viewTabActive : ''}`}
                      onClick={() => setView(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className={styles.primaryBtn}
                  onClick={() => openCreateForm()}
                >
                  <Plus size={14} strokeWidth={1.75} />
                  Nova reunião
                </button>
              </>
            ) : (
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => setMode({ kind: 'browse' })}
              >
                Voltar ao calendário
              </button>
            )}
            <button
              type="button"
              className={styles.closeBtn}
              aria-label="Fechar calendário"
              onClick={onClose}
            >
              <X size={16} strokeWidth={1.5} />
            </button>
          </div>
        </header>

        {googleConnection.connected ? (
          <div className={styles.googleBar}>
            <div className={styles.googleInfo}>
              <span>
                Google Agenda: <strong>{googleConnection.googleEmail}</strong>
              </span>
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={syncingGoogle}
                onClick={() => void handleSyncGoogle()}
              >
                <RefreshCw size={12} strokeWidth={1.5} />
                {syncingGoogle ? 'Sincronizando…' : 'Sincronizar'}
              </button>
              <button
                type="button"
                className={styles.dangerBtn}
                disabled={syncingGoogle}
                onClick={() => void handleDisconnectGoogle()}
              >
                Desconectar
              </button>
            </div>
          </div>
        ) : null}

        {mode.kind === 'browse' ? (
          <div className={styles.toolbar}>
            <div className={styles.navGroup}>
              <div className={styles.navPill}>
                <button
                  type="button"
                  className={styles.navArrowBtn}
                  aria-label="Período anterior"
                  onClick={() => setAnchorMs((a) => shiftAnchor(a, view, -1))}
                >
                  <ChevronLeft size={14} strokeWidth={1.5} />
                </button>
                <button
                  type="button"
                  className={styles.todayPillBtn}
                  onClick={() => setAnchorMs(startOfLocalDay(Date.now()))}
                >
                  Hoje
                </button>
                <button
                  type="button"
                  className={styles.navArrowBtn}
                  aria-label="Próximo período"
                  onClick={() => setAnchorMs((a) => shiftAnchor(a, view, 1))}
                >
                  <ChevronRight size={14} strokeWidth={1.5} />
                </button>
              </div>
              <span className={styles.periodLabel}>
                {formatPeriodTitle(anchorMs, view)}
              </span>
            </div>

            <div className={styles.prefControls}>
              <button
                type="button"
                role="switch"
                aria-checked={autoMeetingStatus}
                className={styles.autoToggleBtn}
                onClick={() => setAutoMeetingStatus(!autoMeetingStatus)}
              >
                <span className={styles.autoToggleLabel}>
                  Status automático: Em reunião
                </span>
                <span
                  className={`${styles.iosTrack} ${autoMeetingStatus ? styles.iosTrackOn : ''}`}
                  aria-hidden="true"
                >
                  <span
                    className={`${styles.iosThumb} ${autoMeetingStatus ? styles.iosThumbOn : ''}`}
                  />
                </span>
              </button>

              <label className={styles.reminderPill}>
                <span className={styles.reminderPrefix}>Lembrete:</span>
                <select
                  className={styles.reminderSelect}
                  aria-label="Antecedência do lembrete de reunião"
                  value={reminderMinutes}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    if (isReminderOption(parsed)) setReminderMinutes(parsed);
                  }}
                >
                  {MEETING_REMINDER_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {formatReminderLabel(opt)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        ) : null}

        <div className={styles.body}>
          {error ? (
            <div
              className={`${styles.alert} ${styles.alertError}`}
              role="alert"
            >
              {error}
            </div>
          ) : null}
          {googleConnection.lastError ? (
            <div className={styles.alert} role="status">
              Aviso do Google Agenda: última sincronização falhou (
              {googleConnection.lastError}). Os eventos do escritório continuam
              normais.
            </div>
          ) : null}

          {mode.kind === 'browse' ? (
            !hasLoaded && loading && items.length === 0 ? (
              <div className={styles.emptyState}>Carregando agenda…</div>
            ) : view === 'week' ? (
              <div className={styles.weekGrid}>
                {buildWeekDays(anchorMs).map((dayMs) => {
                  const d = new Date(dayMs);
                  const dayItems = itemsForDay(items, dayMs);
                  return (
                    <div
                      key={dayMs}
                      className={`${styles.dayCol} ${dayMs === todayMs ? styles.dayColToday : ''}`}
                    >
                      <button
                        type="button"
                        className={styles.dayHeader}
                        onClick={() => openCreateForm(dayMs)}
                        title="Clique para agendar neste dia"
                      >
                        <span className={styles.dayWeekday}>
                          {WEEKDAY_SHORT[d.getDay()]}
                        </span>
                        <span className={styles.dayNumber}>{d.getDate()}</span>
                      </button>
                      {dayItems.length === 0 ? (
                        <span className={styles.spaceMeta}>Livre</span>
                      ) : (
                        dayItems.map(renderItemChip)
                      )}
                    </div>
                  );
                })}
              </div>
            ) : view === 'month' ? (
              <>
                <div className={styles.monthHeaderRow}>
                  {WEEKDAY_SHORT.map((name) => (
                    <span key={name}>{name}</span>
                  ))}
                </div>
                <div className={styles.monthGrid}>
                  {buildMonthDays(anchorMs).map((dayMs) => {
                    const d = new Date(dayMs);
                    const sameMonth =
                      d.getMonth() === new Date(anchorMs).getMonth();
                    const dayItems = itemsForDay(items, dayMs);
                    return (
                      <div
                        key={dayMs}
                        className={`${styles.monthCell} ${!sameMonth ? styles.monthCellMuted : ''} ${dayMs === todayMs ? styles.monthCellToday : ''}`}
                      >
                        <button
                          type="button"
                          className={styles.dayHeader}
                          onClick={() => {
                            setAnchorMs(dayMs);
                            setView('day');
                          }}
                        >
                          <span className={styles.dayNumber}>
                            {d.getDate()}
                          </span>
                        </button>
                        {dayItems.slice(0, 3).map(renderItemChip)}
                        {dayItems.length > 3 ? (
                          <span className={styles.spaceMeta}>
                            +{dayItems.length - 3} mais
                          </span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </>
            ) : view === 'day' ? (
              renderEventList(itemsForDay(items, anchorMs))
            ) : (
              renderEventList(items)
            )
          ) : mode.kind === 'detail' ? (
            (() => {
              const selectedSystemId =
                mode.item.source === 'system' ? mode.item.event.id : null;
              const liveItem: UnifiedCalendarItem | null = selectedSystemId
                ? (items.find(
                    (i) =>
                      i.source === 'system' && i.event.id === selectedSystemId,
                  ) ?? null)
                : mode.item;

              if (!liveItem) {
                return (
                  <div className={styles.detailCard}>
                    <div className={styles.alert} role="status">
                      Esta reunião foi cancelada em tempo real e removida da
                      agenda.
                    </div>
                    <div className={styles.detailActions}>
                      <button
                        type="button"
                        className={styles.primaryBtn}
                        onClick={() => setMode({ kind: 'browse' })}
                      >
                        Voltar ao calendário
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div className={styles.detailCard}>
                  <div className={styles.eventRowTitle}>
                    <h3 style={{ margin: 0 }}>{liveItem.title}</h3>
                    {liveItem.source === 'google' ? (
                      <span className={`${styles.badge} ${styles.badgeGoogle}`}>
                        Google Agenda
                      </span>
                    ) : (
                      <span className={styles.badge}>Escritório Virtual</span>
                    )}
                  </div>

                  <div className={styles.detailMetaList}>
                    <div className={styles.detailMetaRow}>
                      <Clock size={15} />
                      <span>
                        {formatDateLong(liveItem.startsAt)} ·{' '}
                        {formatTimeRange(
                          liveItem.startsAt,
                          liveItem.endsAt,
                          liveItem.allDay,
                        )}
                      </span>
                    </div>

                    {liveItem.source === 'system' &&
                    liveItem.event.recurrence ? (
                      <div className={styles.detailMetaRow}>
                        <Repeat size={15} />
                        <span>
                          Recorrente:{' '}
                          <strong>
                            {formatRecurrenceSummary(liveItem.event.recurrence)}
                          </strong>
                          {liveItem.event.recurrence.until
                            ? ` até ${new Intl.DateTimeFormat('pt-BR').format(new Date(liveItem.event.recurrence.until))}`
                            : ''}
                        </span>
                      </div>
                    ) : null}

                    {liveItem.source === 'system' &&
                    liveItem.event.meetingMode === 'in_person' ? (
                      <div className={styles.detailMetaRow}>
                        <Building2 size={15} />
                        <span>
                          Reunião presencial:{' '}
                          <strong>
                            {liveItem.event.inPersonLocation ||
                              'Local não informado'}
                          </strong>
                        </span>
                      </div>
                    ) : null}

                    {liveItem.source === 'system' &&
                    liveItem.event.meetingMode !== 'in_person' &&
                    liveItem.spaceName ? (
                      <div className={styles.detailMetaRow}>
                        <MapPin size={15} />
                        <span>
                          Remoto · Espaço reservado: {liveItem.spaceName}
                        </span>
                      </div>
                    ) : null}

                    {liveItem.source === 'google' &&
                    liveItem.googleEvent.location ? (
                      <div className={styles.detailMetaRow}>
                        <MapPin size={15} />
                        <span>Local: {liveItem.googleEvent.location}</span>
                      </div>
                    ) : null}

                    {liveItem.source === 'system' &&
                    liveItem.map &&
                    liveItem.areaId ? (
                      <SpacePreviewThumb
                        map={liveItem.map}
                        areaId={liveItem.areaId}
                        desks={desks}
                        height={138}
                      />
                    ) : null}

                    {liveItem.source === 'system' ? (
                      <div className={styles.detailAttendeesBlock}>
                        <div className={styles.detailMetaRow}>
                          <Users size={15} />
                          <span>
                            Organizador:{' '}
                            <strong>{liveItem.event.organizerEmail}</strong>
                          </span>
                        </div>
                        {liveItem.event.attendees.length > 0 ? (
                          <div className={styles.attendeeStatusList}>
                            {liveItem.event.attendees.map((email) => {
                              const rsvp: AttendeeRsvpStatus =
                                liveItem.event.attendeeStatuses?.[
                                  normalizeEmail(email)
                                ] ?? 'pending';
                              return (
                                <span
                                  key={email}
                                  className={`${styles.attendeeStatusPill} ${
                                    rsvp === 'accepted'
                                      ? styles.rsvpAccepted
                                      : rsvp === 'declined'
                                        ? styles.rsvpDeclined
                                        : rsvp === 'maybe'
                                          ? styles.rsvpMaybe
                                          : styles.rsvpPending
                                  }`}
                                >
                                  <span>{email}</span>
                                  <span className={styles.rsvpTag}>
                                    {RSVP_LABELS[rsvp]}
                                  </span>
                                </span>
                              );
                            })}
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    {liveItem.source === 'system' &&
                    normalizeEmail(liveItem.event.organizerEmail) !==
                      myEmailLower &&
                    liveItem.event.attendees.some(
                      (email) => normalizeEmail(email) === myEmailLower,
                    ) ? (
                      <div className={styles.rsvpBar}>
                        <span className={styles.rsvpBarLabel}>
                          Você vai participar?
                        </span>
                        <div className={styles.rsvpBarBtns}>
                          {(
                            [
                              ['accepted', 'Sim', Check],
                              ['maybe', 'Talvez', HelpCircle],
                              ['declined', 'Não', X],
                            ] as const
                          ).map(([choice, label, ChoiceIcon]) => {
                            const currentChoice =
                              liveItem.event.attendeeStatuses?.[myEmailLower] ??
                              'pending';
                            const active = currentChoice === choice;
                            return (
                              <button
                                key={choice}
                                type="button"
                                disabled={rsvpBusyId === liveItem.event.id}
                                aria-pressed={active}
                                className={`${styles.rsvpBtn} ${active ? styles.rsvpBtnActive : ''} ${choice === 'declined' && active ? styles.rsvpBtnDeclinedActive : ''}`}
                                onClick={() =>
                                  void handleRsvp(liveItem.event.id, choice)
                                }
                              >
                                <ChoiceIcon size={13} />
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}

                    {liveItem.description ? (
                      <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>
                        {liveItem.description}
                      </p>
                    ) : null}
                  </div>

                  {liveItem.source === 'system' ? (
                    <MeetingChatPanel
                      eventId={liveItem.event.id}
                      serverId={serverId}
                      token={session.token}
                      myEmail={session.user.email}
                      meetingTitle={liveItem.title}
                      onNotify={onNotify}
                    />
                  ) : null}

                  <div className={styles.detailActions}>
                    {liveItem.source === 'system' &&
                    liveItem.map &&
                    liveItem.areaId ? (
                      <button
                        type="button"
                        className={styles.primaryBtn}
                        onClick={() => {
                          if (
                            liveItem.source === 'system' &&
                            liveItem.map &&
                            liveItem.areaId
                          ) {
                            onGoToSpace(liveItem.map, liveItem.areaId);
                            onClose();
                          }
                        }}
                      >
                        <MapPin size={14} />
                        Ir para a sala/mesa no mapa
                      </button>
                    ) : null}

                    {liveItem.source === 'google' && liveItem.meetLink ? (
                      <a
                        href={liveItem.meetLink}
                        target="_blank"
                        rel="noreferrer"
                        className={styles.primaryBtn}
                      >
                        <Video size={14} />
                        Abrir chamada no Google Meet
                      </a>
                    ) : null}

                    {liveItem.source === 'google' && liveItem.htmlLink ? (
                      <a
                        href={liveItem.htmlLink}
                        target="_blank"
                        rel="noreferrer"
                        className={styles.secondaryBtn}
                      >
                        <ExternalLink size={14} />
                        Ver no Google Agenda
                      </a>
                    ) : null}

                    {liveItem.source === 'system' &&
                    liveItem.event.googleHtmlLink ? (
                      <a
                        href={liveItem.event.googleHtmlLink}
                        target="_blank"
                        rel="noreferrer"
                        className={styles.secondaryBtn}
                      >
                        <ExternalLink size={14} />
                        Ver no Google Agenda
                      </a>
                    ) : null}

                    {liveItem.source === 'system' &&
                    (liveItem.event.organizerEmail === session.user.email ||
                      canManageAll) ? (
                      <>
                        <button
                          type="button"
                          className={styles.secondaryBtn}
                          onClick={() =>
                            liveItem.source === 'system' &&
                            openEditForm(liveItem.event)
                          }
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          className={styles.dangerBtn}
                          disabled={submitting}
                          onClick={() =>
                            liveItem.source === 'system' &&
                            void handleCancelEvent(liveItem.event)
                          }
                        >
                          <Trash2 size={13} />
                          Cancelar reunião
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>
              );
            })()
          ) : (
            <form className={styles.formGrid} onSubmit={handleSaveEvent}>
              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor="cal-title">
                  Título da reunião
                </label>
                <input
                  id="cal-title"
                  type="text"
                  className={styles.input}
                  maxLength={120}
                  required
                  placeholder="Ex.: Alinhamento semanal de produto"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>

              <div className={styles.dateTimeRow}>
                <div className={styles.field}>
                  <label className={styles.fieldLabel} htmlFor="cal-date">
                    Data
                  </label>
                  <input
                    id="cal-date"
                    type="date"
                    className={styles.input}
                    required
                    value={dateStr}
                    onChange={(e) => setDateStr(e.target.value)}
                  />
                </div>
                <div className={styles.field}>
                  <label className={styles.fieldLabel} htmlFor="cal-start">
                    Início
                  </label>
                  <input
                    id="cal-start"
                    type="time"
                    className={styles.input}
                    required
                    value={startTimeStr}
                    onChange={(e) => setStartTimeStr(e.target.value)}
                  />
                </div>
                <div className={styles.field}>
                  <label className={styles.fieldLabel} htmlFor="cal-end">
                    Término
                  </label>
                  <input
                    id="cal-end"
                    type="time"
                    className={styles.input}
                    required
                    value={endTimeStr}
                    onChange={(e) => setEndTimeStr(e.target.value)}
                  />
                </div>
              </div>

              <div className={styles.recurrenceBox}>
                <div className={styles.recurrenceHeader}>
                  <div className={styles.recurrenceTitleWrap}>
                    <Repeat size={15} aria-hidden="true" />
                    <div>
                      <div className={styles.fieldLabel}>
                        Reunião recorrente
                      </div>
                      <span className={styles.spaceMeta}>
                        Repete automaticamente no mesmo horário nos dias
                        escolhidos (ex.: Daily às 08:30).
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isRecurring}
                    aria-label="Ativar reunião recorrente"
                    className={styles.switchControlBtn}
                    onClick={() => setIsRecurring((prev) => !prev)}
                  >
                    <span
                      className={`${styles.iosTrack} ${isRecurring ? styles.iosTrackOn : ''}`}
                      aria-hidden="true"
                    >
                      <span
                        className={`${styles.iosThumb} ${isRecurring ? styles.iosThumbOn : ''}`}
                      />
                    </span>
                  </button>
                </div>

                {isRecurring ? (
                  <div className={styles.recurrenceBody}>
                    <div className={styles.recurrencePresets}>
                      <button
                        type="button"
                        className={`${styles.presetBtn} ${recurrenceDays.join(',') === '1,2,3,4,5' ? styles.presetBtnActive : ''}`}
                        onClick={() => setRecurrenceDays([1, 2, 3, 4, 5])}
                      >
                        Dias úteis (Seg–Sex)
                      </button>
                      <button
                        type="button"
                        className={`${styles.presetBtn} ${recurrenceDays.join(',') === '0,1,2,3,4,5,6' ? styles.presetBtnActive : ''}`}
                        onClick={() => setRecurrenceDays([0, 1, 2, 3, 4, 5, 6])}
                      >
                        Todos os dias
                      </button>
                    </div>
                    <div
                      className={styles.weekdayPills}
                      role="group"
                      aria-label="Dias da semana da recorrência"
                    >
                      {WEEKDAY_SHORT.map((label, dayIdx) => {
                        const active = recurrenceDays.includes(dayIdx);
                        return (
                          <button
                            key={label}
                            type="button"
                            aria-pressed={active}
                            className={`${styles.weekdayPill} ${active ? styles.weekdayPillActive : ''}`}
                            onClick={() => toggleRecurrenceDay(dayIdx)}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                    <div className={styles.recurrenceUntilRow}>
                      <label
                        className={styles.fieldLabel}
                        htmlFor="cal-recurrence-until"
                      >
                        Repetir até (opcional)
                      </label>
                      <input
                        id="cal-recurrence-until"
                        type="date"
                        className={styles.input}
                        min={dateStr}
                        value={recurrenceUntilStr}
                        onChange={(e) => setRecurrenceUntilStr(e.target.value)}
                      />
                    </div>
                  </div>
                ) : null}
              </div>

              <div className={styles.field}>
                <div className={styles.modeSwitchRow}>
                  <span className={styles.fieldLabel}>Formato da reunião</span>
                  <div
                    className={styles.modeSegmented}
                    role="radiogroup"
                    aria-label="Formato da reunião"
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={meetingMode === 'remote'}
                      className={`${styles.modeSegmentBtn} ${meetingMode === 'remote' ? styles.modeSegmentBtnActive : ''}`}
                      onClick={() => setMeetingMode('remote')}
                    >
                      <Video size={14} aria-hidden="true" />
                      <span>Remoto</span>
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={meetingMode === 'in_person'}
                      className={`${styles.modeSegmentBtn} ${meetingMode === 'in_person' ? styles.modeSegmentBtnActive : ''}`}
                      onClick={() => {
                        setMeetingMode('in_person');
                        setSelectedSpace(null);
                      }}
                    >
                      <Building2 size={14} aria-hidden="true" />
                      <span>Presencial</span>
                    </button>
                  </div>
                </div>
              </div>

              {meetingMode === 'in_person' ? (
                <div className={styles.field}>
                  <label
                    className={styles.fieldLabel}
                    htmlFor="cal-in-person-loc"
                  >
                    Local presencial
                  </label>
                  <input
                    id="cal-in-person-loc"
                    type="text"
                    className={styles.input}
                    maxLength={140}
                    placeholder="Ex.: Sala Rio Madeira, 3º andar"
                    value={inPersonLocation}
                    onChange={(e) => setInPersonLocation(e.target.value)}
                  />
                </div>
              ) : (
                <div className={styles.field}>
                  <div className={styles.spaceSectionHeader}>
                    <span className={styles.fieldLabel}>
                      Sala ou mesa online no escritório (opcional)
                    </span>
                    <span className={styles.spaceCount}>
                      {checkingSpaces
                        ? 'Verificando disponibilidade…'
                        : `${availableCount} de ${availability.length} disponíveis neste horário`}
                    </span>
                  </div>

                  <div className={styles.spaceGrid}>
                    <button
                      type="button"
                      className={`${styles.spaceCard} ${selectedSpace === null ? styles.spaceCardSelected : ''}`}
                      onClick={() => setSelectedSpace(null)}
                    >
                      <div
                        className={styles.spaceThumbPlaceholder}
                        aria-hidden="true"
                      >
                        <Calendar size={22} />
                        <span>Somente agenda</span>
                      </div>
                      <div className={styles.spaceCardTop}>
                        <span className={styles.spaceName}>
                          Sem sala vinculada
                        </span>
                        <span className={styles.spaceStatusFree}>Livre</span>
                      </div>
                      <span className={styles.spaceMeta}>
                        Apenas no calendário (não reserva mesa)
                      </span>
                    </button>

                    {availability.map((space) => {
                      const isSelected =
                        selectedSpace?.map === space.map &&
                        selectedSpace?.areaId === space.areaId;
                      const firstConflict = space.conflicts[0];
                      return (
                        <button
                          key={`${space.map}:${space.areaId}`}
                          type="button"
                          disabled={!space.available}
                          className={`${styles.spaceCard} ${isSelected ? styles.spaceCardSelected : ''} ${!space.available ? styles.spaceCardBusy : ''}`}
                          onClick={() =>
                            setSelectedSpace({
                              map: space.map,
                              areaId: space.areaId,
                            })
                          }
                        >
                          <SpacePreviewThumb
                            map={space.map}
                            areaId={space.areaId}
                            desks={desks}
                            height={84}
                          />
                          <div className={styles.spaceCardTop}>
                            <span className={styles.spaceName}>
                              {space.name}
                            </span>
                            <span
                              className={
                                space.available
                                  ? styles.spaceStatusFree
                                  : styles.spaceStatusBusy
                              }
                            >
                              {space.available ? 'Disponível' : 'Ocupada'}
                            </span>
                          </div>
                          <span className={styles.spaceMeta}>
                            {space.mapName}
                            {space.capacity
                              ? ` · ${space.capacity} lugares`
                              : ' · Sala privada'}
                          </span>
                          {!space.available && firstConflict ? (
                            <span className={styles.spaceStatusBusy}>
                              {formatTimeLabel(firstConflict.startsAt)}–
                              {formatTimeLabel(firstConflict.endsAt)} (
                              {firstConflict.title})
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor="cal-desc">
                  Descrição / pauta
                </label>
                <textarea
                  id="cal-desc"
                  className={styles.textarea}
                  maxLength={2000}
                  placeholder="Opcional: tópicos ou observações da reunião"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div className={styles.field}>
                <span className={styles.fieldLabel}>
                  Participantes ({selectedAttendees.length} convidado(s))
                </span>
                {otherPeople.length > 0 ? (
                  <div className={styles.attendeeChips}>
                    {otherPeople.slice(0, 24).map((person) => {
                      const active = selectedAttendees.includes(
                        person.email.toLowerCase(),
                      );
                      return (
                        <button
                          key={person.email}
                          type="button"
                          className={`${styles.attendeeChip} ${active ? styles.attendeeChipActive : ''}`}
                          onClick={() => toggleAttendee(person.email)}
                        >
                          {person.name}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="email"
                    className={styles.input}
                    placeholder="Adicionar outro e-mail (ex.: pessoa@empresa.com)"
                    value={customAttendee}
                    onChange={(e) => setCustomAttendee(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomAttendee();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    onClick={handleAddCustomAttendee}
                  >
                    Adicionar
                  </button>
                </div>
              </div>

              {googleConnection.connected ? (
                <label className={styles.autoToggle}>
                  <input
                    type="checkbox"
                    checked={syncToGoogle}
                    onChange={(e) => setSyncToGoogle(e.target.checked)}
                  />
                  Espelhar este evento no meu Google Agenda (
                  {googleConnection.googleEmail})
                </label>
              ) : null}

              <div className={styles.formFooter}>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => setMode({ kind: 'browse' })}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className={styles.primaryBtn}
                  disabled={submitting || !formTimeValid}
                >
                  {submitting
                    ? 'Salvando…'
                    : mode.editing
                      ? 'Salvar alterações'
                      : 'Agendar reunião'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
