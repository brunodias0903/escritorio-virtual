export const PUSH_PROMPT_DISMISSED_KEY = 'ev.push.promptDismissed';

export type PushPermissionState = NotificationPermission | 'unsupported';

export type PushFloatingMode = 'hidden' | 'prompt' | 'reopen';

export type PushAccountStatus = {
  badgeLabel: 'Ativadas' | 'Desativadas' | 'Bloqueadas' | 'Indisponível';
  badgeTone: 'success' | 'neutral' | 'danger';
  description: string;
  canEnable: boolean;
  canDisable: boolean;
};

export function canEnablePush(input: {
  subscribed: boolean;
  permission: PushPermissionState;
  configEnabled: boolean | null;
}): boolean {
  return (
    !input.subscribed &&
    input.permission !== 'unsupported' &&
    input.permission !== 'denied' &&
    input.configEnabled !== false
  );
}

/**
 * Decide o modo de exibição do aviso flutuante sobre o mapa.
 * Quando o dispositivo já está inscrito (`subscribed === true`) ou a chamada
 * está expandida (`hidden === true`), nenhum controle flutuante é exibido.
 */
export function resolvePushFloatingMode(input: {
  hidden?: boolean;
  subscribed: boolean;
  dismissed: boolean;
}): PushFloatingMode {
  if (input.hidden || input.subscribed) return 'hidden';
  return input.dismissed ? 'reopen' : 'prompt';
}

export function describePushAccountStatus(input: {
  subscribed: boolean;
  permission: PushPermissionState;
  configEnabled: boolean | null;
}): PushAccountStatus {
  if (input.subscribed) {
    return {
      badgeLabel: 'Ativadas',
      badgeTone: 'success',
      description:
        'Este dispositivo está inscrito para receber notificações mesmo com o app em segundo plano ou fechado.',
      canEnable: false,
      canDisable: true,
    };
  }

  if (input.permission === 'denied') {
    return {
      badgeLabel: 'Bloqueadas',
      badgeTone: 'danger',
      description:
        'A permissão está bloqueada no navegador. Libere-a nas configurações do site e consulte o guia se precisar de ajuda.',
      canEnable: false,
      canDisable: false,
    };
  }

  if (input.permission === 'unsupported') {
    return {
      badgeLabel: 'Indisponível',
      badgeTone: 'neutral',
      description:
        'Este navegador ou contexto não oferece suporte a Web Push. Use HTTPS (ou PWA instalado no iOS) e consulte o guia.',
      canEnable: false,
      canDisable: false,
    };
  }

  if (input.configEnabled === false) {
    return {
      badgeLabel: 'Indisponível',
      badgeTone: 'neutral',
      description:
        'O servidor ainda não configurou o envio de notificações Push. Consulte o guia para mais detalhes.',
      canEnable: false,
      canDisable: false,
    };
  }

  return {
    badgeLabel: 'Desativadas',
    badgeTone: 'neutral',
    description:
      'Ative para receber avisos de mensagens deste e de outros servidores mesmo quando não estiver com o app aberto.',
    canEnable: true,
    canDisable: false,
  };
}
