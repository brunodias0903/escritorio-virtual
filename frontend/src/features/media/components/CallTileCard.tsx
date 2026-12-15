import { useEffect, useRef, type ReactNode } from 'react';

import { toHexColor } from '@/shared/lib/color';
import { Icon, type IconName } from '@/shared/ui/Icon';

import type { CallTile, SignalQuality } from '../model/callTypes';
import styles from './CallTiles.module.css';

const SIGNAL_COLORS: Record<SignalQuality, string> = {
  good: '#31e0c1',
  ok: '#f1c40f',
  poor: '#ff6b81',
  unknown: '#6b72a8',
};

/** Três barrinhas que mostram a qualidade da conexão. */
function SignalBars({ quality }: { quality: SignalQuality }) {
  const lit =
    quality === 'good' ? 3 : quality === 'ok' ? 2 : quality === 'poor' ? 1 : 0;
  return (
    <div className={styles.signal} aria-hidden="true">
      {[6, 10, 14].map((height, index) => (
        <span
          key={height}
          className={styles.signalBar}
          style={{
            height,
            backgroundColor:
              index < lit
                ? SIGNAL_COLORS[quality]
                : 'rgba(148, 163, 184, 0.55)',
          }}
        />
      ))}
    </div>
  );
}

/** Quadro individual de câmera ou compartilhamento de tela em chamada. */
export function Tile({
  tile,
  width,
  height,
  meetStyle = false,
  children,
}: {
  tile: CallTile;
  width: number;
  height: number;
  /** Ajusta a posição da etiqueta do nome ao padrão Google Meet (canto inferior esquerdo). */
  meetStyle?: boolean;
  /** Botões por cima do quadro. */
  children?: ReactNode;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const { track } = tile;

  useEffect(() => {
    const element = video.current;
    if (!element || !track) return;
    track.attach(element);
    return () => {
      track.detach(element);
    };
  }, [track]);

  const initial = tile.label
    .replace(/^Você$/, 'V')
    .charAt(0)
    .toUpperCase();
  const color = toHexColor(tile.color);

  return (
    <div
      className={`${styles.tile} ${meetStyle ? styles.meetTile : ''} ${tile.speaking ? styles.speaking : ''}`}
      style={{ width, height }}
    >
      {track ? (
        <video
          ref={video}
          autoPlay
          playsInline
          muted
          className={styles.video}
          style={{
            objectFit: tile.kind === 'screen' ? 'contain' : 'cover',
            transform:
              tile.self && tile.kind === 'camera' ? 'scaleX(-1)' : undefined,
          }}
        />
      ) : (
        <div className={styles.placeholder}>
          <div className={styles.tint} style={{ backgroundColor: color }} />
          <div className={styles.disc} style={{ backgroundColor: color }}>
            <span className={styles.discText}>{initial}</span>
          </div>
        </div>
      )}

      <div
        className={`${styles.namePill} ${meetStyle ? styles.meetNamePill : ''}`}
      >
        <span className={styles.nameText}>{tile.label}</span>
      </div>

      {tile.self ? (
        <div className={styles.corner}>
          <SignalBars quality={tile.quality} />
        </div>
      ) : !tile.micOn ? (
        <div className={`${styles.corner} ${styles.mutedBadge}`}>
          <Icon name="micOff" size={14} color="#ffd1d8" />
        </div>
      ) : null}
      {children}
    </div>
  );
}

/** Botão flutuante sobre um quadro (ampliar, fixar ou reduzir). */
export function TileButton({
  icon,
  label,
  onClick,
  big = false,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  big?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`${styles.tileButton} ${big ? styles.tileButtonBig : ''}`}
    >
      <Icon name={icon} size={big ? 18 : 16} color="currentColor" />
      {big ? <span className={styles.tileButtonText}>{label}</span> : null}
    </button>
  );
}
