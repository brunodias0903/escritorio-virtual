import { Bell, BellOff, Check, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import type { ChatNotifyMode } from '@/features/chat/model/notificationPrefsStore';
import { usePushNotifications } from '../hooks/usePushNotifications';
import styles from './PushSetupPrompt.module.css';

const DISMISSED_KEY = 'ev.push.promptDismissed';

export function PushSetupPrompt({
  token,
  notifyMode,
}: {
  token: string;
  notifyMode: ChatNotifyMode;
}) {
  const push = usePushNotifications(token, notifyMode);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return window.localStorage.getItem(DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [guideOpen, setGuideOpen] = useState(false);
  const [message, setMessage] = useState('');
  const dialogRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!guideOpen) return;
    const firstControl =
      dialogRef.current?.querySelector<HTMLElement>('button, a[href]');
    firstControl?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setGuideOpen(false);
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const controls = dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not(:disabled), a[href]',
      );
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [guideOpen]);

  const dismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      // Armazenamento local opcional.
    }
  };

  const activate = async () => {
    const enabled = await push.enable();
    if (enabled) {
      setMessage('Notificações ativadas neste dispositivo.');
      try {
        window.localStorage.removeItem(DISMISSED_KEY);
      } catch {
        // Armazenamento local opcional.
      }
      setDismissed(false);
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
  const canEnable =
    push.config?.enabled &&
    push.permission !== 'unsupported' &&
    push.permission !== 'denied';
  const shouldShow = !dismissed && !push.subscribed;

  return (
    <>
      {shouldShow ? (
        <aside className={styles.prompt} aria-live="polite">
          <button
            type="button"
            className={styles.close}
            aria-label="Dispensar aviso de notificações"
            onClick={dismiss}
          >
            <X size={16} />
          </button>
          <div className={styles.heading}>
            <span className={styles.icon} aria-hidden="true">
              <Bell size={18} />
            </span>
            <div>
              <strong>Não perca mensagens</strong>
              <p>Receba avisos deste servidor mesmo fora do app.</p>
            </div>
          </div>
          {push.permission === 'denied' ? (
            <p className={styles.status}>
              A permissão foi bloqueada no navegador. Libere-a nas configurações
              do site para continuar.
            </p>
          ) : push.permission === 'unsupported' ? (
            <p className={styles.status}>
              Este navegador ou contexto não oferece Push. Use HTTPS e consulte
              o guia para ver as opções disponíveis.
            </p>
          ) : push.config && !push.config.enabled ? (
            <p className={styles.status}>
              O servidor ainda não configurou o envio Push. Você pode consultar
              o guia de ativação.
            </p>
          ) : null}
          {message ? <p className={styles.status}>{message}</p> : null}
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.primary}
              onClick={() => void activate()}
              disabled={!canEnable || push.busy}
            >
              {push.busy ? 'Ativando…' : 'Ativar notificações'}
            </button>
            <button
              type="button"
              className={styles.secondary}
              onClick={openGuide}
            >
              Como habilitar
            </button>
          </div>
        </aside>
      ) : !push.subscribed ? (
        <button
          type="button"
          className={styles.reopen}
          aria-label="Configurar notificações"
          title="Configurar notificações"
          onClick={() => {
            setDismissed(false);
            try {
              window.localStorage.removeItem(DISMISSED_KEY);
            } catch {
              // Armazenamento local opcional.
            }
          }}
        >
          <BellOff size={18} />
        </button>
      ) : (
        <button
          type="button"
          className={`${styles.reopen} ${styles.active}`}
          aria-label="Notificações ativadas neste dispositivo"
          title="Notificações ativadas neste dispositivo"
          onClick={() => void push.disable()}
          disabled={push.busy}
        >
          <Check size={18} />
        </button>
      )}

      {guideOpen ? (
        <div
          className={styles.backdrop}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setGuideOpen(false);
          }}
        >
          <section
            ref={dialogRef}
            className={styles.dialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="push-guide-title"
          >
            <header className={styles.dialogHeader}>
              <div>
                <span className={styles.eyebrow}>GUIA DE CONFIGURAÇÃO</span>
                <h2 id="push-guide-title">Habilite as notificações</h2>
              </div>
              <button
                type="button"
                className={styles.close}
                aria-label="Fechar guia"
                onClick={() => setGuideOpen(false)}
              >
                <X size={18} />
              </button>
            </header>
            <div className={styles.guideContent}>
              <p>
                Autorize as notificações do site e também confira se o navegador
                pode enviar avisos nas configurações do aparelho.
              </p>
              <h3>Computador</h3>
              <ol>
                <li>
                  Abra as permissões do site pelo ícone ao lado do endereço.
                </li>
                <li>Em Notificações, selecione Permitir e recarregue o app.</li>
                <li>Confira também as notificações do navegador no sistema.</li>
              </ol>
              <h3>Android</h3>
              <ol>
                <li>Abra as configurações do site no menu do navegador.</li>
                <li>Permita Notificações para este endereço.</li>
                <li>
                  Se instalou o PWA, confira as permissões do app no Android.
                </li>
              </ol>
              <h3>iPhone e iPad</h3>
              <ol>
                <li>
                  No Safari, use Compartilhar e escolha Adicionar à Tela de
                  Início.
                </li>
                <li>Abra o app instalado e toque em Ativar notificações.</li>
                <li>Confira Notificações nas configurações do iOS/iPadOS.</li>
              </ol>
              <p className={styles.note}>
                Push exige HTTPS (exceto localhost). Se você bloqueou o pedido,
                altere a permissão nas configurações do site. Com o app aberto,
                ele pode tocar o som local após sua primeira interação; em
                segundo plano, o som é controlado pelo navegador e pelo sistema.
              </p>
            </div>
            <footer className={styles.dialogFooter}>
              <button
                type="button"
                className={styles.primary}
                onClick={() => {
                  setGuideOpen(false);
                  if (push.permission !== 'denied') void activate();
                }}
                disabled={!canEnable || push.busy}
              >
                {push.permission === 'denied' ? 'Entendi' : 'Ativar agora'}
              </button>
            </footer>
          </section>
        </div>
      ) : null}
    </>
  );
}
