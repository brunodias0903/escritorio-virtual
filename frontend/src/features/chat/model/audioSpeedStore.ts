import { create } from 'zustand';

export const AUDIO_SPEED_OPTIONS = [1, 1.5, 2] as const;
export type AudioPlaybackSpeed = (typeof AUDIO_SPEED_OPTIONS)[number];

const STORAGE_KEY = 'ev.chat.audioSpeed';

const readSavedSpeed = (): AudioPlaybackSpeed => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === '1.5') return 1.5;
    if (raw === '2') return 2;
  } catch {
    // ignore storage errors
  }
  return 1;
};

type AudioSpeedState = {
  speed: AudioPlaybackSpeed;
  cycleSpeed: () => AudioPlaybackSpeed;
};

/** Velocidade global dos áudios do chat (1x -> 1.5x -> 2x, estilo WhatsApp). */
export const useAudioSpeedStore = create<AudioSpeedState>((set, get) => ({
  speed: readSavedSpeed(),
  cycleSpeed: () => {
    const cur = get().speed;
    const idx = AUDIO_SPEED_OPTIONS.indexOf(cur);
    const next = AUDIO_SPEED_OPTIONS[(idx + 1) % AUDIO_SPEED_OPTIONS.length]!;
    try {
      window.localStorage.setItem(STORAGE_KEY, String(next));
    } catch {
      // ignore storage errors
    }
    set({ speed: next });
    return next;
  },
}));
