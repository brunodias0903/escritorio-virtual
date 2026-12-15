import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCallReactionStore } from './callReactionStore';

describe('useCallReactionStore', () => {
  afterEach(() => {
    useCallReactionStore.getState().clear();
    vi.useRealTimers();
  });

  it('empilha reações flutuantes estilo Google Meet e remove automaticamente após TTL', () => {
    vi.useFakeTimers();
    const store = useCallReactionStore.getState();
    store.push({ id: 'r1', author: 'Ana Silva', emoji: '🎉' });
    expect(useCallReactionStore.getState().items).toHaveLength(1);
    expect(useCallReactionStore.getState().items[0]?.emoji).toBe('🎉');

    // Prune imediato mantém item vivo
    useCallReactionStore.getState().prune(Date.now());
    expect(useCallReactionStore.getState().items).toHaveLength(1);

    // Após TTL, some automaticamente
    vi.advanceTimersByTime(3500);
    expect(useCallReactionStore.getState().items).toHaveLength(0);
  });
});
