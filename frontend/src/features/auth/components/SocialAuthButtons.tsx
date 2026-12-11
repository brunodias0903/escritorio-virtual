import { useState } from 'react';
import { Separator, Text, XStack, YStack } from 'tamagui';

import { authApi } from '@/app/api';
import { errorMessage } from '@/shared/domain';
import { ActionButton } from '@/shared/ui/tamagui';

export type OAuthProvider = 'google';

/** Ícone monocromático do Google conforme Design System Liquid Glass (Stitch 7). */
function GoogleIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z" />
    </svg>
  );
}

type Props = {
  /** Sugestão de e-mail enviada como `login_hint` para o Google. */
  loginHint?: string;
  /** Rótulo exibido no botão (padrão: "Continuar com Google"). */
  label?: string;
  /** Posição do separador ("top" ou "bottom"). */
  dividerPosition?: 'top' | 'bottom';
  /** Texto do separador. */
  dividerText?: string;
  /** Callback customizado (útil para testes). */
  onSelectProvider?: (provider: OAuthProvider) => void;
};

/**
 * Acesso rápido via Google / Google Workspace (já solicita permissão do Google Agenda).
 */
export function SocialAuthButtons({
  loginHint,
  label = 'Continuar com Google',
  dividerPosition = 'top',
  dividerText = 'ou use seu e-mail',
  onSelectProvider,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const handleGoogle = async () => {
    if (onSelectProvider) {
      onSelectProvider('google');
      return;
    }
    setBusy(true);
    setNotice('');
    const res = await authApi.getGoogleAuthUrl(loginHint);
    if (!res.ok) {
      setBusy(false);
      setNotice(errorMessage(res.error));
      return;
    }
    window.location.href = res.data.url;
  };

  const divider = (
    <XStack alignItems="center" gap="$3">
      <Separator flex={1} borderColor="$borderSubtle" />
      <Text fontFamily="$body" fontSize="$2" color="$textMuted">
        {dividerText}
      </Text>
      <Separator flex={1} borderColor="$borderSubtle" />
    </XStack>
  );

  return (
    <YStack gap="$3" width="100%">
      {dividerPosition === 'top' ? divider : null}

      <XStack gap="$2.5">
        <ActionButton
          type="button"
          variant="oauth"
          flex={1}
          minHeight={44}
          disabled={busy}
          aria-label={label}
          icon={<GoogleIcon />}
          onPress={() => void handleGoogle()}
        >
          {busy ? 'Redirecionando…' : label}
        </ActionButton>
      </XStack>

      {notice ? (
        <Text
          role="alert"
          aria-live="polite"
          fontFamily="$body"
          fontSize="$2"
          color="$dangerText"
          textAlign="center"
        >
          {notice}
        </Text>
      ) : null}

      {dividerPosition === 'bottom' ? divider : null}
    </YStack>
  );
}
