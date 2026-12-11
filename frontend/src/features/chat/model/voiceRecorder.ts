const PREFERRED_AUDIO_MIMES = [
  'audio/webm;codecs=opus',
  'audio/ogg;codecs=opus',
  'audio/mp4',
  'audio/webm',
] as const;

const VOICE_BITRATE_BPS = 36_000; // Opus 36 kbps: voz cristalina (~270 KB/min)
const WAVEFORM_BARS = 32;

export type RecordedVoiceNote = {
  blob: Blob;
  mimeType: string;
  extension: string;
  durationMs: number;
  waveform: number[];
};

export function pickVoiceMimeType(): { mimeType: string; extension: string } {
  if (typeof MediaRecorder !== 'undefined') {
    for (const candidate of PREFERRED_AUDIO_MIMES) {
      if (MediaRecorder.isTypeSupported(candidate)) {
        const clean = candidate.split(';')[0]!;
        const extension =
          clean === 'audio/mp4'
            ? 'm4a'
            : clean === 'audio/ogg'
              ? 'ogg'
              : 'webm';
        return { mimeType: candidate, extension };
      }
    }
  }
  return { mimeType: 'audio/webm', extension: 'webm' };
}

/** Reamostra picos gravados para exatamente `targetBars` barras normalizadas (12..100). */
export function normalizeWaveform(
  samples: readonly number[],
  targetBars = WAVEFORM_BARS,
): number[] {
  if (samples.length === 0) {
    return Array.from({ length: targetBars }, () => 22);
  }
  const out: number[] = [];
  for (let i = 0; i < targetBars; i++) {
    const start = Math.floor((i * samples.length) / targetBars);
    const end = Math.max(
      start + 1,
      Math.floor(((i + 1) * samples.length) / targetBars),
    );
    let peak = 0;
    for (let j = start; j < end && j < samples.length; j++) {
      peak = Math.max(peak, samples[j]!);
    }
    out.push(Math.max(12, Math.min(100, Math.round(peak))));
  }
  return out;
}

export type VoiceRecorderHandle = {
  stop: () => Promise<RecordedVoiceNote | null>;
  cancel: () => void;
};

/**
 * Inicia a gravação de áudio de voz comprimido em Opus (ou AAC/MP4 no Safari),
 * coletando picos em tempo real para animar a barra de onda estilo WhatsApp/Slack.
 */
export async function startVoiceRecording(
  onTick?: (info: { durationMs: number; level: number }) => void,
): Promise<VoiceRecorderHandle> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices?.getUserMedia ||
    typeof MediaRecorder === 'undefined'
  ) {
    throw new Error('voice_unsupported');
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });

  const { mimeType, extension } = pickVoiceMimeType();
  const recorder = new MediaRecorder(stream, {
    ...(MediaRecorder.isTypeSupported(mimeType) ? { mimeType } : {}),
    audioBitsPerSecond: VOICE_BITRATE_BPS,
  });

  const chunks: Blob[] = [];
  const samples: number[] = [];
  const startedAt = Date.now();
  let cancelled = false;

  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  let audioCtx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let freqBuf: Uint8Array<ArrayBuffer> | null = null;
  try {
    const AudioCtx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (AudioCtx) {
      audioCtx = new AudioCtx();
      const source = audioCtx.createMediaStreamSource(stream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      freqBuf = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    }
  } catch {
    // Fallback silencioso se AudioContext falhar
  }

  const timer = window.setInterval(() => {
    let level = 25;
    if (analyser && freqBuf) {
      analyser.getByteTimeDomainData(freqBuf);
      let sumSq = 0;
      for (let i = 0; i < freqBuf.length; i++) {
        const centered = (freqBuf[i]! - 128) / 128;
        sumSq += centered * centered;
      }
      const rms = Math.sqrt(sumSq / freqBuf.length);
      level = Math.max(12, Math.min(100, Math.round(rms * 280)));
    }
    samples.push(level);
    onTick?.({ durationMs: Date.now() - startedAt, level });
  }, 120);

  const cleanup = () => {
    window.clearInterval(timer);
    for (const track of stream.getTracks()) track.stop();
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
      audioCtx = null;
    }
  };

  recorder.start(250);

  return {
    stop: () =>
      new Promise<RecordedVoiceNote | null>((resolve) => {
        if (recorder.state === 'inactive') {
          cleanup();
          resolve(null);
          return;
        }
        recorder.onstop = () => {
          const durationMs = Math.max(500, Date.now() - startedAt);
          cleanup();
          if (cancelled || chunks.length === 0) {
            resolve(null);
            return;
          }
          const cleanMime = (recorder.mimeType || mimeType).split(';')[0]!;
          const blob = new Blob(chunks, { type: cleanMime });
          resolve({
            blob,
            mimeType: cleanMime,
            extension,
            durationMs,
            waveform: normalizeWaveform(samples),
          });
        };
        recorder.stop();
      }),
    cancel: () => {
      cancelled = true;
      if (recorder.state !== 'inactive') {
        recorder.stop();
      } else {
        cleanup();
      }
    },
  };
}
