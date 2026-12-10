export const TILE_GAP = 12;
export const TILE_MIN_WIDTH = 150;
export const TILE_MAX_WIDTH = 200;
/** Largura padrão dos quadros compactos no mapa (igual ao quadro próprio à direita). */
export const COMPACT_CALL_TILE_WIDTH = TILE_MAX_WIDTH;
/** Dimensões uniformes dos quadros compactos na tira mobile. */
export const MOBILE_CHIP_WIDTH = 78;
export const MOBILE_CHIP_HEIGHT = 56;
/** Altura dividida pela largura de um quadro de câmera. */
export const TILE_RATIO = 0.68;

/**
 * Largura de cada quadro de câmera na fileira de cima: divide o espaço entre
 * todos, sem passar do máximo nem ficar menor que o mínimo (aí quebra linha).
 */
export const tileWidth = (areaWidth: number, count: number): number => {
  if (count <= 0) return TILE_MAX_WIDTH;
  const room = areaWidth - TILE_GAP * 2 - TILE_GAP * (count - 1);
  return Math.floor(
    Math.min(TILE_MAX_WIDTH, Math.max(TILE_MIN_WIDTH, room / count)),
  );
};

/**
 * Largura compartilhada entre o quadro próprio (à direita) e os quadros dos
 * demais participantes na fileira do mapa para manter todos do mesmo tamanho.
 */
export const mapBarTileWidth = (areaWidth: number): number => {
  if (areaWidth < 520) {
    return Math.max(
      120,
      Math.min(COMPACT_CALL_TILE_WIDTH, Math.floor((areaWidth - 56) / 2)),
    );
  }
  return COMPACT_CALL_TILE_WIDTH;
};

/** Altura dividida pela largura de uma tela compartilhada (16:9). */
export const SCREEN_RATIO = 9 / 16;
/** Largura da coluna de pessoas quando uma tela está ampliada. */
export const FOCUS_SIDEBAR_WIDTH = 220;

/**
 * Fileira de cima: câmeras e telas dos outros com a mesma altura. Uma tela
 * ocupa a largura de quase duas câmeras (é 16:9).
 */
export const rowLayout = (
  areaWidth: number,
  cameras: number,
  screens: number,
): { cameraWidth: number; height: number; screenWidth: number } => {
  const slots = cameras + screens * (TILE_RATIO / SCREEN_RATIO);
  const cameraWidth = tileWidth(areaWidth, Math.ceil(slots));
  const height = Math.round(cameraWidth * TILE_RATIO);
  return {
    cameraWidth,
    height,
    screenWidth: Math.round(height / SCREEN_RATIO),
  };
};

/**
 * Tela ampliada (como no Meet e no Teams): a tela grande à esquerda e as
 * pessoas numa coluna à direita. Devolve o tamanho da tela grande.
 */
export const focusLayout = (
  areaWidth: number,
  areaHeight: number,
): { width: number; height: number } => {
  const room = Math.max(0, areaWidth - FOCUS_SIDEBAR_WIDTH - TILE_GAP * 3);
  const tall = Math.max(0, areaHeight);
  const width = Math.min(room, tall / SCREEN_RATIO);
  return { width: Math.round(width), height: Math.round(width * SCREEN_RATIO) };
};

export type MeetGridResult = {
  columns: number;
  tileWidth: number;
  tileHeight: number;
  gap: number;
  scrollable: boolean;
};

/**
 * Calcula a grade estilo Google Meet maximizando a área útil de cada quadro
 * conforme a largura/altura do palco e o total de participantes.
 */
export const meetGridLayout = (
  areaWidth: number,
  areaHeight: number,
  count: number,
  compact: boolean,
): MeetGridResult => {
  const gap = compact ? 8 : 12;
  if (count <= 0 || areaWidth <= 0 || areaHeight <= 0) {
    return { columns: 1, tileWidth: 0, tileHeight: 0, gap, scrollable: false };
  }

  const minWidth = compact ? 132 : 180;
  const maxSingleWidth = compact ? areaWidth : Math.min(areaWidth, 920);
  const isPortraitMobile = compact && areaHeight > areaWidth;
  const minCols = isPortraitMobile && count >= 3 ? 2 : 1;
  const maxCols =
    count === 1
      ? 1
      : isPortraitMobile
        ? Math.min(count, 2)
        : Math.min(count, 4);

  let best: { columns: number; w: number; h: number; area: number } | null =
    null;

  for (let cols = minCols; cols <= maxCols; cols++) {
    const rows = Math.ceil(count / cols);
    const maxWByCols = Math.floor((areaWidth - gap * (cols - 1)) / cols);
    const maxHByRows = Math.floor((areaHeight - gap * (rows - 1)) / rows);
    if (maxWByCols <= 0 || maxHByRows <= 0) continue;

    const w = Math.min(
      maxWByCols,
      Math.floor(maxHByRows / TILE_RATIO),
      count === 1 ? maxSingleWidth : maxWByCols,
    );
    const h = Math.round(w * TILE_RATIO);
    if (w < minWidth) continue;

    const area = w * h;
    if (!best || area > best.area) {
      best = { columns: cols, w, h, area };
    }
  }

  if (best) {
    return {
      columns: best.columns,
      tileWidth: best.w,
      tileHeight: best.h,
      gap,
      scrollable: false,
    };
  }

  const fallbackCols =
    count === 1
      ? 1
      : isPortraitMobile
        ? Math.min(count, 2)
        : Math.max(
            2,
            Math.min(count, Math.floor((areaWidth + gap) / (minWidth + gap))),
          );
  const tileW = Math.max(
    112,
    Math.floor((areaWidth - gap * (fallbackCols - 1)) / fallbackCols),
  );
  const tileH = Math.round(tileW * TILE_RATIO);
  const rows = Math.ceil(count / fallbackCols);
  return {
    columns: fallbackCols,
    tileWidth: tileW,
    tileHeight: tileH,
    gap,
    scrollable: rows * tileH + gap * Math.max(0, rows - 1) > areaHeight,
  };
};
