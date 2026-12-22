import { Bell, BellOff, X } from 'lucide-react';
import { useState } from 'react';

import { ActionButton, IconButton } from '@/shared/ui/tamagui';
import { Typography } from '@/shared/ui/tamagui/Typography';

import type { PushNotificationsController } from '../hooks/usePushNotifications';
import { canEnablePush, resolvePushFloatingMode } from '../model/pushUiState';
import { PushGuideModal } from './PushGuideModal';
import styles from './PushSetupPrompt.module.css';

type Props = {
  push: PushNotificationsController;
  /** Oculta o gatilho flutuante (ex.: durante o modo de chamada expandido estilo Meet). */
  hidden?: boolean;
  /** Desloca o aviso para baixo quando o usuário está compartilhando a própria tela no mapa. */
  belowSelfShare?: boolean;
  /** Desloca o aviso para baixo no mobile quando há barra de chamada + controles de zoom. */
  belowMobileCall?: boolean;
};

export function PushSetupPrompt({
  push,
  hidden = false,
  belowSelfShare = false,
  belowMobileCall = false,
}: Props) {
  const [guideOpen, setGuideOpen] = useState(false);
  const [message, setMessage] = useState('');

  const activate = async () => {
    const enabled = await push.enable();
    if (enabled) {
      setMessage('');
    } else if (
      push.permission === 'denied' ||
      (typeof Notification !== 'undefined' &&
        Notification.permission === 'denied')
    ) {
      setMessage('A permissão está bloqueada. Veja como liberá-la no guia.');
      setGuideOpen(true);
    } else {
      setMessage(
        'Não foi possível ativar agora. Confira a conexão e as configurações do navegador.',
      );
    }
  };

  const openGuide = () => setGuideOpen(true);
  const canEnable = canEnablePush({
    subscribed: push.subscribed,
    permission: push.permission,
    configEnabled: push.config?.enabled ?? null,
  });
  const mode = resolvePushFloatingMode({
    hidden,
    subscribed: push.subscribed,
    dismissed: push.promptDismissed,
  });

  if (mode === 'hidden' && !guideOpen) return null;

  const offsetClasses = [
    belowSelfShare ? styles.belowSelfShare : '',
    belowMobileCall ? styles.belowMobileCall : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <>
      {mode === 'prompt' ? (
        <aside
          className={`${styles.prompt} ${offsetClasses}`.trim()}
          aria-live="polite"
        >
          <div className={styles.close}>
            <IconButton
              variant="ghost"
              size="md"
              icon={<X size={16} />}
              aria-label="Dispensar aviso de notificações"
              onPress={push.dismissPrompt}
            />
          </div>
          <div className={styles.heading}>
            <span className={styles.icon} aria-hidden="true">
              <Bell size={18} />
            </span>
            <div className={styles.headingText}>
              <Typography
                className={styles.title}
                variant="label"
                tone="primary"
                role="heading"
                aria-level={2}
              >
                Não perca mensagens
              </Typography>
              <Typography
                className={styles.description}
                variant="bodySm"
                tone="muted"
              >
                Receba avisos deste servidor mesmo fora do app.
              </Typography>
            </div>
          </div>
          {push.permission === 'denied' ? (
            <Typography className={styles.status} variant="bodySm" tone="muted">
              A permissão foi bloqueada no navegador. Libere-a nas configurações
              do site para continuar.
            </Typography>
          ) : push.permission === 'unsupported' ? (
            <Typography className={styles.status} variant="bodySm" tone="muted">
              Este navegador ou contexto não oferece Push. Use HTTPS e consulte
              o guia para ver as opções disponíveis.
            </Typography>
          ) : push.config && !push.config.enabled ? (
            <Typography className={styles.status} variant="bodySm" tone="muted">
              O servidor ainda não configurou o envio Push. Você pode consultar
              o guia de ativação.
            </Typography>
          ) : null}
          {message ? (
            <Typography className={styles.status} variant="bodySm" tone="muted">
              {message}
            </Typography>
          ) : null}
          <div className={styles.actions}>
            <ActionButton
              variant="primary"
              size="lg"
              onPress={() => void activate()}
              disabled={!canEnable || push.busy}
            >
              {push.busy ? 'Ativando…' : 'Ativar notificações'}
            </ActionButton>
            <ActionButton variant="secondary" size="lg" onPress={openGuide}>
              Como habilitar
            </ActionButton>
          </div>
        </aside>
      ) : mode === 'reopen' ? (
        <div className={`${styles.reopen} ${offsetClasses}`.trim()}>
          <IconButton
            variant="default"
            size="md"
            icon={<BellOff size={18} />}
            aria-label="Configurar notificações"
            title="Configurar notificações"
            onPress={push.reopenPrompt}
          />
        </div>
      ) : null}

      {guideOpen ? (
        <PushGuideModal
          permission={push.permission}
          canEnable={canEnable}
          busy={push.busy}
          onActivate={() => void activate()}
          onClose={() => setGuideOpen(false)}
        />
      ) : null}
    </>
  );
}
