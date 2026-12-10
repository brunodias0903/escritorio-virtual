import { CalendarCheck2, Clock, Lock, LogIn, Users } from 'lucide-react';

import type { ActiveSpaceReservation } from '@/shared/domain';

import { formatTimeRange } from '../model/calendarGrid';
import styles from './ReservedSpaceBalloon.module.css';

type Props = {
  x: number;
  y: number;
  placeBelow?: boolean;
  areaName: string;
  reservation: ActiveSpaceReservation;
  organizerLabel: string;
  canEnter: boolean;
  isInside: boolean;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onEnter?: () => void;
};

/** Balão exibido ao passar o mouse (ou tocar) sobre uma sala ou mesa reservada agora. */
export function ReservedSpaceBalloon({
  x,
  y,
  placeBelow = false,
  areaName,
  reservation,
  organizerLabel,
  canEnter,
  isInside,
  onMouseEnter,
  onMouseLeave,
  onEnter,
}: Props) {
  const totalParticipants = 1 + reservation.attendees.length;
  const participantsLabel =
    totalParticipants === 1
      ? '1 participante'
      : `${totalParticipants} participantes`;

  return (
    <div
      className={`${styles.anchor} ${placeBelow ? styles.anchorBelow : ''}`}
      style={{ left: x, top: y }}
      role="tooltip"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <div
        className={`${styles.balloon} ${canEnter ? styles.balloonAllowed : ''}`}
      >
        {placeBelow ? (
          <span className={styles.arrowTop} aria-hidden="true" />
        ) : null}

        <div className={styles.header}>
          <span
            className={`${styles.badge} ${canEnter ? styles.badgeAllowed : ''}`}
          >
            {canEnter ? <CalendarCheck2 size={12} /> : <Lock size={12} />}
            {canEnter ? 'Reservada (você participa)' : 'Sala reservada'}
          </span>
          <span className={styles.time}>
            <Clock size={11} />
            {formatTimeRange(reservation.startsAt, reservation.endsAt)}
          </span>
        </div>

        <div className={styles.spaceName}>{areaName}</div>
        <div className={styles.title}>{reservation.title}</div>

        <div className={styles.meta}>
          <Users size={12} />
          <span>
            Org.: {organizerLabel} · {participantsLabel}
          </span>
        </div>

        {canEnter ? (
          !isInside && onEnter ? (
            <button type="button" className={styles.enterBtn} onClick={onEnter}>
              <LogIn size={13} />
              Ir para a reunião
            </button>
          ) : null
        ) : (
          <p className={styles.restrictionNote}>
            Local reservado no momento. Apenas os envolvidos nesta reunião podem
            entrar.
          </p>
        )}

        {!placeBelow ? (
          <span className={styles.arrow} aria-hidden="true" />
        ) : null}
      </div>
    </div>
  );
}
