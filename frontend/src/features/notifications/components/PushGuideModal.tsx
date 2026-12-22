import { Bell } from 'lucide-react';

import { ActionButton, ModalFrame } from '@/shared/ui/tamagui';

import type { PushPermissionState } from '../model/pushUiState';
import styles from './PushGuideModal.module.css';

type Props = {
  permission: PushPermissionState;
  canEnable: boolean;
  busy: boolean;
  onActivate?: () => void;
  onClose: () => void;
};

/**
 * Guia de configuração de notificações Push reutilizável entre o aviso flutuante
 * no mapa e a aba Notificações em Minha Conta.
 */
export function PushGuideModal({
  permission,
  canEnable,
  busy,
  onActivate,
  onClose,
}: Props) {
  const showActivateAction =
    Boolean(onActivate) && canEnable && permission !== 'denied';

  return (
    <ModalFrame
      title="Habilite as notificações"
      subtitle="Guia de configuração"
      icon={<Bell size={18} color="var(--accent-link)" aria-hidden={true} />}
      maxWidth={560}
      zIndex={1350}
      onClose={onClose}
      footer={
        <ActionButton
          variant="primary"
          size="lg"
          fullWidth
          disabled={busy}
          onPress={() => {
            onClose();
            if (showActivateAction) onActivate?.();
          }}
        >
          {showActivateAction ? 'Ativar agora' : 'Entendi'}
        </ActionButton>
      }
    >
      <div className={styles.guideContent}>
        <p>
          Autorize as notificações do site e também confira se o navegador pode
          enviar avisos nas configurações do aparelho.
        </p>
        <h3>Computador</h3>
        <ol>
          <li>Abra as permissões do site pelo ícone ao lado do endereço.</li>
          <li>Em Notificações, selecione Permitir e recarregue o app.</li>
          <li>Confira também as notificações do navegador no sistema.</li>
        </ol>
        <h3>Android</h3>
        <ol>
          <li>Abra as configurações do site no menu do navegador.</li>
          <li>Permita Notificações para este endereço.</li>
          <li>Se instalou o PWA, confira as permissões do app no Android.</li>
        </ol>
        <h3>iPhone e iPad</h3>
        <ol>
          <li>
            No Safari, use Compartilhar e escolha Adicionar à Tela de Início.
          </li>
          <li>Abra o app instalado e toque em Ativar notificações.</li>
          <li>Confira Notificações nas configurações do iOS/iPadOS.</li>
        </ol>
        <p className={styles.note}>
          Push exige HTTPS (exceto localhost). Se você bloqueou o pedido, altere
          a permissão nas configurações do site. Com o app aberto, ele pode
          tocar o som local após sua primeira interação; em segundo plano, o som
          é controlado pelo navegador e pelo sistema.
        </p>
      </div>
    </ModalFrame>
  );
}
