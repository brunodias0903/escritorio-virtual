import { memo, useId } from 'react';

import { MapLayer } from '@/features/office/components/MapLayer';
import { resolveMap, type DeskInfo, type MapId } from '@/shared/domain';

type Props = {
  map: MapId;
  areaId: string;
  desks?: Record<string, DeskInfo>;
  height?: number;
  className?: string;
};

/**
 * Miniatura vetorial fiel da sala ou mesa real do escritório, recortada ao redor
 * das coordenadas da área no mapa para facilitar a escolha do espaço no calendário.
 */
export const SpacePreviewThumb = memo(function SpacePreviewThumb({
  map,
  areaId,
  desks = {},
  height = 88,
  className,
}: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const resolved = resolveMap(map, Object.values(desks));
  const area = resolved.areas.find((a) => a.id === areaId);

  if (!area) return null;

  const padX = Math.max(36, Math.round(area.w * 0.24));
  const padY = Math.max(32, Math.round(area.h * 0.26));
  const rawW = Math.min(resolved.width, area.w + padX * 2);
  const rawH = Math.min(resolved.height, area.h + padY * 2);
  // Mantém proporção panorâmica agradável (~2.2:1) sem cortar a sala
  const targetRatio = 2.2;
  let vw = rawW;
  let vh = rawH;
  if (vw / vh < targetRatio) {
    vw = Math.min(resolved.width, Math.round(vh * targetRatio));
  } else {
    vh = Math.min(resolved.height, Math.round(vw / targetRatio));
  }
  const cx = area.x + area.w / 2;
  const cy = area.y + area.h / 2;
  const vx = Math.max(
    0,
    Math.min(resolved.width - vw, Math.round(cx - vw / 2)),
  );
  const vy = Math.max(
    0,
    Math.min(resolved.height - vh, Math.round(cy - vh / 2)),
  );

  return (
    <div
      className={className}
      style={{
        width: '100%',
        height,
        borderRadius: 10,
        overflow: 'hidden',
        position: 'relative',
        backgroundColor: '#2b3240',
        border: '1px solid var(--border-subtle)',
        flexShrink: 0,
      }}
      aria-hidden="true"
    >
      <svg
        viewBox={`${vx} ${vy} ${vw} ${vh}`}
        width="100%"
        height="100%"
        preserveAspectRatio="xMidYMid slice"
        style={{ display: 'block', pointerEvents: 'none' }}
      >
        <MapLayer mapId={map} desks={desks} idPrefix={`thumb_${uid}_`} />
        <rect
          x={area.x + 1}
          y={area.y + 1}
          width={Math.max(0, area.w - 2)}
          height={Math.max(0, area.h - 2)}
          rx={6}
          fill="rgba(52, 211, 153, 0.12)"
          stroke="#34d399"
          strokeWidth={2.5}
          strokeDasharray="6 4"
        />
      </svg>
    </div>
  );
});
