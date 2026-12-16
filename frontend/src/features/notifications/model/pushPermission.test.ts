import { describe, expect, it, vi } from 'vitest';
import { resolvePushPermission } from './pushPermission';

describe('resolvePushPermission', () => {
  it('pede permissão quando a ativação começa com estado pendente', async () => {
    const requestPermission = vi.fn(async () => 'granted' as const);
    await expect(
      resolvePushPermission('default', requestPermission),
    ).resolves.toBe('granted');
    expect(requestPermission).toHaveBeenCalledOnce();
  });

  it('não repete pedido quando a pessoa já permitiu ou bloqueou', async () => {
    const requestPermission = vi.fn(async () => 'granted' as const);
    await expect(
      resolvePushPermission('granted', requestPermission),
    ).resolves.toBe('granted');
    await expect(
      resolvePushPermission('denied', requestPermission),
    ).resolves.toBe('denied');
    expect(requestPermission).not.toHaveBeenCalled();
  });
});
