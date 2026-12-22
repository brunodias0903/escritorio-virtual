import { useState, type FormEvent } from 'react';

import { authApi } from '@/app/api';
import { beginSession } from '@/app/session';
import {
  recommendedPrefsForNeeds,
  useAccessibilityStore,
} from '@/features/accessibility/accessibilityStore';
import {
  ACCESSIBILITY_NEEDS,
  ACCESSIBILITY_NEED_LABELS,
  GENDER_IDENTITIES,
  GENDER_IDENTITY_LABELS,
  PRONOUN_PRESETS,
  errorMessage,
  type AccessibilityNeed,
  type GenderIdentity,
  type GoogleAuthPrefillResponse,
} from '@/shared/domain';
import { Button } from '@/shared/ui/Button';
import { Field } from '@/shared/ui/Field';

import { validateRegister } from '../model/validation';
import styles from './AuthForm.module.css';
import { BriefcaseIcon, LockIcon, MailIcon, UserIcon } from './AuthIcons';
import { CodeField } from './CodeField';
import { SocialAuthButtons } from './SocialAuthButtons';

export type GoogleRegisterPrefill = {
  token: string;
  data: GoogleAuthPrefillResponse;
};

type Props = {
  /** Pede o código do e-mail antes de criar a conta. */
  emailCodes: boolean;
  /** Domínios aceitos, só para a dica (ex.: "gmail.com", "outlook.com"). */
  domains: string[];
  /** Dados já pré-preenchidos a partir do fluxo "Continuar com Google". */
  googlePrefill?: GoogleRegisterPrefill | null;
  onClearGooglePrefill?: () => void;
  onBack: () => void;
};

const formatDomainsHint = (
  domains: string[],
): { text: string; title?: string } | null => {
  if (domains.length === 0) return null;
  const formatted = domains.map((d) => `@${d}`);
  if (formatted.length <= 3) {
    return { text: `Domínios aceitos: ${formatted.join(', ')}` };
  }
  const preview = formatted.slice(0, 3).join(', ');
  const rest = formatted.length - 3;
  return {
    text: `Aceita ${preview} e outros ${rest} provedores`,
    title: formatted.join(', '),
  };
};

/** Cadastro: nome completo, nickname, e-mail liberado no servidor, e senha (duas vezes). */
export function LocalRegisterForm({
  emailCodes,
  domains,
  googlePrefill = null,
  onClearGooglePrefill,
  onBack,
}: Props) {
  const domainsHint = formatDomainsHint(domains);
  const [fullName, setFullName] = useState(
    () => googlePrefill?.data.fullName ?? '',
  );
  const [nickname, setNickname] = useState(
    () => googlePrefill?.data.suggestedNickname ?? '',
  );
  const [email, setEmail] = useState(() => googlePrefill?.data.email ?? '');
  const [role, setRole] = useState('');
  const [code, setCode] = useState('');
  const [initialCodeSent, setInitialCodeSent] = useState(() =>
    Boolean(googlePrefill?.data.codeSent),
  );
  const [info, setInfo] = useState(() =>
    emailCodes && googlePrefill?.data.codeSent
      ? `Enviamos um código para ${googlePrefill.data.email}. Veja a sua caixa de entrada (e o spam).`
      : '',
  );
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [emailMarketingOptIn, setEmailMarketingOptIn] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [inclusionOpen, setInclusionOpen] = useState(false);
  const [genderIdentity, setGenderIdentity] =
    useState<GenderIdentity>('prefer_not_to_say');
  const [pronouns, setPronouns] = useState('');
  const [accessibilityNeeds, setAccessibilityNeeds] = useState<
    AccessibilityNeed[]
  >([]);
  const [error, setError] = useState(() =>
    emailCodes && googlePrefill && googlePrefill.data.codeSent === false
      ? 'Não foi possível enviar o código automaticamente. Clique em reenviar abaixo para tentar novamente.'
      : '',
  );
  const [busy, setBusy] = useState(false);
  const [emailEligible, setEmailEligible] = useState(() =>
    Boolean(googlePrefill),
  );

  const checkEligibility = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@')) {
      return setError('Informe um e-mail válido.');
    }
    setBusy(true);
    setError('');
    setInfo('');
    const res = await authApi.checkRegisterEmail(trimmed);
    if (!res.ok) {
      setBusy(false);
      setError(errorMessage(res.error));
      return;
    }
    if (emailCodes) {
      const codeRes = await authApi.requestCode({
        email: trimmed,
        purpose: 'register',
      });
      setBusy(false);
      if (!codeRes.ok) {
        if (codeRes.error === 'code_wait') {
          setInitialCodeSent(true);
          setInfo(
            `Já enviamos um código recentemente para ${trimmed}. Veja a sua caixa de entrada (e o spam).`,
          );
          setEmailEligible(true);
          return;
        }
        if (codeRes.error === 'mail_failed') {
          setInitialCodeSent(false);
          setError(errorMessage(codeRes.error));
          setEmailEligible(true);
          return;
        }
        setError(errorMessage(codeRes.error));
        return;
      }
      setInitialCodeSent(true);
      setInfo(
        `Enviamos um código para ${trimmed}. Veja a sua caixa de entrada (e o spam).`,
      );
    } else {
      setBusy(false);
    }
    setEmailEligible(true);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validation = validateRegister({
      fullName,
      nickname,
      email,
      ...(emailCodes ? { code } : {}),
      role,
      password,
      confirmPassword,
    });
    if (!acceptedTerms) {
      return setError(
        'Confirme que você tem 18 anos ou mais e aceita os Termos de Uso e Privacidade (LGPD).',
      );
    }
    if (!validation.ok) return setError(validation.message);
    setError('');
    setInfo('');
    setBusy(true);
    const accessibilityPrefs =
      accessibilityNeeds.length > 0
        ? recommendedPrefsForNeeds(accessibilityNeeds)
        : undefined;
    if (accessibilityPrefs) {
      useAccessibilityStore.getState().hydrate(accessibilityPrefs);
    }
    const result = await authApi.register({
      ...validation.data,
      emailMarketingOptIn,
      acceptedTerms: true,
      ...(googlePrefill ? { googleAuthToken: googlePrefill.token } : {}),
      ...(genderIdentity !== 'prefer_not_to_say' ? { genderIdentity } : {}),
      ...(pronouns.trim() ? { pronouns: pronouns.trim() } : {}),
      ...(accessibilityNeeds.length > 0 ? { accessibilityNeeds } : {}),
      ...(accessibilityPrefs ? { accessibilityPrefs } : {}),
    });
    setBusy(false);
    // A conta já entra direto. Depois, entra-se com o nickname (ou o e-mail) e a senha.
    if (result.ok) beginSession(result.data);
    else setError(errorMessage(result.error));
  };

  if (!emailEligible) {
    return (
      <form
        className={styles.form}
        onSubmit={(e) => void checkEligibility(e)}
        noValidate
      >
        <div className={styles.header}>
          <h2 className={styles.title}>Criar conta</h2>
          <p className={styles.subtitle}>
            Etapa 1: verifique se seu e-mail possui convite ou acesso liberado
          </p>
        </div>

        <Field
          label="E-mail"
          value={email}
          onChange={setEmail}
          type="email"
          autoComplete="email"
          placeholder="seu.nome@gmail.com"
          leadingIcon={<MailIcon />}
          hint={domainsHint?.text}
          hintTitle={domainsHint?.title}
          variant="auth"
          fullWidth
        />

        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}

        <div className={styles.actions}>
          <Button
            type="button"
            title="Voltar para o login"
            variant="secondary"
            onClick={onBack}
            fullWidth
          />
          <Button
            type="submit"
            title={busy ? 'Verificando…' : 'Continuar'}
            variant="gradient"
            disabled={busy || !email.trim()}
            fullWidth
          />
        </div>

        <SocialAuthButtons
          label="Cadastrar com Google"
          loginHint={email.includes('@') ? email : undefined}
        />
      </form>
    );
  }

  return (
    <form className={styles.form} onSubmit={(e) => void submit(e)} noValidate>
      <div className={styles.header}>
        <h2 className={styles.title}>Criar conta</h2>
        <p className={styles.subtitle}>
          {googlePrefill
            ? 'Dados preenchidos pela sua conta Google · '
            : 'Preencha seus dados para entrar no escritório · '}
          <button
            type="button"
            className={styles.inlineLink}
            onClick={() => {
              onClearGooglePrefill?.();
              setEmailEligible(false);
              setInitialCodeSent(false);
              setCode('');
              setInfo('');
              setError('');
            }}
          >
            Trocar e-mail
          </button>
        </p>
      </div>

      {googlePrefill ? (
        <div className={styles.googleBanner} role="status">
          <span className={styles.googleBannerTitle}>
            ✓ Conta Google verificada
            {googlePrefill.data.googleWorkspaceDomain
              ? ` (${googlePrefill.data.googleWorkspaceDomain})`
              : ''}
          </span>
          <span>
            {googlePrefill.data.calendarAuthorized
              ? 'Google Agenda já autorizado — será conectado automaticamente ao concluir o cadastro.'
              : 'Nome, usuário e e-mail preenchidos automaticamente.'}
          </span>
          <span>
            {emailCodes
              ? initialCodeSent
                ? 'Enviamos um código de confirmação para o seu e-mail. Informe-o abaixo e defina sua senha para concluir.'
                : 'Solicite o código de confirmação abaixo e defina sua senha para concluir.'
              : 'Defina sua senha abaixo para concluir o cadastro.'}
          </span>
        </div>
      ) : null}

      <div className={styles.row}>
        <Field
          label="Nome e sobrenome"
          value={fullName}
          onChange={setFullName}
          autoComplete="name"
          placeholder="Maria Silva"
          leadingIcon={<UserIcon />}
          maxLength={80}
          variant="auth"
          fullWidth
        />
        <Field
          label="Nome de usuário"
          value={nickname}
          onChange={setNickname}
          autoComplete="username"
          placeholder="maria.silva"
          leadingIcon={<UserIcon />}
          maxLength={20}
          variant="auth"
          fullWidth
        />
      </div>

      <Field
        label="E-mail"
        value={email}
        onChange={setEmail}
        type="email"
        autoComplete="email"
        placeholder="seu.nome@executive.com.br"
        leadingIcon={<MailIcon />}
        hint={
          googlePrefill
            ? 'E-mail vinculado à sua conta Google'
            : domainsHint?.text
        }
        hintTitle={googlePrefill ? undefined : domainsHint?.title}
        readOnly={Boolean(googlePrefill)}
        variant="auth"
        fullWidth
      />

      {emailCodes ? (
        <CodeField
          email={email}
          purpose="register"
          code={code}
          onCode={setCode}
          initiallySent={initialCodeSent}
          fullWidth
          onMessage={(text, kind) => {
            setError(kind === 'error' ? text : '');
            setInfo(kind === 'info' ? text : '');
          }}
        />
      ) : null}

      <Field
        label="Cargo / Função (opcional)"
        value={role}
        onChange={setRole}
        placeholder="Ex.: Desenvolvedor, Designer"
        leadingIcon={<BriefcaseIcon />}
        maxLength={60}
        variant="auth"
        fullWidth
      />

      <div className={styles.row}>
        <Field
          label="Senha (10+ caracteres)"
          value={password}
          onChange={setPassword}
          type="password"
          autoComplete="new-password"
          placeholder="Mínimo 10 caracteres"
          leadingIcon={<LockIcon />}
          variant="auth"
          fullWidth
        />
        <Field
          label="Confirme a senha"
          value={confirmPassword}
          onChange={setConfirmPassword}
          type="password"
          autoComplete="new-password"
          placeholder="Repita a senha"
          leadingIcon={<LockIcon />}
          variant="auth"
          fullWidth
        />
      </div>

      <button
        type="button"
        onClick={() => setInclusionOpen((v) => !v)}
        style={{
          alignSelf: 'flex-start',
          fontSize: 12.5,
          fontWeight: 600,
          color: 'var(--text-primary)',
          cursor: 'pointer',
          padding: '2px 0',
        }}
      >
        {inclusionOpen ? '▾' : '▸'} Inclusão, pronomes e acessibilidade
        (opcional)
      </button>

      {inclusionOpen ? (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            padding: 12,
            borderRadius: 12,
            background: 'var(--bg-surface-elevated)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <label
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              fontSize: 12,
              color: 'var(--text-secondary)',
            }}
          >
            <span>Identidade de gênero (opcional)</span>
            <select
              value={genderIdentity}
              onChange={(e) =>
                setGenderIdentity(e.target.value as GenderIdentity)
              }
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                background: 'var(--bg-input)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-subtle)',
                fontSize: 13,
              }}
            >
              {GENDER_IDENTITIES.map((g) => (
                <option key={g} value={g}>
                  {GENDER_IDENTITY_LABELS[g]}
                </option>
              ))}
            </select>
          </label>

          <label
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              fontSize: 12,
              color: 'var(--text-secondary)',
            }}
          >
            <span>Pronomes (opcional)</span>
            <select
              value={
                (PRONOUN_PRESETS as readonly string[]).includes(pronouns)
                  ? pronouns
                  : ''
              }
              onChange={(e) => setPronouns(e.target.value)}
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                background: 'var(--bg-input)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-subtle)',
                fontSize: 13,
              }}
            >
              {PRONOUN_PRESETS.map((p) => (
                <option key={p || 'none'} value={p}>
                  {p || 'Prefiro não informar'}
                </option>
              ))}
            </select>
          </label>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              fontSize: 12,
              color: 'var(--text-secondary)',
            }}
          >
            <span>
              Necessidades de acessibilidade / PCD (opcional e privado — ativa
              recursos automaticamente):
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {ACCESSIBILITY_NEEDS.map((need) => {
                const active = accessibilityNeeds.includes(need);
                return (
                  <button
                    key={need}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setAccessibilityNeeds((prev) =>
                        prev.includes(need)
                          ? prev.filter((n) => n !== need)
                          : [...prev, need],
                      )
                    }
                    style={{
                      padding: '5px 10px',
                      borderRadius: 999,
                      fontSize: 11.5,
                      fontWeight: active ? 600 : 500,
                      border: active
                        ? '1px solid var(--accent)'
                        : '1px solid var(--border-subtle)',
                      background: active
                        ? 'var(--accent)'
                        : 'var(--bg-control)',
                      color: active
                        ? 'var(--on-primary)'
                        : 'var(--text-primary)',
                      cursor: 'pointer',
                    }}
                  >
                    {active ? '✓ ' : ''}
                    {ACCESSIBILITY_NEED_LABELS[need]}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      <label className={styles.checkboxRow}>
        <input
          type="checkbox"
          checked={acceptedTerms}
          onChange={(e) => setAcceptedTerms(e.target.checked)}
          className={styles.checkbox}
          required
        />
        <span className={styles.checkboxText}>
          <strong>Declaro ter 18 anos ou mais</strong>, estou ciente de que o
          Escritório Virtual é de uso profissional para maiores de idade (ECA —
          Lei nº 8.069/1990) e concordo com os Termos de Uso e Política de
          Privacidade (LGPD).
        </span>
      </label>

      <label className={styles.checkboxRow}>
        <input
          type="checkbox"
          checked={emailMarketingOptIn}
          onChange={(e) => setEmailMarketingOptIn(e.target.checked)}
          className={styles.checkbox}
        />
        <span className={styles.checkboxText}>
          Aceito receber novidades, patch notes e atualizações do escritório por
          e-mail (e-mails importantes como códigos de conta sempre são
          enviados).
        </span>
      </label>

      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      {info && !error ? <p className={styles.info}>{info}</p> : null}

      <Button
        type="submit"
        title={busy ? 'Criando…' : 'Criar conta e entrar'}
        variant="gradient"
        disabled={busy}
        fullWidth
      />

      {!googlePrefill ? (
        <SocialAuthButtons
          label="Cadastrar com Google"
          loginHint={email.includes('@') ? email : undefined}
        />
      ) : null}

      <div className={styles.links}>
        <p className={styles.switchText}>
          Já tem uma conta?
          <button type="button" onClick={onBack} className={styles.switchLink}>
            Entrar
          </button>
        </p>
      </div>
    </form>
  );
}
