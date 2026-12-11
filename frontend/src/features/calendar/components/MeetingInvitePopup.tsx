import {
  CalendarPlus,
  Check,
  Clock,
  HelpCircle,
  MapPin,
  X,
} from 'lucide-react';
import { useState } from 'react';

import type { AttendeeRsvpStatus, DeskInfo } from '@/shared/domain';

import { formatTimeRange } from '../model/calendarGrid';
import type { IncomingMeetingInvite } from '../model/calendarStore';
import styles from './MeetingInvitePopup.module.css';
import { SpacePreviewThumb } from './SpacePreviewThumb';

type Props = {
  invite: IncomingMeetingInvite;
  desks?: Record<string, DeskInfo>;
  stackedBelowReminder?: boolean;
  onRespond: (
    eventId: string,
    status: Exclude<AttendeeRsvpStatus, 'pending'>,
  ) => Promise<void>;
  onOpenCalendar: () => void;
  onDismiss: () => void;
};

const formatShortDate = (ms: number): string =>
  new Intl.DateTimeFormat('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  }).format(new Date(ms));

/**
 * Popup flutuante exibido imediatamente quando o usuário recebe um convite de reunião,
 * permitindo aceitar, marcar talvez ou recusar na hora (com prévia visual do espaço).
 */
export function MeetingInvitePopup({
  invite,
  desks,
  stackedBelowReminder = false,
  onRespond,
  onOpenCalendar,
  onDismiss,
}: Props) {
  const [submitting, setSubmitting] = useState<Exclude<
    AttendeeRsvpStatus,
    'pending'
  > | null>(null);

  const handleChoose = async (
    status: Exclude<AttendeeRsvpStatus, 'pending'>,
  ) => {
    if (submitting) return;
    setSubmitting(status);
    try {
      await onRespond(invite.eventId, status);
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <aside
      className={`${styles.wrapper} ${stackedBelowReminder ? styles.wrapperStacked : ''}`}
      role="alertdialog"
      aria-label={`Convite de reunião: ${invite.title}`}
    >
      <div className={styles.topRow}>
        <span className={styles.badge}>
          <CalendarPlus size={13} aria-hidden="true" />
          Convite de reunião
        </span>
        <button
          type="button"
          className={styles.closeBtn}
          aria-label="Responder depois"
          onClick={onDismiss}
        >
          <X size={15} />
        </button>
      </div>

      <h3 className={styles.title}>{invite.title}</h3>

      <div className={styles.meta}>
        <span className={styles.metaRow}>
          Organizado por <strong>{invite.organizerEmail}</strong>
        </span>
        {invite.startsAt && invite.endsAt ? (
          <span className={styles.metaRow}>
            <Clock size={13} aria-hidden="true" />
            {formatShortDate(invite.startsAt)} ·{' '}
            {formatTimeRange(invite.startsAt, invite.endsAt)}
          </span>
        ) : null}
        {invite.spaceName ? (
          <span className={styles.metaRow}>
            <MapPin size={13} aria-hidden="true" />
            {invite.spaceName}
          </span>
        ) : null}
      </div>

      {invite.map && invite.areaId ? (
        <SpacePreviewThumb
          map={invite.map}
          areaId={invite.areaId}
          desks={desks}
          height={90}
        />
      ) : null}

      <div className={styles.rsvpPrompt}>Você vai participar?</div>

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.acceptBtn}
          disabled={submitting !== null}
          onClick={() => void handleChoose('accepted')}
        >
          <Check size={14} />
          {submitting === 'accepted' ? 'Enviando…' : 'Sim'}
        </button>
        <button
          type="button"
          className={styles.maybeBtn}
          disabled={submitting !== null}
          onClick={() => void handleChoose('maybe')}
        >
          <HelpCircle size={14} />
          Talvez
        </button>
        <button
          type="button"
          className={styles.declineBtn}
          disabled={submitting !== null}
          onClick={() => void handleChoose('declined')}
        >
          <X size={14} />
          Não
        </button>
      </div>

      <div className={styles.footerRow}>
        <span className={styles.footerHint}>
          Você pode alterar sua resposta depois na agenda.
        </span>
        <button
          type="button"
          className={styles.linkBtn}
          onClick={() => {
            onDismiss();
            onOpenCalendar();
          }}
        >
          Ver agenda
        </button>
      </div>
    </aside>
  );
}
