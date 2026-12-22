import { describe, expect, it, vi } from 'vitest';
import {
  MemoryEmailCodeRepository,
  MemoryLocalAccountRepository,
  MemoryRateLimiter,
  MemoryRevocations,
} from '../../infra/persistence/memory/index.js';
import {
  parseAccountAccess,
  type Register,
} from '../../shared/domain/index.js';
import type { GoogleCalendarClient } from '../calendar/google-calendar.client.js';
import {
  AuthService,
  SESSION_TTL_SECONDS,
  deriveFullNameFromGoogle,
  deriveNicknameFromEmail,
} from './auth.service.js';
import { CodeService } from './codes.service.js';
import type { Mail } from './mailer.js';

const SECRET = 'segredo-de-teste-com-mais-de-32-caracteres';
const ADMIN = 'bruno.dias@empresa.com';
const PASSWORD = 'senha-segura-123';

/** O último código mandado para o e-mail. */
const codeIn = (mails: Mail[], email: string): string =>
  /(\d{6})/.exec(
    [...mails].reverse().find((m) => m.to === email.toLowerCase())?.text ?? '',
  )?.[1] ?? '000000';

const setup = (allowRegistration = true) => {
  let time = 1_800_000_000_000;
  const mails: Mail[] = [];
  const accounts = new MemoryLocalAccountRepository();
  const service = new AuthService({
    accounts,
    secret: SECRET,
    adminEmails: [ADMIN, 'chefe@parceiro.com'],
    access: parseAccountAccess('empresa.com,parceiro.com:externo', ''),
    loginLimiter: new MemoryRateLimiter(5, 60_000, () => time),
    revocations: new MemoryRevocations(() => time),
    allowRegistration,
    codes: new CodeService({
      codes: new MemoryEmailCodeRepository(),
      mailer: { send: async (mail) => void mails.push(mail) },
      secret: SECRET,
      now: () => time,
    }),
    now: () => time,
  });
  // Nos testes, cadastro sem código pede um e usa o que "chegou" no e-mail.
  const register = service.register.bind(service);
  service.register = async (input: Register, ip: string) => {
    if (input.code) return register(input, ip);
    const sent = await service.requestCode(
      { email: input.email, purpose: 'register' },
      ip,
    );
    if (!sent.ok) return sent;
    return register({ ...input, code: codeIn(mails, input.email) }, ip);
  };
  return {
    accounts,
    service,
    mails,
    codeIn: (email: string) => codeIn(mails, email),
    advance: (ms: number) => (time += ms),
  };
};

const ana = {
  fullName: 'Ana Souza',
  nickname: 'AnaS',
  email: 'Ana.Souza@empresa.com',
  role: 'Desenvolvedora',
  code: '',
  password: PASSWORD,
};

const token = (result: Awaited<ReturnType<AuthService['login']>>) => {
  if (!result.ok) throw new Error(result.error);
  return result.value.token;
};

describe('códigos por e-mail', () => {
  it('cadastro exige o código certo do e-mail', async () => {
    const { service, codeIn } = setup();
    expect(
      await service.register({ ...ana, code: '123456' }, '1.1.1.1'),
    ).toMatchObject({ ok: false, status: 400, error: 'invalid_code' });
    await service.requestCode(
      { email: ana.email, purpose: 'register' },
      '1.1.1.1',
    );
    const code = codeIn(ana.email);
    expect(code).toMatch(/^\d{6}$/);
    expect((await service.register({ ...ana, code }, '1.1.1.1')).ok).toBe(true);
    // O código foi gasto.
    expect(
      await service.register({ ...ana, nickname: 'outra', code }, '1.1.1.1'),
    ).toMatchObject({ error: 'invalid_code' });
  });

  it('não manda código de cadastro para e-mail que já tem conta', async () => {
    const { service } = setup();
    await service.register(ana, '1.1.1.1');
    expect(
      await service.requestCode(
        { email: ana.email, purpose: 'register' },
        '1.1.1.1',
      ),
    ).toMatchObject({ ok: false, status: 409, error: 'email_taken' });
  });

  it('pedir outro código só depois de 1 minuto; o código vence em 10', async () => {
    const { service, advance, codeIn } = setup();
    const ask = () =>
      service.requestCode({ email: ana.email, purpose: 'register' }, '1.1.1.1');
    expect((await ask()).ok).toBe(true);
    expect(await ask()).toMatchObject({ status: 429, error: 'code_wait' });
    advance(61_000);
    expect((await ask()).ok).toBe(true);
    const code = codeIn(ana.email);
    advance(10 * 60_000 + 1);
    expect(await service.register({ ...ana, code }, '1.1.1.1')).toMatchObject({
      error: 'invalid_code',
    });
  });

  it('5 erros matam o código', async () => {
    const { service, codeIn } = setup();
    await service.requestCode(
      { email: ana.email, purpose: 'register' },
      '1.1.1.1',
    );
    const code = codeIn(ana.email);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) {
      await service.register({ ...ana, code: wrong }, `9.9.9.${i}`);
    }
    expect(await service.register({ ...ana, code }, '8.8.8.8')).toMatchObject({
      error: 'invalid_code',
    });
  });

  it('e-mail que falha: avisa e deixa pedir de novo na hora', async () => {
    let time = 0;
    const codes = new CodeService({
      codes: new MemoryEmailCodeRepository(),
      mailer: {
        send: async () => {
          throw new Error('smtp fora');
        },
      },
      secret: SECRET,
      now: () => time,
    });
    expect(await codes.send('a@parceiro.com', 'register')).toBe('mail_failed');
    time += 1000;
    expect(await codes.send('a@parceiro.com', 'register')).toBe('mail_failed');
  });
});

describe('esqueci a senha', () => {
  it('com o código do e-mail, troca a senha e já entra', async () => {
    const { service, codeIn } = setup();
    await service.register(ana, '1.1.1.1');
    expect(
      (
        await service.requestCode(
          { email: ana.email, purpose: 'reset' },
          '1.1.1.1',
        )
      ).ok,
    ).toBe(true);
    const reset = await service.resetPassword(
      { email: ana.email, code: codeIn(ana.email), password: 'nova-senha-123' },
      '1.1.1.1',
    );
    expect(reset).toMatchObject({
      ok: true,
      value: { user: { nickname: 'AnaS' } },
    });
    expect((await service.login('anas', PASSWORD, '1.1.1.1')).ok).toBe(false);
    expect((await service.login('anas', 'nova-senha-123', '1.1.1.1')).ok).toBe(
      true,
    );
  });

  it('e-mail sem conta: responde igual, mas não manda nada', async () => {
    const { service, mails } = setup();
    expect(
      await service.requestCode(
        { email: 'ninguem@parceiro.com', purpose: 'reset' },
        '1.1.1.1',
      ),
    ).toEqual({ ok: true, value: null });
    expect(mails).toHaveLength(0);
    expect(
      await service.resetPassword(
        {
          email: 'ninguem@parceiro.com',
          code: '123456',
          password: 'nova-senha-123',
        },
        '1.1.1.1',
      ),
    ).toMatchObject({ ok: false, status: 400, error: 'invalid_code' });
  });

  it('código de cadastro não serve para trocar a senha', async () => {
    const { service, codeIn } = setup();
    await service.register(ana, '1.1.1.1');
    expect(
      await service.resetPassword(
        {
          email: ana.email,
          code: codeIn(ana.email),
          password: 'nova-senha-123',
        },
        '1.1.1.1',
      ),
    ).toMatchObject({ error: 'invalid_code' });
  });
});

describe('register', () => {
  it('cadastra e já entra, com o nickname como nome', async () => {
    const { service } = setup();
    expect(await service.register(ana, '1.1.1.1')).toMatchObject({
      ok: true,
      value: {
        user: {
          email: 'ana.souza@empresa.com',
          name: 'Ana Souza',
          nickname: 'AnaS',
          role: 'Desenvolvedora',
          admin: false,
          kind: 'company',
        },
      },
    });
  });

  it('a empresa vem do domínio: @parceiro.com é terceiro', async () => {
    const { service } = setup();
    const result = await service.register(
      { ...ana, nickname: 'joao', email: 'joao@parceiro.com' },
      '1.1.1.1',
    );
    expect(result).toMatchObject({
      ok: true,
      value: { user: { kind: 'third_party', admin: false } },
    });
  });

  it('só o time da casa tem administradores', async () => {
    const { service } = setup();
    expect(
      await service.register(
        { ...ana, nickname: 'bruno', email: ADMIN },
        '1.1.1.1',
      ),
    ).toMatchObject({ ok: true, value: { user: { admin: true } } });
    // Mesmo na lista, um e-mail de convidado externo não vira administrador.
    expect(
      await service.register(
        { ...ana, nickname: 'chefe', email: 'chefe@parceiro.com' },
        '1.1.1.1',
      ),
    ).toMatchObject({ ok: true, value: { user: { admin: false } } });
  });

  it('recusa outros domínios, nickname e e-mail repetidos', async () => {
    const { service } = setup();
    expect(
      await service.register({ ...ana, email: 'ana@gmail.com' }, '1.1.1.1'),
    ).toMatchObject({ ok: false, status: 403, error: 'email_not_allowed' });
    expect(
      await service.register(
        { ...ana, email: 'ana@evilempresa.com' },
        '1.1.1.1',
      ),
    ).toMatchObject({ ok: false, status: 403, error: 'email_not_allowed' });

    await service.register(ana, '1.1.1.1');
    expect(
      await service.register({ ...ana, email: 'outra@empresa.com' }, '1.1.1.1'),
    ).toMatchObject({ ok: false, status: 409, error: 'nickname_taken' });
    expect(
      await service.register({ ...ana, nickname: 'outro' }, '1.1.1.1'),
    ).toMatchObject({ ok: false, status: 409, error: 'email_taken' });
  });

  it('limita cadastros por IP', async () => {
    const { service } = setup();
    for (let i = 0; i < 5; i++) {
      await service.register({ ...ana, email: 'x@gmail.com' }, '7.7.7.7');
    }
    expect(await service.register(ana, '7.7.7.7')).toMatchObject({
      ok: false,
      status: 429,
    });
  });
});

describe('account e updateAccount', () => {
  it('mostra e muda nome, nickname e cargo; a sessão nova já traz os novos', async () => {
    const { service } = setup();
    const claims = await service.authenticate(
      token(await service.register(ana, '1.1.1.1')),
    );
    expect(await service.account(claims!)).toEqual({
      ok: true,
      value: {
        fullName: 'Ana Souza',
        nickname: 'AnaS',
        email: 'ana.souza@empresa.com',
        role: 'Desenvolvedora',
        tier: 'member',
        secondaryTiers: [],
        emailVerified: true,
        mfaEnabled: false,
        emailMarketingOptIn: false,
        uiTheme: null,
      },
    });
    expect(
      await service.updateTheme(claims!, {
        presetId: 'games',
        colors: {
          rail: '#0f091d',
          surface: '#17102b',
          accent: '#ff2e93',
          presence: '#00f5d4',
        },
        customized: false,
      }),
    ).toEqual({ ok: true, value: { ok: true } });
    expect((await service.account(claims!)).ok).toBe(true);
    const updated = await service.updateAccount(
      claims!,
      {
        fullName: 'Ana Maria Souza',
        nickname: 'ana.m',
        role: 'Tech Lead',
        currentPassword: '',
        newPassword: '',
      },
      '1.1.1.1',
    );
    expect(updated).toMatchObject({
      ok: true,
      value: {
        user: { name: 'Ana Maria Souza', nickname: 'ana.m', role: 'Tech Lead' },
      },
    });
    expect((await service.login('ana.m', PASSWORD, '1.1.1.1')).ok).toBe(true);
    expect((await service.login('anas', PASSWORD, '1.1.1.1')).ok).toBe(false);
  });

  it('troca a senha só com a atual certa', async () => {
    const { service } = setup();
    const claims = await service.authenticate(
      token(await service.register(ana, '1.1.1.1')),
    );
    const change = (currentPassword: string) =>
      service.updateAccount(
        claims!,
        {
          fullName: 'Ana Souza',
          nickname: 'AnaS',
          role: '',
          currentPassword,
          newPassword: 'nova-senha-123',
        },
        '1.1.1.1',
      );
    expect(await change('errada-errada')).toMatchObject({
      ok: false,
      status: 403,
      error: 'wrong_password',
    });
    expect((await change(PASSWORD)).ok).toBe(true);
    expect((await service.login('anas', 'nova-senha-123', '1.1.1.1')).ok).toBe(
      true,
    );
  });

  it('nickname de outra pessoa: 409; sessão sem conta: 404', async () => {
    const { service } = setup();
    await service.register(
      { ...ana, nickname: 'outra', email: 'outra@parceiro.com' },
      '1.1.1.1',
    );
    const claims = await service.authenticate(
      token(await service.register(ana, '1.1.1.1')),
    );
    expect(
      await service.updateAccount(
        claims!,
        {
          fullName: 'Ana Souza',
          nickname: 'OUTRA',
          role: '',
          currentPassword: '',
          newPassword: '',
        },
        '1.1.1.1',
      ),
    ).toMatchObject({ ok: false, status: 409, error: 'nickname_taken' });
    const ghost = { ...claims!, email: 'ninguem@empresa.com' };
    expect(await service.account(ghost)).toMatchObject({
      ok: false,
      status: 404,
    });
  });
});

describe('login', () => {
  it('entra pelo nickname ou pelo e-mail, sem diferenciar maiúsculas', async () => {
    const { service } = setup();
    await service.register(ana, '1.1.1.1');
    for (const login of ['anas', 'ANAS', ' ana.souza@EMPRESA.com ']) {
      expect(await service.login(login, PASSWORD, '2.2.2.2')).toMatchObject({
        ok: true,
        value: { user: { name: 'Ana Souza', nickname: 'AnaS' } },
      });
    }
  });

  it('senha errada ou conta inexistente: a mesma resposta', async () => {
    const { service } = setup();
    await service.register(ana, '1.1.1.1');
    for (const [login, password] of [
      ['anas', 'senha-errada-123'],
      ['ninguem', PASSWORD],
      ['ninguem@parceiro.com', PASSWORD],
    ] as const) {
      expect(await service.login(login, password, '2.2.2.2')).toEqual({
        ok: false,
        status: 401,
        error: 'invalid_login',
      });
    }
  });

  it('limita tentativas por conta e libera depois de acertar', async () => {
    const { service, advance } = setup();
    await service.register(ana, '1.1.1.1');
    for (let i = 0; i < 5; i++) {
      await service.login('anas', 'senha-errada-123', `9.9.9.${i}`);
    }
    expect(await service.login('anas', PASSWORD, '8.8.8.8')).toMatchObject({
      ok: false,
      status: 429,
    });
    advance(60_001);
    expect((await service.login('anas', PASSWORD, '8.8.8.8')).ok).toBe(true);
  });
});

describe('sessão', () => {
  it('autentica o token e encerra no logout', async () => {
    const { service } = setup();
    await service.register(ana, '1.1.1.1');
    const session = token(await service.login('anas', PASSWORD, '1.1.1.1'));
    const claims = await service.authenticate(session);
    expect(claims).toMatchObject({ email: 'ana.souza@empresa.com' });

    await service.logout(claims!);
    expect(await service.authenticate(session)).toBeNull();
  });

  it('o token vence e não aceita segredo diferente', async () => {
    const { service, advance } = setup();
    await service.register(ana, '1.1.1.1');
    const session = token(await service.login('anas', PASSWORD, '1.1.1.1'));
    expect(await service.authenticate(`${session}x`)).toBeNull();
    advance(SESSION_TTL_SECONDS * 1000 + 1);
    expect(await service.authenticate(session)).toBeNull();
  });

  it('logout de sessão já vencida não quebra', async () => {
    const { service } = setup();
    await service.logout({
      email: 'a@empresa.com',
      name: 'a',
      admin: false,
      kind: 'company',
      nickname: 'a',
      role: '',
      jti: 'x',
      exp: 1,
    });
  });

  it('bloqueia login e sessão ativa de conta banida ou restringida', async () => {
    const { accounts, service, advance } = setup();
    await service.register(ana, '1.1.1.1');
    const session = token(await service.login('anas', PASSWORD, '1.1.1.1'));
    expect(await service.authenticate(session)).not.toBeNull();

    // Restrição temporária (30 min)
    await accounts.setModeration('ana.souza@empresa.com', {
      restrictedUntil: 1_800_000_000_000 + 30 * 60_000,
      restrictionReason: 'Pausa',
    });
    expect(await service.authenticate(session)).toBeNull();
    expect(await service.login('anas', PASSWORD, '1.1.1.1')).toMatchObject({
      ok: false,
      status: 403,
      error: 'account_restricted',
    });

    // Após expirar, volta a funcionar
    advance(31 * 60_000);
    expect(await service.authenticate(session)).not.toBeNull();

    // Banimento permanente
    await accounts.setModeration('ana.souza@empresa.com', {
      bannedAt: 1_800_000_000_000 + 31 * 60_000,
      banReason: 'Banido',
    });
    expect(await service.authenticate(session)).toBeNull();
    expect(await service.login('anas', PASSWORD, '1.1.1.1')).toMatchObject({
      ok: false,
      status: 403,
      error: 'account_banned',
    });

    // Desbane, adiciona cargo secundário 'admin' e confirma sessão com admin=true + secondaryTiers
    await accounts.setModeration('ana.souza@empresa.com', {
      bannedAt: null,
      banReason: '',
    });
    await accounts.setRoles('ana.souza@empresa.com', {
      tier: 'developer',
      secondaryTiers: ['admin', 'designer'],
    });
    const promotedLogin = await service.login('anas', PASSWORD, '1.1.1.1');
    expect(promotedLogin).toMatchObject({
      ok: true,
      value: {
        user: {
          tier: 'developer',
          secondaryTiers: ['admin', 'designer'],
          admin: true,
        },
      },
    });
  });

  it('bloqueia cadastro e sinaliza options quando allowRegistration=false', async () => {
    const { service: previewAuth } = setup(false);

    expect(previewAuth.options()).toMatchObject({
      emailCodes: true,
      allowRegistration: false,
    });
    expect(
      await previewAuth.requestCode(
        { email: 'ana@empresa.com', purpose: 'register' },
        '1.1.1.1',
      ),
    ).toEqual({ ok: false, status: 403, error: 'registration_disabled' });
    expect(await previewAuth.register(ana, '1.1.1.1')).toEqual({
      ok: false,
      status: 403,
      error: 'registration_disabled',
    });
  });

  it('verifica disponibilidade de username, elegibilidade de cadastro e troca segura de e-mail', async () => {
    const { service, codeIn } = setup();
    await service.requestCode(
      { email: ana.email, purpose: 'register' },
      '1.1.1.1',
    );
    const regCode = codeIn(ana.email);
    const reg = await service.register({ ...ana, code: regCode }, '1.1.1.1');
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;

    const claims = await service.authenticate(reg.value.token);
    expect(claims).not.toBeNull();
    if (!claims) return;

    expect(
      await service.checkUsernameAvailable('ab', undefined, '1.1.1.1'),
    ).toMatchObject({ ok: false, status: 400, error: 'invalid_request' });
    for (let i = 0; i < 5; i += 1) {
      await service.checkUsernameAvailable('livre', undefined, '5.5.5.5');
    }
    expect(
      await service.checkUsernameAvailable('livre', undefined, '5.5.5.5'),
    ).toMatchObject({ ok: false, status: 429, error: 'too_many_attempts' });
    expect(
      await service.checkUsernameAvailable('anas', undefined, '1.1.1.1'),
    ).toMatchObject({ ok: true, value: { available: false } });
    expect(
      await service.checkUsernameAvailable('anas', ana.email, '1.1.1.1'),
    ).toMatchObject({ ok: true, value: { available: true } });
    expect(
      await service.checkUsernameAvailable('novo.user', ana.email, '1.1.1.1'),
    ).toMatchObject({ ok: true, value: { available: true } });

    expect(
      await service.checkRegisterEmail('alguem@empresa.com', '1.1.1.1'),
    ).toMatchObject({ ok: true, value: { eligible: true } });
    expect(
      await service.checkRegisterEmail('estranho@externo.com', '1.1.1.1'),
    ).toMatchObject({ ok: false, status: 403, error: 'invite_required' });

    // Erros de início de troca de e-mail
    expect(
      await service.startEmailChange(
        claims,
        'ana.novo@empresa.com',
        'errada',
        '1.1.1.1',
      ),
    ).toMatchObject({ ok: false, status: 401, error: 'wrong_password' });
    expect(
      await service.startEmailChange(claims, ana.email, PASSWORD, '1.1.1.1'),
    ).toMatchObject({ ok: false, status: 400, error: 'same_email' });
    expect(
      await service.checkRegisterEmail('alguem@empresa.com', '3.3.3.3'),
    ).toMatchObject({ ok: true, value: { eligible: true } });
    const { service: closedService } = setup(false);
    expect(
      await closedService.checkRegisterEmail('alguem@empresa.com', '3.3.3.3'),
    ).toMatchObject({
      ok: false,
      status: 403,
      error: 'registration_disabled',
    });
    // E-mail já em uso na troca de e-mail -> 409 email_taken
    await service.register(
      {
        ...ana,
        nickname: 'outra',
        email: 'outra@empresa.com',
        code:
          (await service.requestCode(
            { email: 'outra@empresa.com', purpose: 'register' },
            '4.4.4.4',
          ),
          codeIn('outra@empresa.com')),
      },
      '4.4.4.4',
    );
    expect(
      await service.startEmailChange(
        claims,
        'outra@empresa.com',
        PASSWORD,
        '4.4.4.4',
      ),
    ).toMatchObject({ ok: false, status: 409, error: 'email_taken' });

    // Ativa MFA por e-mail e inicia troca para novo e-mail
    await service.setEmailMfa(claims, true);
    const started = await service.startEmailChange(
      claims,
      'ana.novo@empresa.com',
      PASSWORD,
      '1.1.1.1',
    );
    expect(started).toMatchObject({
      ok: true,
      value: { ok: true, codesRequired: true, mfaRequired: false },
    });

    const oldCode = codeIn(ana.email);
    const newCode = codeIn('ana.novo@empresa.com');

    expect(
      await service.confirmEmailChange(
        claims,
        {
          newEmail: 'ana.novo@empresa.com',
          password: ['err', 'ada'].join(''),
          oldCode,
          newCode,
          mfaCode: '',
        },
        '1.1.1.1',
      ),
    ).toMatchObject({ ok: false, status: 401, error: 'wrong_password' });
    expect(
      await service.confirmEmailChange(
        claims,
        {
          newEmail: 'ana.novo@empresa.com',
          password: PASSWORD,
          oldCode: '000000',
          newCode,
          mfaCode: '',
        },
        '1.1.1.1',
      ),
    ).toMatchObject({ ok: false, status: 400, error: 'invalid_code' });
    expect(
      await service.confirmEmailChange(
        claims,
        {
          newEmail: 'ana.novo@empresa.com',
          password: PASSWORD,
          oldCode,
          newCode: '000000',
          mfaCode: '',
        },
        '1.1.1.1',
      ),
    ).toMatchObject({ ok: false, status: 400, error: 'invalid_code' });

    const confirmed = await service.confirmEmailChange(
      claims,
      {
        newEmail: 'ana.novo@empresa.com',
        password: PASSWORD,
        oldCode,
        newCode,
        mfaCode: '',
      },
      '1.1.1.1',
    );
    expect(confirmed.ok).toBe(true);
    if (confirmed.ok) {
      expect(confirmed.value.user.email).toBe('ana.novo@empresa.com');
      const nextClaims = (await service.authenticate(confirmed.value.token))!;
      const acc = await service.account(nextClaims);
      if (acc.ok) {
        expect(acc.value.mfaEnabled).toBe(false);
      }

      // Ativa TOTP e testa troca de e-mail exigindo código TOTP/recuperação
      const totpSetup = await service.startMfaSetup(nextClaims);
      expect(totpSetup.ok).toBe(true);
      if (totpSetup.ok) {
        const { generateTotpCode } = await import('./totp.js');
        const enabled = await service.enableMfa(
          nextClaims,
          generateTotpCode(totpSetup.value.secret, 1_800_000_000_000),
        );
        expect(enabled.ok).toBe(true);
        if (enabled.ok) {
          await service.startEmailChange(
            nextClaims,
            'ana.totp@empresa.com',
            PASSWORD,
            '2.2.2.2',
          );
          const oc = codeIn('ana.novo@empresa.com');
          const nc = codeIn('ana.totp@empresa.com');
          expect(
            await service.confirmEmailChange(
              nextClaims,
              {
                newEmail: 'ana.totp@empresa.com',
                password: PASSWORD,
                oldCode: oc,
                newCode: nc,
                mfaCode: '',
              },
              '2.2.2.2',
            ),
          ).toMatchObject({ ok: false, status: 400, error: 'mfa_required' });
          expect(
            await service.confirmEmailChange(
              nextClaims,
              {
                newEmail: 'ana.totp@empresa.com',
                password: PASSWORD,
                oldCode: oc,
                newCode: nc,
                mfaCode: '000000',
              },
              '2.2.2.2',
            ),
          ).toMatchObject({
            ok: false,
            status: 401,
            error: 'invalid_mfa_code',
          });
          const okTotp = await service.confirmEmailChange(
            nextClaims,
            {
              newEmail: 'ana.totp@empresa.com',
              password: PASSWORD,
              oldCode: oc,
              newCode: nc,
              mfaCode: enabled.value.recoveryCodes[0]!,
            },
            '2.2.2.2',
          );
          expect(okTotp.ok).toBe(true);
        }
      }
    }
  });

  it('bloqueia e-mail não convidado (ex.: vmns50@gmail.com) quando lista de convites está ativa e provisiona assinantes direto', async () => {
    const accounts = new MemoryLocalAccountRepository();
    const invited = new Set<string>();
    const gated = new AuthService({
      accounts,
      secret: SECRET,
      adminEmails: ['admin@gmail.com'],
      access: parseAccountAccess('gmail.com', ''),
      loginLimiter: new MemoryRateLimiter(20, 60_000),
      revocations: new MemoryRevocations(),
      codes: null,
      isEmailInvited: async (email) => invited.has(email),
    });

    expect(
      await gated.checkRegisterEmail('vmns50@gmail.com', '1.1.1.1'),
    ).toMatchObject({ ok: false, status: 403, error: 'invite_required' });
    expect(
      await gated.register(
        { ...ana, nickname: 'vmns50', email: 'vmns50@gmail.com' },
        '1.1.1.1',
      ),
    ).toMatchObject({ ok: false, status: 403, error: 'invite_required' });

    invited.add('vmns50@gmail.com');
    expect(
      await gated.checkRegisterEmail('vmns50@gmail.com', '1.1.1.1'),
    ).toMatchObject({ ok: true, value: { eligible: true } });
    expect(
      (
        await gated.register(
          { ...ana, nickname: 'vmns50', email: 'vmns50@gmail.com' },
          '1.1.1.1',
        )
      ).ok,
    ).toBe(true);

    const sub = await gated.provisionSubscriberAccount({
      email: 'assinante@gmail.com',
      fullName: 'Assinante Teste',
      nickname: 'assinante1',
      password: PASSWORD,
    });
    expect(sub.ok).toBe(true);
    expect(
      (await gated.login('assinante@gmail.com', PASSWORD, '1.1.1.1')).ok,
    ).toBe(true);

    // Sem restrição de domínio (ACCOUNT_DOMAINS vazio), qualquer domínio convidado é aceito
    const openMails: Mail[] = [];
    const openDomains = new AuthService({
      accounts: new MemoryLocalAccountRepository(),
      secret: SECRET,
      adminEmails: ['admin@empresa.com'],
      access: parseAccountAccess('', ''),
      loginLimiter: new MemoryRateLimiter(20, 60_000),
      revocations: new MemoryRevocations(),
      codes: new CodeService({
        codes: new MemoryEmailCodeRepository(),
        mailer: { send: async (mail) => void openMails.push(mail) },
        secret: SECRET,
      }),
      isEmailInvited: async (email) => email === 'pessoa@qualquerdominio.io',
    });
    expect(
      await openDomains.requestCode(
        { email: 'ninguem@qualquerdominio.io', purpose: 'register' },
        '1.1.1.1',
      ),
    ).toMatchObject({ ok: false, status: 403, error: 'invite_required' });
    expect(
      await openDomains.requestCode(
        { email: 'pessoa@qualquerdominio.io', purpose: 'register' },
        '1.1.1.1',
      ),
    ).toMatchObject({ ok: true });
    expect(
      await openDomains.checkRegisterEmail(
        'ninguem@qualquerdominio.io',
        '1.1.1.1',
      ),
    ).toMatchObject({ ok: false, status: 403, error: 'invite_required' });
    expect(
      await openDomains.checkRegisterEmail(
        'pessoa@qualquerdominio.io',
        '1.1.1.1',
      ),
    ).toMatchObject({ ok: true, value: { eligible: true } });
    expect(
      (
        await openDomains.register(
          {
            ...ana,
            nickname: 'pessoa1',
            email: 'pessoa@qualquerdominio.io',
            code: codeIn(openMails, 'pessoa@qualquerdominio.io'),
          },
          '1.1.1.1',
        )
      ).ok,
    ).toBe(true);
  });

  it('deriva nickname e nome completo corretamente a partir de e-mails Google Workspace', () => {
    expect(deriveNicknameFromEmail('bruno.dias@executive.com.br')).toBe(
      'bruno.dias',
    );
    expect(deriveNicknameFromEmail('João.Silva+work@indt.org.br')).toBe(
      'joao.silva.work',
    );
    expect(deriveNicknameFromEmail('ab@executive.com.br')).toBe('ab_01');
    expect(
      deriveNicknameFromEmail('nome.muito.comprido.demais@executive.com.br')
        .length,
    ).toBeLessThanOrEqual(20);

    expect(
      deriveFullNameFromGoogle({
        email: 'bruno.dias@executive.com.br',
        name: 'Bruno Dias',
        givenName: 'Bruno',
        familyName: 'Dias',
      }),
    ).toBe('Bruno Dias');
    expect(
      deriveFullNameFromGoogle({
        email: 'bruno.dias@executive.com.br',
        name: 'Bruno',
        givenName: '',
        familyName: '',
      }),
    ).toBe('Bruno Dias');
  });

  it('permite pré-cadastro automático Google Workspace com vínculo imediato do Google Agenda e login rápido para contas existentes', async () => {
    const accounts = new MemoryLocalAccountRepository();
    const invited = new Set<string>(['bruno.dias@executive.com.br']);
    const mails: Mail[] = [];
    const onGoogleCalendarConnect = vi.fn().mockResolvedValue(true);
    let now = 1_800_000_000_000;

    const googleClient: GoogleCalendarClient = {
      buildAuthUrl: vi.fn(
        (state, opts) =>
          `https://accounts.google.com/o/oauth2/v2/auth?state=${encodeURIComponent(state)}${opts?.loginHint ? `&login_hint=${encodeURIComponent(opts.loginHint)}` : ''}`,
      ),
      exchangeCode: vi.fn().mockResolvedValue({
        accessToken: 'ya29.ws-access',
        refreshToken: '1//ws-refresh',
        expiresInSec: 3600,
        scope: 'calendar.events userinfo.email userinfo.profile',
      }),
      refreshAccessToken: vi.fn(),
      fetchUserEmail: vi.fn().mockResolvedValue('bruno.dias@executive.com.br'),
      fetchUserProfile: vi.fn().mockResolvedValue({
        email: 'bruno.dias@executive.com.br',
        name: 'Bruno Dias',
        givenName: 'Bruno',
        familyName: 'Dias',
        hd: 'executive.com.br',
      }),
      listEvents: vi.fn(),
      createEvent: vi.fn(),
      updateEvent: vi.fn(),
      deleteEvent: vi.fn(),
      revokeToken: vi.fn(),
    };

    const service = new AuthService({
      accounts,
      secret: SECRET,
      adminEmails: ['admin@executive.com.br'],
      access: parseAccountAccess('executive.com.br,indt.org.br', ''),
      loginLimiter: new MemoryRateLimiter(50, 60_000, () => now),
      revocations: new MemoryRevocations(() => now),
      codes: new CodeService({
        codes: new MemoryEmailCodeRepository(),
        mailer: { send: async (mail) => void mails.push(mail) },
        secret: SECRET,
        now: () => now,
      }),
      isEmailInvited: async (email) => invited.has(email),
      googleClient,
      appUrl: 'https://escritorio-virtual.dev.br',
      onGoogleCalendarConnect,
      now: () => now,
    });

    expect(service.options().googleAuth).toBe(true);
    const urlRes = service.getGoogleAuthUrl('bruno.dias@executive.com.br');
    expect(urlRes.ok).toBe(true);
    if (urlRes.ok) {
      expect(urlRes.value.url).toContain(
        'login_hint=bruno.dias%40executive.com.br',
      );
    }

    // 1) Conta não convidada é barrada no callback com invite_required
    vi.mocked(googleClient.fetchUserProfile!).mockResolvedValueOnce({
      email: 'intruso@executive.com.br',
      name: 'Intruso Teste',
      givenName: 'Intruso',
      familyName: 'Teste',
      hd: 'executive.com.br',
    });
    const deniedCb = await service.handleGoogleAuthCallback('code-denied');
    expect(deniedCb.redirectTo).toBe(
      'https://escritorio-virtual.dev.br/#googleAuthError=invite_required',
    );

    // 2) Conta convidada Google Workspace gera handoff de pré-cadastro com nome, bruno.dias e Google Agenda autorizado
    const regCb = await service.handleGoogleAuthCallback('code-bruno');
    expect(regCb.redirectTo).toContain(
      'https://escritorio-virtual.dev.br/#googleRegister=',
    );
    const registerToken = decodeURIComponent(
      regCb.redirectTo.split('#googleRegister=')[1]!,
    );

    const prefill = await service.getGoogleRegisterPrefill(registerToken);
    expect(prefill).toEqual({
      ok: true,
      value: {
        email: 'bruno.dias@executive.com.br',
        fullName: 'Bruno Dias',
        suggestedNickname: 'bruno.dias',
        googleWorkspaceDomain: 'executive.com.br',
        calendarAuthorized: true,
        codeSent: true,
      },
    });
    // O código já foi disparado automaticamente no prefill (sem precisar clicar em "Enviar código")
    expect(
      mails.filter((m) => m.to === 'bruno.dias@executive.com.br'),
    ).toHaveLength(1);
    // Chamada repetida dentro do cooldown (ex.: reload ou StrictMode) não reenvia duplicado e mantém codeSent=true
    const prefillRetry = await service.getGoogleRegisterPrefill(registerToken);
    expect(prefillRetry).toMatchObject({
      ok: true,
      value: { codeSent: true },
    });
    expect(
      mails.filter((m) => m.to === 'bruno.dias@executive.com.br'),
    ).toHaveLength(1);

    // E-mail diferente do token Google falha com google_auth_email_mismatch
    invited.add('outro@executive.com.br');
    await service.requestCode(
      { email: 'outro@executive.com.br', purpose: 'register' },
      '1.1.1.1',
    );
    const mismatch = await service.register(
      {
        fullName: 'Outro Usuario',
        nickname: 'outro.user',
        email: 'outro@executive.com.br',
        code: codeIn(mails, 'outro@executive.com.br'),
        role: '',
        password: PASSWORD,
        googleAuthToken: registerToken,
      },
      '1.1.1.1',
    );
    expect(mismatch).toEqual({
      ok: false,
      status: 400,
      error: 'google_auth_email_mismatch',
    });

    // Conclui cadastro direto com o código que já foi enviado no prefill + senha e vincula Google Agenda
    const registered = await service.register(
      {
        fullName: 'Bruno Dias',
        nickname: 'bruno.dias',
        email: 'bruno.dias@executive.com.br',
        code: codeIn(mails, 'bruno.dias@executive.com.br'),
        role: 'Tech Lead',
        password: PASSWORD,
        acceptedTerms: true,
        googleAuthToken: registerToken,
      },
      '1.1.1.1',
    );
    expect(registered.ok).toBe(true);
    if (registered.ok) {
      expect(registered.value.user.nickname).toBe('bruno.dias');
      expect(registered.value.user.email).toBe('bruno.dias@executive.com.br');
    }
    expect(onGoogleCalendarConnect).toHaveBeenCalledWith(
      'bruno.dias@executive.com.br',
      expect.objectContaining({
        googleEmail: 'bruno.dias@executive.com.br',
        accessToken: 'ya29.ws-access',
        refreshToken: '1//ws-refresh',
      }),
    );

    // 3) Quando a conta já existe, callback redireciona para login rápido e atualiza conexão Google
    onGoogleCalendarConnect.mockClear();
    const loginCb = await service.handleGoogleAuthCallback('code-login');
    expect(loginCb.redirectTo).toContain(
      'https://escritorio-virtual.dev.br/#googleLogin=',
    );
    const loginToken = decodeURIComponent(
      loginCb.redirectTo.split('#googleLogin=')[1]!,
    );
    expect(onGoogleCalendarConnect).toHaveBeenCalledTimes(1);

    const loggedIn = await service.loginWithGoogle(loginToken, '1.1.1.1');
    expect(loggedIn.ok).toBe(true);
    if (loggedIn.ok) {
      expect(loggedIn.value.user.email).toBe('bruno.dias@executive.com.br');
    }

    // Token expirado retorna google_auth_expired
    now += 20 * 60 * 1000;
    expect(await service.loginWithGoogle(loginToken, '1.1.1.1')).toEqual({
      ok: false,
      status: 400,
      error: 'google_auth_expired',
    });
  });
});
