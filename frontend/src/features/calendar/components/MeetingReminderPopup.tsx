import { BellRing, CalendarDays, Clock, MapPin, Video, X } from 'lucide-react';

import type { MapId } from '@/shared/domain';

import { formatTimeRange } from '../model/calendarGrid';
import {
  MEETING_REMINDER_OPTIONS,
  formatReminderLabel,
  isReminderOption,
  type MeetingReminderMinutes,
  type UpcomingMeetingReminder,
} from '../model/meetingReminder';
import styles from './MeetingReminderPopup.module.css';

type Props = {
  reminder: UpcomingMeetingReminder;
  reminderMinutes: MeetingReminderMinutes;
  onChangeReminderMinutes: (minutes: MeetingReminderMinutes) => void;
  onGoAutomatically: (map: MapId, areaId: string, spaceName: string) => void;
  onOpenCalendar: () => void;
  onIgnore: () => void;
};

/**
 * Popup estilo Google Meet exibido antes da reunião (10, 5, 3 ou 1 min antes),
 * permitindo enviar o personagem automaticamente até a sala/mesa ou ignorar.
 */
export function MeetingReminderPopup({
  reminder,
  reminderMinutes,
  onChangeReminderMinutes,
  onGoAutomatically,
  onOpenCalendar,
  onIgnore,
}: Props) {
  const countdownText =
    reminder.minutesUntilStart === 0
      ? 'Começando agora'
      : `Começa em ${reminder.minutesUntilStart} ${reminder.minutesUntilStart === 1 ? 'minuto' : 'minutos'}`;

  const hasOfficeSpace =
    reminder.source === 'system' &&
    reminder.map !== null &&
    reminder.areaId !== null;

  return (
    <aside
      className={styles.wrapper}
      role="alertdialog"
      aria-label={`Lembrete de reunião: ${reminder.title}`}
    >
      <div className={styles.topRow}>
        <span className={styles.badge}>
          <BellRing size={13} aria-hidden="true" />
          {countdownText}
        </span>
        <button
          type="button"
          className={styles.closeBtn}
          aria-label="Ignorar lembrete"
          onClick={onIgnore}
        >
          <X size={15} />
        </button>
      </div>

      <h3 className={styles.title}>{reminder.title}</h3>

      <div className={styles.meta}>
        <span className={styles.metaRow}>
          <Clock size={13} aria-hidden="true" />
          {formatTimeRange(reminder.startsAt, reminder.endsAt)}
        </span>
        {reminder.spaceName ? (
          <span className={styles.metaRow}>
            <MapPin size={13} aria-hidden="true" />
            {reminder.spaceName}
          </span>
        ) : reminder.source === 'google' ? (
          <span className={styles.metaRow}>
            <CalendarDays size={13} aria-hidden="true" />
            Google Agenda
          </span>
        ) : null}
      </div>

      {hasOfficeSpace ? (
        <p className={styles.question}>
          Deseja que seu personagem vá automaticamente sozinho até{' '}
          <strong>{reminder.spaceName}</strong>?
        </p>
      ) : null}

      <div className={styles.actions}>
        {hasOfficeSpace ? (
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={() =>
              onGoAutomatically(
                reminder.map!,
                reminder.areaId!,
                reminder.spaceName ?? 'a sala da reunião',
              )
            }
          >
            <MapPin size={14} />
            Ir automaticamente
          </button>
        ) : reminder.meetLink ? (
          <a
            href={reminder.meetLink}
            target="_blank"
            rel="noreferrer"
            className={styles.primaryBtn}
            onClick={onIgnore}
          >
            <Video size={14} />
            Abrir Google Meet
          </a>
        ) : (
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={onOpenCalendar}
          >
            <CalendarDays size={14} />
            Ver no calendário
          </button>
        )}

        <button type="button" className={styles.ignoreBtn} onClick={onIgnore}>
          Ignorar
        </button>
      </div>

      <label className={styles.prefRow}>
        <span>Avisar com antecedência:</span>
        <select
          className={styles.select}
          aria-label="Antecedência do lembrete de reunião"
          value={reminderMinutes}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            if (isReminderOption(parsed)) {
              onChangeReminderMinutes(parsed);
            }
          }}
        >
          {MEETING_REMINDER_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {formatReminderLabel(opt)}
            </option>
          ))}
        </select>
      </label>
    </aside>
  );
}
