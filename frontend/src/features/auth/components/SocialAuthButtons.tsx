import { useState } from 'react';
import { Separator, Text, XStack, YStack } from 'tamagui';

import { authApi } from '@/app/api';
import { errorMessage } from '@/shared/domain';
import { ActionButton } from '@/shared/ui/tamagui';

export type OAuthProvider = 'google';

function GoogleIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12Z"
      />
      <path
        fill="#34A853"
        d="M3.6 7.4l3.2 2.3C7.7 7.6 9.7 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 8.3 2.5 5.1 4.6 3.6 7.4Z"
      />
      <path
        fill="#FBBC05"
        d="M12 21.5c2.5 0 4.7-.8 6.3-2.3l-2.9-2.4c-.8.6-1.9 1-3.4 1-3.8 0-5.1-2.5-5.4-3.8l-3.2 2.5C4.9 19.3 8.2 21.5 12 21.5Z"
      />
      <path
        fill="#4285F4"
        d="M21.1 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.4c-.3 1.2-1 2.2-2 2.9l2.9 2.4c1.7-1.6 2.8-4 2.8-7.6Z"
      />
    </svg>
  );
}

type Props = {
  /** Sugestão de e-mail enviada como `login_hint` para o Google. */
  loginHint?: string;
  /** Rótulo exibido no botão (padrão: "Continuar com Google"). */
  label?: string;
  /** Callback customizado (útil para testes). */
  onSelectProvider?: (provider: OAuthProvider) => void;
};

/**
 * Acesso rápido via Google / Google Workspace (já solicita permissão do Google Agenda).
 */
export function SocialAuthButtons({
  loginHint,
  label = 'Continuar com Google',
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

  return (
    <YStack gap="$3" width="100%" marginTop="$1">
      <XStack alignItems="center" gap="$3">
        <Separator flex={1} borderColor="$borderSubtle" />
        <Text fontFamily="$body" fontSize="$2" color="$textMuted">
          Ou continue com
        </Text>
        <Separator flex={1} borderColor="$borderSubtle" />
      </XStack>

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
    </YStack>
  );
}
