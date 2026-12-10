import { BellRing, MessageSquare, Unlock, X } from 'lucide-react';

import styles from './NudgeAlertPopup.module.css';

export type IncomingNudge = {
  id: number;
  fromEmail: string;
  fromName: string;
  source: 'desk' | 'people';
};

type Props = {
  nudge: IncomingNudge;
  canUnlockDesk: boolean;
  onOpenChat: (email: string) => void;
  onUnlockDesk?: () => void;
  onDismiss: () => void;
};

/** Alerta exibido quando outro colega cutuca o usuário (pela mesa bloqueada ou pela aba Pessoas). */
export function NudgeAlertPopup({
  nudge,
  canUnlockDesk,
  onOpenChat,
  onUnlockDesk,
  onDismiss,
}: Props) {
  return (
    <div
      className={styles.card}
      role="alertdialog"
      aria-live="assertive"
      aria-label={`${nudge.fromName} cutucou você`}
    >
      <div className={styles.header}>
        <span className={styles.badge}>
          <BellRing size={13} />
          Cutucada recebida
        </span>
        <button
          type="button"
          className={styles.closeBtn}
          aria-label="Fechar aviso de cutucada"
          onClick={onDismiss}
        >
          <X size={14} />
        </button>
      </div>

      <p className={styles.title}>
        {nudge.source === 'desk'
          ? `${nudge.fromName} cutucou você na sua mesa bloqueada!`
          : `${nudge.fromName} cutucou você!`}
      </p>
      <p className={styles.subtitle}>
        {nudge.source === 'desk'
          ? 'Essa pessoa quer falar com você. Você pode abrir o chat ou desbloquear sua mesa.'
          : 'Essa pessoa quer chamar sua atenção para conversar.'}
      </p>

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.primaryBtn}
          onClick={() => {
            onOpenChat(nudge.fromEmail);
            onDismiss();
          }}
        >
          <MessageSquare size={13} />
          Abrir chat
        </button>
        {nudge.source === 'desk' && canUnlockDesk && onUnlockDesk ? (
          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={() => {
              onUnlockDesk();
              onDismiss();
            }}
          >
            <Unlock size={13} />
            Desbloquear mesa
          </button>
        ) : null}
        <button
          type="button"
          className={styles.secondaryBtn}
          onClick={onDismiss}
        >
          Ok
        </button>
      </div>
    </div>
  );
}
