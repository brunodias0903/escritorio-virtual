import { Moon, Sun, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Text, XStack, YStack } from 'tamagui';

import { authApi } from '@/app/api';
import { beginSession } from '@/app/session';
import {
  LocalLoginForm,
  type PendingGoogleMfa,
} from '@/features/auth/components/LocalLoginForm';
import {
  LocalRegisterForm,
  type GoogleRegisterPrefill,
} from '@/features/auth/components/LocalRegisterForm';
import { ResetPasswordForm } from '@/features/auth/components/ResetPasswordForm';
import { LegalModal } from '@/features/legal/LegalModal';
import { useSessionStore } from '@/features/session/model/sessionStore';
import { useThemeStore } from '@/features/theme/themeStore';
import { APP_NAME, errorMessage, type AuthOptions } from '@/shared/domain';

import styles from './LoginPage.module.css';

type View = 'login' | 'register' | 'reset';

type GoogleHashAction =
  | { type: 'login'; token: string }
  | { type: 'register'; token: string }
  | { type: 'error'; code: string };

const parseGoogleHashAction = (hash: string): GoogleHashAction | null => {
  const cleaned = hash.replace(/^#/, '');
  if (!cleaned) return null;
  const params = new URLSearchParams(cleaned);
  const googleError = params.get('googleAuthError');
  if (googleError) return { type: 'error', code: googleError };
  const googleLogin = params.get('googleLogin');
  if (googleLogin) return { type: 'login', token: googleLogin };
  const googleRegister = params.get('googleRegister');
  if (googleRegister) return { type: 'register', token: googleRegister };
  return null;
};

function BrandMark() {
  return (
    <span className={styles.brandIcon} aria-hidden="true">
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect width="18" height="18" x="3" y="3" rx="4" />
        <path d="M9 3v18" />
        <path d="M3 12h6" />
      </svg>
    </span>
  );
}

/**
 * Tela de entrada monocromática Liquid Glass (Dark e Light):
 * - Esquerda: marca minimalista, headline acolhedora e 3 pílulas de recursos;
 * - Direita: cartão concêntrico (28px) com abas Entrar | Criar conta, Google e e-mail.
 */
export function LoginPage() {
  const themeMode = useThemeStore((s) => s.mode);
  const toggleThemeMode = useThemeStore((s) => s.toggleMode);

  const [initialGoogleAction] = useState<GoogleHashAction | null>(() =>
    parseGoogleHashAction(window.location.hash),
  );
  const [view, setView] = useState<View>('login');
  const [legalOpen, setLegalOpen] = useState(false);
  const [googleNotice, setGoogleNotice] = useState(() =>
    initialGoogleAction?.type === 'error'
      ? errorMessage(initialGoogleAction.code)
      : '',
  );
  const [googleBusy, setGoogleBusy] = useState(
    () =>
      initialGoogleAction?.type === 'login' ||
      initialGoogleAction?.type === 'register',
  );
  const [googlePrefill, setGooglePrefill] =
    useState<GoogleRegisterPrefill | null>(null);
  const [pendingGoogleMfa, setPendingGoogleMfa] =
    useState<PendingGoogleMfa | null>(null);
  const sessionNotice = useSessionStore((s) => s.notice);
  const clearNotice = useSessionStore((s) => s.clearNotice);
  const [options, setOptions] = useState<AuthOptions>({
    emailCodes: false,
    domains: [],
    allowRegistration: true,
  });
  const { emailCodes } = options;
  const allowRegistration = options.allowRegistration !== false;
  const activeNotice = sessionNotice || googleNotice;

  useEffect(() => {
    let active = true;
    void authApi.options().then((result) => {
      if (active && result.ok) setOptions(result.data);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!initialGoogleAction) return;
    if (window.location.hash) {
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}`,
      );
    }
    if (initialGoogleAction.type === 'error') return;

    let active = true;
    if (initialGoogleAction.type === 'login') {
      void authApi.googleLogin(initialGoogleAction.token).then((res) => {
        if (!active) return;
        setGoogleBusy(false);
        if (res.ok) {
          beginSession(res.data);
          return;
        }
        if (
          res.error === 'mfa_required' ||
          res.error === 'mfa_required_email'
        ) {
          setPendingGoogleMfa({
            token: initialGoogleAction.token,
            mode: res.error === 'mfa_required_email' ? 'email' : 'totp',
          });
          return;
        }
        setGoogleNotice(errorMessage(res.error));
      });
    } else if (initialGoogleAction.type === 'register') {
      void Promise.all([
        authApi.googlePrefill(initialGoogleAction.token),
        authApi.options(),
      ]).then(([res, optRes]) => {
        if (!active) return;
        if (optRes.ok) setOptions(optRes.data);
        setGoogleBusy(false);
        if (res.ok) {
          setGooglePrefill({
            token: initialGoogleAction.token,
            data: res.data,
          });
          setView('register');
          return;
        }
        setGoogleNotice(errorMessage(res.error));
      });
    }
    return () => {
      active = false;
    };
  }, [initialGoogleAction]);

  return (
    <main className={styles.page}>
      <div className={styles.ambientFrame} aria-hidden="true" />

      <button
        type="button"
        className={styles.themeToggleBtn}
        aria-label={
          themeMode === 'dark'
            ? 'Alternar para modo claro'
            : 'Alternar para modo escuro'
        }
        onClick={toggleThemeMode}
      >
        {themeMode === 'dark' ? (
          <Sun size={17} strokeWidth={1.6} aria-hidden={true} />
        ) : (
          <Moon size={17} strokeWidth={1.6} aria-hidden={true} />
        )}
      </button>

      <div className={styles.shell}>
        <section className={styles.hero} aria-label="Apresentação">
          <header className={styles.brandBar}>
            <BrandMark />
            <span className={styles.brandName}>{APP_NAME}</span>
          </header>

          <div className={styles.heroCopy}>
            <h1 className={styles.heroTitle}>
              Trabalhe junto, como se estivesse ao lado.
            </h1>
            <p className={styles.heroSubtitle}>
              Um espaço 2D leve e silencioso para conversas espontâneas, salas
              de reunião e trabalho em equipe sem atrito.
            </p>
          </div>

          <div className={styles.featurePills}>
            <span className={styles.featurePill}>
              <span className={styles.featureDot} aria-hidden="true" />
              <span>Conversas por proximidade</span>
            </span>
            <span className={styles.featurePill}>Salas &amp; agenda</span>
            <span className={styles.featurePill}>Chat integrado</span>
          </div>
        </section>

        <section className={styles.panel} aria-label="Autenticação">
          <div
            className={`${styles.authCard} ${view === 'register' ? styles.authCardWide : ''}`}
          >
            {view !== 'reset' ? (
              <div
                role="tablist"
                aria-label="Modo de acesso"
                className={styles.modeTabs}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={view === 'login'}
                  className={`${styles.modeTab} ${view === 'login' ? styles.modeTabActive : ''}`}
                  onClick={() => setView('login')}
                >
                  Entrar
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={view === 'register'}
                  className={`${styles.modeTab} ${view === 'register' ? styles.modeTabActive : ''}`}
                  onClick={() => setView('register')}
                >
                  Criar conta
                </button>
              </div>
            ) : null}

            {activeNotice ? (
              <XStack
                role="alert"
                alignItems="center"
                justifyContent="space-between"
                gap="$2.5"
                padding="$3"
                borderRadius="$lg"
                backgroundColor="$dangerBg"
                borderColor="$dangerBorder"
                borderWidth={1}
              >
                <Text
                  fontFamily="$body"
                  fontSize="$3"
                  color="$dangerText"
                  flex={1}
                >
                  {activeNotice}
                </Text>
                <Button
                  padding="$1.5"
                  backgroundColor="transparent"
                  borderWidth={0}
                  aria-label="Fechar aviso"
                  color="$dangerText"
                  onPress={() => {
                    clearNotice();
                    setGoogleNotice('');
                  }}
                >
                  <X size={15} aria-hidden={true} />
                </Button>
              </XStack>
            ) : null}

            {googleBusy ? (
              <YStack padding="$4" alignItems="center" gap="$2">
                <Text fontFamily="$body" fontSize="$4" color="$textPrimary">
                  Conectando com sua conta Google…
                </Text>
                <Text
                  fontFamily="$body"
                  fontSize="$2"
                  color="$textMuted"
                  textAlign="center"
                >
                  Validando convite e preparando seu acesso ao escritório.
                </Text>
              </YStack>
            ) : view === 'register' ? (
              allowRegistration || googlePrefill ? (
                <LocalRegisterForm
                  key={
                    googlePrefill
                      ? `google:${googlePrefill.data.email}`
                      : 'manual'
                  }
                  emailCodes={emailCodes}
                  domains={options.domains}
                  googlePrefill={googlePrefill}
                  onClearGooglePrefill={() => setGooglePrefill(null)}
                  onBack={() => {
                    setGooglePrefill(null);
                    setView('login');
                  }}
                />
              ) : (
                <YStack
                  padding="$4"
                  alignItems="center"
                  gap="$3"
                  borderRadius="$lg"
                  backgroundColor="$surface1"
                  borderColor="$borderSubtle"
                  borderWidth={1}
                >
                  <Text
                    fontFamily="$body"
                    fontSize="$4"
                    color="$textPrimary"
                    textAlign="center"
                  >
                    Novos cadastros estão indisponíveis neste ambiente.
                  </Text>
                  <Text
                    fontFamily="$body"
                    fontSize="$2"
                    color="$textMuted"
                    textAlign="center"
                  >
                    Peça um convite ou entre com uma conta existente.
                  </Text>
                  <Button variant="secondary" onPress={() => setView('login')}>
                    Voltar para entrar
                  </Button>
                </YStack>
              )
            ) : view === 'reset' && emailCodes ? (
              <ResetPasswordForm onBack={() => setView('login')} />
            ) : (
              <LocalLoginForm
                pendingGoogleMfa={pendingGoogleMfa}
                onCancelGoogleMfa={() => setPendingGoogleMfa(null)}
                onRegister={
                  allowRegistration ? () => setView('register') : undefined
                }
                onForgot={emailCodes ? () => setView('reset') : undefined}
              />
            )}

            <YStack alignItems="center" paddingTop="$1">
              <Text
                role="button"
                tabIndex={0}
                fontFamily="$body"
                fontSize="$2"
                color="$textMuted"
                textAlign="center"
                cursor="pointer"
                onPress={() => setLegalOpen(true)}
              >
                Termos de uso e Privacidade (LGPD)
              </Text>
            </YStack>
          </div>
        </section>
      </div>

      {legalOpen ? <LegalModal onClose={() => setLegalOpen(false)} /> : null}
    </main>
  );
}
