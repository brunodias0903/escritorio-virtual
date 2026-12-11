import { create } from 'zustand';

export type FloatingCallReaction = {
  id: string;
  author: string;
  emoji: string;
  /** Posição horizontal relativa (12%..88%) para distribuir as bolhas estilo Google Meet. */
  xPct: number;
  createdAt: number;
};

const MAX_ACTIVE_REACTIONS = 18;
const REACTION_TTL_MS = 3400;

type CallReactionState = {
  items: FloatingCallReaction[];
  push: (input: { id: string; author: string; emoji: string }) => void;
  prune: (nowMs?: number) => void;
  clear: () => void;
};

let seq = 0;

export const useCallReactionStore = create<CallReactionState>((set) => ({
  items: [],
  push: ({ id, author, emoji }) => {
    const now = Date.now();
    const xPct = 14 + ((seq++ * 19 + Math.floor(Math.random() * 14)) % 72);
    set((state) => {
      const alive = state.items.filter(
        (item) => now - item.createdAt < REACTION_TTL_MS && item.id !== id,
      );
      return {
        items: [
          ...alive.slice(-(MAX_ACTIVE_REACTIONS - 1)),
          { id, author, emoji, xPct, createdAt: now },
        ],
      };
    });
    if (typeof globalThis.setTimeout === 'function') {
      globalThis.setTimeout(() => {
        set((state) => ({
          items: state.items.filter((item) => item.id !== id),
        }));
      }, REACTION_TTL_MS);
    }
  },
  prune: (nowMs = Date.now()) =>
    set((state) => ({
      items: state.items.filter(
        (item) => nowMs - item.createdAt < REACTION_TTL_MS,
      ),
    })),
  clear: () => set({ items: [] }),
}));
