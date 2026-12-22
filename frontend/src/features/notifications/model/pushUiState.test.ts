import { describe, expect, it } from 'vitest';

import {
  canEnablePush,
  describePushAccountStatus,
  resolvePushFloatingMode,
} from './pushUiState';

describe('resolvePushFloatingMode', () => {
  it('oculta totalmente o controle flutuante quando já inscrito (sem ícone de done)', () => {
    expect(
      resolvePushFloatingMode({ subscribed: true, dismissed: false }),
    ).toBe('hidden');
    expect(resolvePushFloatingMode({ subscribed: true, dismissed: true })).toBe(
      'hidden',
    );
  });

  it('oculta o controle flutuante durante o modo chamada expandido', () => {
    expect(
      resolvePushFloatingMode({
        hidden: true,
        subscribed: false,
        dismissed: false,
      }),
    ).toBe('hidden');
    expect(
      resolvePushFloatingMode({
        hidden: true,
        subscribed: false,
        dismissed: true,
      }),
    ).toBe('hidden');
  });

  it('exibe o cartão quando não inscrito e não dispensado', () => {
    expect(
      resolvePushFloatingMode({ subscribed: false, dismissed: false }),
    ).toBe('prompt');
  });

  it('exibe apenas o botão compacto quando dispensado e não inscrito', () => {
    expect(
      resolvePushFloatingMode({ subscribed: false, dismissed: true }),
    ).toBe('reopen');
  });
});

describe('canEnablePush', () => {
  it('permite ativar quando não inscrito, suportado e sem bloqueio', () => {
    expect(
      canEnablePush({
        subscribed: false,
        permission: 'default',
        configEnabled: true,
      }),
    ).toBe(true);
    expect(
      canEnablePush({
        subscribed: false,
        permission: 'granted',
        configEnabled: null,
      }),
    ).toBe(true);
  });

  it('bloqueia ativação quando já inscrito, negado, não suportado ou servidor sem Push', () => {
    expect(
      canEnablePush({
        subscribed: true,
        permission: 'granted',
        configEnabled: true,
      }),
    ).toBe(false);
    expect(
      canEnablePush({
        subscribed: false,
        permission: 'denied',
        configEnabled: true,
      }),
    ).toBe(false);
    expect(
      canEnablePush({
        subscribed: false,
        permission: 'unsupported',
        configEnabled: true,
      }),
    ).toBe(false);
    expect(
      canEnablePush({
        subscribed: false,
        permission: 'default',
        configEnabled: false,
      }),
    ).toBe(false);
  });
});

describe('describePushAccountStatus', () => {
  it('descreve dispositivo inscrito com opção de desativar', () => {
    const status = describePushAccountStatus({
      subscribed: true,
      permission: 'granted',
      configEnabled: true,
    });
    expect(status.badgeLabel).toBe('Ativadas');
    expect(status.badgeTone).toBe('success');
    expect(status.canEnable).toBe(false);
    expect(status.canDisable).toBe(true);
  });

  it('descreve permissão bloqueada no navegador', () => {
    const status = describePushAccountStatus({
      subscribed: false,
      permission: 'denied',
      configEnabled: true,
    });
    expect(status.badgeLabel).toBe('Bloqueadas');
    expect(status.badgeTone).toBe('danger');
    expect(status.canEnable).toBe(false);
    expect(status.canDisable).toBe(false);
  });

  it('descreve navegador ou contexto não suportado', () => {
    const status = describePushAccountStatus({
      subscribed: false,
      permission: 'unsupported',
      configEnabled: true,
    });
    expect(status.badgeLabel).toBe('Indisponível');
    expect(status.badgeTone).toBe('neutral');
    expect(status.canEnable).toBe(false);
  });

  it('descreve servidor sem Push configurado', () => {
    const status = describePushAccountStatus({
      subscribed: false,
      permission: 'default',
      configEnabled: false,
    });
    expect(status.badgeLabel).toBe('Indisponível');
    expect(status.badgeTone).toBe('neutral');
    expect(status.canEnable).toBe(false);
  });

  it('descreve estado pronto para ativação', () => {
    const status = describePushAccountStatus({
      subscribed: false,
      permission: 'default',
      configEnabled: true,
    });
    expect(status.badgeLabel).toBe('Desativadas');
    expect(status.badgeTone).toBe('neutral');
    expect(status.canEnable).toBe(true);
    expect(status.canDisable).toBe(false);
  });
});
