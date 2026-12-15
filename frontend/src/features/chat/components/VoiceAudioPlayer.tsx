import { Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { useAudioSpeedStore } from '../model/audioSpeedStore';
import { formatDurationMs } from '../model/mediaCompress';
import styles from './VoiceAudioPlayer.module.css';

type Props = {
  src: string;
  durationMs?: number;
  waveform?: number[];
  label?: string;
};

const FALLBACK_WAVEFORM = [
  24, 42, 66, 52, 78, 38, 90, 62, 48, 72, 84, 44, 58, 94, 68, 50, 36, 76, 88,
  54, 42, 64, 80, 48, 34, 62, 72, 46, 38, 54, 40, 28,
];

/**
 * Player de mensagem de voz estilo WhatsApp/Slack:
 * - Play/Pause instantâneo;
 * - Barra de forma de onda clicável para avançar/voltar (HTTP Range);
 * - Controle de velocidade 1x -> 1.5x -> 2x persistido entre áudios.
 */
export function VoiceAudioPlayer({
  src,
  durationMs,
  waveform,
  label = 'Mensagem de voz',
}: Props) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const speed = useAudioSpeedStore((s) => s.speed);
  const cycleSpeed = useAudioSpeedStore((s) => s.cycleSpeed);

  const [playing, setPlaying] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);
  const [totalSec, setTotalSec] = useState(() =>
    durationMs ? durationMs / 1000 : 0,
  );

  const bars = waveform && waveform.length > 0 ? waveform : FALLBACK_WAVEFORM;

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.playbackRate = speed;
    }
  }, [speed]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
    } else {
      audio.playbackRate = speed;
      void audio.play().catch(() => {
        setPlaying(false);
      });
    }
  };

  const seekToRatio = (ratio: number) => {
    const audio = audioRef.current;
    const dur =
      audio && Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : totalSec;
    if (!audio || dur <= 0) return;
    const clamped = Math.max(0, Math.min(1, ratio));
    audio.currentTime = clamped * dur;
    setCurrentSec(audio.currentTime);
  };

  const progress =
    totalSec > 0 ? Math.max(0, Math.min(1, currentSec / totalSec)) : 0;

  return (
    <div className={styles.player} aria-label={label}>
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setTotalSec(d);
          e.currentTarget.playbackRate = speed;
        }}
        onTimeUpdate={(e) => setCurrentSec(e.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setCurrentSec(0);
        }}
      />

      <button
        type="button"
        className={styles.playBtn}
        onClick={togglePlay}
        aria-label={playing ? 'Pausar áudio' : 'Reproduzir áudio'}
      >
        {playing ? (
          <Pause size={15} fill="currentColor" strokeWidth={1.6} />
        ) : (
          <Play size={15} fill="currentColor" strokeWidth={1.6} />
        )}
      </button>

      <div className={styles.trackCol}>
        <div
          className={styles.waveform}
          role="slider"
          tabIndex={0}
          aria-label="Progresso do áudio"
          aria-valuemin={0}
          aria-valuemax={Math.round(totalSec)}
          aria-valuenow={Math.round(currentSec)}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            if (rect.width > 0) {
              seekToRatio((e.clientX - rect.left) / rect.width);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') seekToRatio(progress + 0.1);
            if (e.key === 'ArrowLeft') seekToRatio(progress - 0.1);
          }}
        >
          {bars.map((amp, idx) => {
            const ratio = (idx + 0.5) / bars.length;
            const active = ratio <= progress;
            return (
              <span
                key={idx}
                className={`${styles.bar} ${active ? styles.barActive : ''}`}
                style={{ height: `${Math.max(16, Math.min(100, amp))}%` }}
              />
            );
          })}
        </div>
        <div className={styles.timeRow}>
          <span>
            {formatDurationMs(
              (playing || currentSec > 0 ? currentSec : totalSec) * 1000,
            )}
          </span>
          {playing && totalSec > 0 ? (
            <span>{formatDurationMs(totalSec * 1000)}</span>
          ) : null}
        </div>
      </div>

      <button
        type="button"
        className={`${styles.speedBtn} ${speed > 1 ? styles.speedBtnBoost : ''}`}
        onClick={() => cycleSpeed()}
        aria-label={`Velocidade do áudio: ${speed}x (clique para alterar)`}
        title="Alterar velocidade (1x / 1.5x / 2x)"
      >
        {speed}x
      </button>
    </div>
  );
}
