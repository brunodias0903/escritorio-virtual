import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  normalizeWaveform,
  pickVoiceMimeType,
  startVoiceRecording,
} from './voiceRecorder';

describe('voiceRecorder', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('normaliza waveform vazio e com amostras', () => {
    expect(normalizeWaveform([], 8)).toEqual([22, 22, 22, 22, 22, 22, 22, 22]);
    const bars = normalizeWaveform([5, 50, 120, 80], 4);
    expect(bars).toEqual([12, 50, 100, 80]);
  });

  it('seleciona MIME preferido (Opus WebM, Ogg, Safari MP4 e fallback)', () => {
    vi.stubGlobal('MediaRecorder', undefined);
    expect(pickVoiceMimeType()).toEqual({
      mimeType: 'audio/webm',
      extension: 'webm',
    });

    vi.stubGlobal('MediaRecorder', {
      isTypeSupported: (t: string) => t === 'audio/mp4',
    });
    expect(pickVoiceMimeType()).toEqual({
      mimeType: 'audio/mp4',
      extension: 'm4a',
    });

    vi.stubGlobal('MediaRecorder', {
      isTypeSupported: (t: string) => t === 'audio/ogg;codecs=opus',
    });
    expect(pickVoiceMimeType()).toEqual({
      mimeType: 'audio/ogg;codecs=opus',
      extension: 'ogg',
    });

    vi.stubGlobal('MediaRecorder', {
      isTypeSupported: (t: string) => t === 'audio/webm;codecs=opus',
    });
    expect(pickVoiceMimeType()).toEqual({
      mimeType: 'audio/webm;codecs=opus',
      extension: 'webm',
    });
  });

  it('rejeita quando navegador não suporta gravação de voz', async () => {
    vi.stubGlobal('MediaRecorder', undefined);
    await expect(startVoiceRecording()).rejects.toThrow('voice_unsupported');
  });

  it('grava áudio Opus, coleta níveis via AnalyserNode, para e cancela', async () => {
    vi.useFakeTimers();
    const stopTrack = vi.fn();
    const fakeStream = {
      getTracks: () => [{ stop: stopTrack }],
    } as unknown as MediaStream;

    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn().mockResolvedValue(fakeStream),
      },
    });

    const closeAudio = vi.fn().mockResolvedValue(undefined);
    class MockAudioContext {
      createMediaStreamSource() {
        return { connect: vi.fn() };
      }
      createAnalyser() {
        return {
          fftSize: 256,
          frequencyBinCount: 8,
          getByteTimeDomainData: (arr: Uint8Array) => {
            arr.fill(180);
          },
        };
      }
      close = closeAudio;
    }
    vi.stubGlobal('AudioContext', MockAudioContext);
    vi.stubGlobal('window', {
      AudioContext: MockAudioContext,
      setInterval: globalThis.setInterval.bind(globalThis),
      clearInterval: globalThis.clearInterval.bind(globalThis),
    });

    class MockMediaRecorder {
      static isTypeSupported = (t: string) => t === 'audio/webm;codecs=opus';
      state: 'inactive' | 'recording' = 'inactive';
      mimeType = 'audio/webm;codecs=opus';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() {
        this.state = 'recording';
      }
      stop() {
        this.ondataavailable?.({
          data: new Blob([new Uint8Array(64)], { type: 'audio/webm' }),
        });
        this.state = 'inactive';
        this.onstop?.();
      }
    }
    vi.stubGlobal('MediaRecorder', MockMediaRecorder);

    const ticks: number[] = [];
    const handle = await startVoiceRecording(({ level }) => ticks.push(level));
    vi.advanceTimersByTime(300);
    expect(ticks.length).toBeGreaterThan(0);

    const recorded = await handle.stop();
    expect(recorded).not.toBeNull();
    expect(recorded?.mimeType).toBe('audio/webm');
    expect(recorded?.extension).toBe('webm');
    expect(recorded?.waveform).toHaveLength(32);
    expect(stopTrack).toHaveBeenCalled();
    expect(closeAudio).toHaveBeenCalled();

    // Segunda chamada de stop quando já inativo retorna null
    expect(await handle.stop()).toBeNull();

    // Cancelar durante gravação retorna null e libera faixa
    const handle2 = await startVoiceRecording();
    handle2.cancel();
    expect(await handle2.stop()).toBeNull();
  });

  it('faz fallback seguro no Safari (audio/mp4, video/mp4 normalizado e AudioContext suspenso)', async () => {
    vi.useFakeTimers();
    const stopTrack = vi.fn();
    const fakeStream = {
      getTracks: () => [{ stop: stopTrack }],
    } as unknown as MediaStream;

    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn().mockResolvedValue(fakeStream),
      },
    });

    const resumeAudio = vi.fn().mockResolvedValue(undefined);
    class SuspendedAudioContext {
      state = 'suspended';
      resume = resumeAudio;
      createMediaStreamSource() {
        return { connect: vi.fn() };
      }
      createAnalyser() {
        return {
          fftSize: 256,
          frequencyBinCount: 4,
          getByteTimeDomainData: (arr: Uint8Array) => arr.fill(140),
        };
      }
      close = vi.fn().mockResolvedValue(undefined);
    }
    vi.stubGlobal('window', {
      AudioContext: SuspendedAudioContext,
      setInterval: globalThis.setInterval.bind(globalThis),
      clearInterval: globalThis.clearInterval.bind(globalThis),
    });

    let startedWithTimeslice: number | undefined = 999;
    class SafariMediaRecorder {
      static isTypeSupported = (t: string) => t === 'audio/mp4';
      state: 'inactive' | 'recording' = 'inactive';
      mimeType = 'video/mp4';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      constructor(_stream: MediaStream, opts?: MediaRecorderOptions) {
        if (opts?.audioBitsPerSecond) {
          throw new Error('NotSupportedError');
        }
      }
      start(timeslice?: number) {
        startedWithTimeslice = timeslice;
        this.state = 'recording';
      }
      stop() {
        this.ondataavailable?.({
          data: new Blob([new Uint8Array(32)], { type: 'video/mp4' }),
        });
        this.state = 'inactive';
        this.onstop?.();
      }
    }
    vi.stubGlobal('MediaRecorder', SafariMediaRecorder);

    const handle = await startVoiceRecording();
    expect(startedWithTimeslice).toBeUndefined();
    expect(resumeAudio).toHaveBeenCalled();

    const note = await handle.stop();
    expect(note).not.toBeNull();
    expect(note?.mimeType).toBe('audio/mp4');
    expect(note?.extension).toBe('m4a');
  });
});
