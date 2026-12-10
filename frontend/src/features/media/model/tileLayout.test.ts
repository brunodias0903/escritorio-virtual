import { describe, expect, it } from 'vitest';
import {
  COMPACT_CALL_TILE_WIDTH,
  FOCUS_SIDEBAR_WIDTH,
  SCREEN_RATIO,
  TILE_GAP,
  TILE_MAX_WIDTH,
  TILE_MIN_WIDTH,
  TILE_RATIO,
  focusLayout,
  mapBarTileWidth,
  meetGridLayout,
  rowLayout,
  tileWidth,
} from './tileLayout';

describe('tileWidth', () => {
  it('um quadro só nunca passa do máximo', () => {
    expect(tileWidth(1400, 1)).toBe(TILE_MAX_WIDTH);
    expect(TILE_MAX_WIDTH).toBe(200);
  });

  it('divide o espaço entre os quadros da fileira', () => {
    const width = tileWidth(900, 5);
    expect(width * 5 + TILE_GAP * 4).toBeLessThanOrEqual(900 - TILE_GAP * 2);
    expect(width).toBeGreaterThanOrEqual(TILE_MIN_WIDTH);
  });

  it('com muita gente, fica no mínimo (e quebra linha)', () => {
    expect(tileWidth(700, 8)).toBe(TILE_MIN_WIDTH);
  });

  it('sem quadros devolve o máximo', () => {
    expect(tileWidth(900, 0)).toBe(TILE_MAX_WIDTH);
  });
});

describe('mapBarTileWidth', () => {
  it('mantém largura igual ao quadro próprio (200px) em telas normais', () => {
    expect(mapBarTileWidth(1200)).toBe(COMPACT_CALL_TILE_WIDTH);
    expect(mapBarTileWidth(520)).toBe(COMPACT_CALL_TILE_WIDTH);
  });

  it('encolhe proporcionalmente quando a área é muito estreita para dois quadros', () => {
    const w = mapBarTileWidth(408);
    expect(w).toBe(176);
    expect(w).toBeGreaterThanOrEqual(120);
  });
});

describe('rowLayout', () => {
  it('câmeras e telas ficam com a mesma altura; a tela é 16:9', () => {
    const row = rowLayout(1200, 2, 1);
    expect(row.height).toBe(Math.round(row.cameraWidth * TILE_RATIO));
    expect(row.screenWidth).toBe(Math.round(row.height / SCREEN_RATIO));
    expect(row.screenWidth).toBeGreaterThan(row.cameraWidth);
  });

  it('uma tela a mais deixa as câmeras menores quando a área aperta', () => {
    expect(rowLayout(820, 3, 1).cameraWidth).toBeLessThanOrEqual(
      rowLayout(820, 3, 0).cameraWidth,
    );
  });
});

describe('focusLayout', () => {
  it('a tela grande cabe ao lado da coluna de pessoas', () => {
    const big = focusLayout(1200, 600);
    expect(big.width + FOCUS_SIDEBAR_WIDTH + TILE_GAP * 3).toBeLessThanOrEqual(
      1200,
    );
    expect(big.height).toBeLessThanOrEqual(600);
  });

  it('em área baixa, a altura manda', () => {
    expect(focusLayout(2000, 360)).toEqual({ width: 640, height: 360 });
  });

  it('nunca fica negativa', () => {
    expect(focusLayout(100, -5)).toEqual({ width: 0, height: 0 });
  });
});

describe('meetGridLayout', () => {
  it('usa 2 colunas lado a lado para 2 participantes no desktop', () => {
    const grid = meetGridLayout(960, 560, 2, false);
    expect(grid.columns).toBe(2);
    expect(grid.scrollable).toBe(false);
    expect(grid.tileWidth).toBeGreaterThan(400);
  });

  it('empilha em 1 coluna para 2 participantes no mobile retrato', () => {
    const grid = meetGridLayout(336, 590, 2, true);
    expect(grid.columns).toBe(1);
    expect(grid.scrollable).toBe(false);
    expect(grid.tileWidth).toBe(336);
  });

  it('usa grade 2x2 para 4 participantes no mobile retrato', () => {
    const grid = meetGridLayout(336, 590, 4, true);
    expect(grid.columns).toBe(2);
    expect(grid.scrollable).toBe(false);
    expect(grid.tileWidth).toBe(164);
  });

  it('habilita rolagem quando há muitos participantes sem espremer demais os quadros', () => {
    const grid = meetGridLayout(336, 360, 10, true);
    expect(grid.columns).toBe(2);
    expect(grid.scrollable).toBe(true);
    expect(grid.tileWidth).toBeGreaterThanOrEqual(132);
  });

  it('lida com área ou contagem vazia com segurança', () => {
    expect(meetGridLayout(0, 500, 2, false).tileWidth).toBe(0);
    expect(meetGridLayout(800, 500, 0, false).tileWidth).toBe(0);
  });
});
