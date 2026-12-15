export type GifItem = {
  id: string;
  title: string;
  tags: readonly string[];
  url: string;
};

type AnimatedCardSpec = {
  id: string;
  title: string;
  caption: string;
  emoji: string;
  accent: string;
  bgFrom: string;
  bgTo: string;
  anim: 'bounce' | 'pulse' | 'spin' | 'wave' | 'float';
  tags: readonly string[];
};

const buildAnimatedGifDataUri = (spec: AnimatedCardSpec): string => {
  const animTag =
    spec.anim === 'bounce'
      ? `<animateTransform attributeName="transform" type="translate" values="0 4; 0 -8; 0 4" dur="1.1s" repeatCount="indefinite"/>`
      : spec.anim === 'pulse'
        ? `<animateTransform attributeName="transform" type="scale" values="1;1.18;1" additive="sum" dur="1.1s" repeatCount="indefinite"/>`
        : spec.anim === 'spin'
          ? `<animateTransform attributeName="transform" type="rotate" values="-10 110 56; 10 110 56; -10 110 56" dur="1.2s" repeatCount="indefinite"/>`
          : spec.anim === 'wave'
            ? `<animateTransform attributeName="transform" type="rotate" values="-16 110 60; 16 110 60; -16 110 60" dur="0.9s" repeatCount="indefinite"/>`
            : `<animateTransform attributeName="transform" type="translate" values="-6 2; 6 -6; -6 2" dur="1.6s" repeatCount="indefinite"/>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 132" width="220" height="132">
<defs>
  <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
    <stop offset="0%" stop-color="${spec.bgFrom}"/>
    <stop offset="100%" stop-color="${spec.bgTo}"/>
  </linearGradient>
</defs>
<rect width="220" height="132" rx="16" fill="url(#g)"/>
<circle cx="34" cy="28" r="7" fill="${spec.accent}" opacity="0.35">
  <animate attributeName="r" values="5;10;5" dur="1.8s" repeatCount="indefinite"/>
</circle>
<circle cx="188" cy="34" r="6" fill="${spec.accent}" opacity="0.3">
  <animate attributeName="cy" values="34;22;34" dur="1.5s" repeatCount="indefinite"/>
</circle>
<circle cx="176" cy="100" r="8" fill="${spec.accent}" opacity="0.25">
  <animate attributeName="opacity" values="0.15;0.5;0.15" dur="1.4s" repeatCount="indefinite"/>
</circle>
<g transform="translate(0 0)">
  ${animTag}
  <text x="110" y="68" text-anchor="middle" font-size="44">${spec.emoji}</text>
</g>
<rect x="28" y="92" width="164" height="26" rx="13" fill="rgba(0,0,0,0.34)"/>
<text x="110" y="109" text-anchor="middle" fill="#ffffff" font-family="system-ui,-apple-system,sans-serif" font-size="13" font-weight="700" letter-spacing="0.4">${spec.caption}</text>
</svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

const SPECS: readonly AnimatedCardSpec[] = [
  {
    id: 'parabens',
    title: 'Parabéns!',
    caption: 'PARABÉNS!',
    emoji: '🎉',
    accent: '#fde047',
    bgFrom: '#4f46e5',
    bgTo: '#7c3aed',
    anim: 'bounce',
    tags: ['parabens', 'festa', 'celebrar', 'congrats', 'party'],
  },
  {
    id: 'aplausos',
    title: 'Aplausos',
    caption: 'MANDOU BEM!',
    emoji: '👏',
    accent: '#fbbf24',
    bgFrom: '#0f766e',
    bgTo: '#0284c7',
    anim: 'wave',
    tags: ['aplausos', 'clap', 'palmas', 'bravo', 'otimo'],
  },
  {
    id: 'joinha',
    title: 'Show de bola',
    caption: 'SHOW DE BOLA',
    emoji: '👍',
    accent: '#4ade80',
    bgFrom: '#15803d',
    bgTo: '#0d9488',
    anim: 'bounce',
    tags: ['joinha', 'ok', 'top', 'beleza', 'aprovar', 'like'],
  },
  {
    id: 'bora',
    title: 'Bora lá!',
    caption: 'BORA LÁ!',
    emoji: '🚀',
    accent: '#fb923c',
    bgFrom: '#1d4ed8',
    bgTo: '#4338ca',
    anim: 'float',
    tags: ['bora', 'foguete', 'deploy', 'lancamento', 'letsgo'],
  },
  {
    id: 'cafe',
    title: 'Pausa pro café',
    caption: 'HORA DO CAFÉ',
    emoji: '☕',
    accent: '#fcd34d',
    bgFrom: '#78350f',
    bgTo: '#b45309',
    anim: 'float',
    tags: ['cafe', 'coffee', 'pausa', 'bom dia', 'energia'],
  },
  {
    id: 'risada',
    title: 'Morrendo de rir',
    caption: 'HAHAHA',
    emoji: '😂',
    accent: '#fde047',
    bgFrom: '#db2777',
    bgTo: '#ea580c',
    anim: 'bounce',
    tags: ['risada', 'haha', 'kkk', 'lol', 'engracado'],
  },
  {
    id: 'mindblown',
    title: 'Explodiu a mente',
    caption: 'GENIAL!',
    emoji: '🤯',
    accent: '#f472b6',
    bgFrom: '#6d28d9',
    bgTo: '#be185d',
    anim: 'spin',
    tags: ['genial', 'ideia', 'mindblown', 'uau', 'wow'],
  },
  {
    id: 'fogo',
    title: 'Pegando fogo',
    caption: 'ON FIRE!',
    emoji: '🔥',
    accent: '#fde047',
    bgFrom: '#b91c1c',
    bgTo: '#ea580c',
    anim: 'pulse',
    tags: ['fogo', 'fire', 'quente', 'ritmo', 'energia'],
  },
  {
    id: 'sucesso',
    title: 'Concluído',
    caption: 'FEITO!',
    emoji: '✅',
    accent: '#86efac',
    bgFrom: '#047857',
    bgTo: '#065f46',
    anim: 'bounce',
    tags: ['feito', 'done', 'sucesso', 'alinhado', 'check'],
  },
  {
    id: 'obrigado',
    title: 'Muito obrigado',
    caption: 'OBRIGADO!',
    emoji: '🙏',
    accent: '#c4b5fd',
    bgFrom: '#4338ca',
    bgTo: '#2563eb',
    anim: 'float',
    tags: ['obrigado', 'valeu', 'thanks', 'gratidao'],
  },
  {
    id: 'coracao',
    title: 'Amei',
    caption: 'AMEI!',
    emoji: '💖',
    accent: '#fbcfe8',
    bgFrom: '#be123c',
    bgTo: '#db2777',
    anim: 'pulse',
    tags: ['coracao', 'amor', 'amei', 'heart', 'carinho'],
  },
  {
    id: 'pensando',
    title: 'Analisando',
    caption: 'ANALISANDO...',
    emoji: '🤔',
    accent: '#93c5fd',
    bgFrom: '#334155',
    bgTo: '#1e293b',
    anim: 'spin',
    tags: ['pensando', 'duvida', 'analisando', 'hmmm'],
  },
  {
    id: 'bomdia',
    title: 'Bom dia equipe',
    caption: 'BOM DIA!',
    emoji: '☀️',
    accent: '#fef08a',
    bgFrom: '#0284c7',
    bgTo: '#f59e0b',
    anim: 'spin',
    tags: ['bom dia', 'sol', 'daily', 'manha', 'oi'],
  },
  {
    id: 'anotado',
    title: 'Anotado!',
    caption: 'ANOTADO!',
    emoji: '📝',
    accent: '#a5f3fc',
    bgFrom: '#0e7490',
    bgTo: '#1d4ed8',
    anim: 'wave',
    tags: ['anotado', 'ata', 'nota', 'reuniao', 'combinado'],
  },
  {
    id: 'surpresa',
    title: 'Uau!',
    caption: 'UAU!',
    emoji: '😮',
    accent: '#fcd34d',
    bgFrom: '#7e22ce',
    bgTo: '#4f46e5',
    anim: 'bounce',
    tags: ['uau', 'surpresa', 'omg', 'incrivel'],
  },
  {
    id: 'tchau',
    title: 'Até mais!',
    caption: 'ATÉ MAIS!',
    emoji: '👋',
    accent: '#6ee7b7',
    bgFrom: '#0f766e',
    bgTo: '#1e40af',
    anim: 'wave',
    tags: ['tchau', 'ate mais', 'bye', 'encerrar', 'valeu'],
  },
];

export const GIF_CATALOG: readonly GifItem[] = SPECS.map((spec) => ({
  id: spec.id,
  title: spec.title,
  tags: spec.tags,
  url: buildAnimatedGifDataUri(spec),
}));

const normalize = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export function searchGifCatalog(query: string): readonly GifItem[] {
  const q = normalize(query);
  if (!q) return GIF_CATALOG;
  return GIF_CATALOG.filter(
    (item) =>
      normalize(item.title).includes(q) ||
      item.tags.some((t) => normalize(t).includes(q)),
  );
}

export function isSafeGifUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 4096) return false;
  if (trimmed.startsWith('data:image/svg+xml;charset=utf-8,')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const MEET_REACTION_EMOJIS = [
  '💖',
  '👍',
  '🎉',
  '👏',
  '😂',
  '😮',
  '😢',
  '🤔',
  '👎',
] as const;

/** Codifica um GIF em um marcador compacto (~20 bytes para o catálogo) para uso no chat. */
export function encodeGifMessage(gif: { url: string; title: string }): string {
  const match = GIF_CATALOG.find((item) => item.url === gif.url);
  if (match) return `[gif:${match.id}]`;
  return `[gif-url:${gif.url}]`;
}

/** Detecta se uma mensagem/parágrafo é um GIF codificado e devolve `{ url, title }`. */
export function parseGifMessage(
  raw: string,
): { url: string; title: string } | null {
  const trimmed = raw.trim();
  const idMatch = /^\[gif:([a-z0-9_-]+)\]$/i.exec(trimmed);
  if (idMatch) {
    const found = GIF_CATALOG.find((item) => item.id === idMatch[1]);
    return found ? { url: found.url, title: found.title } : null;
  }
  const urlMatch = /^\[gif-url:(https:\/\/[^\s\]]+)\]$/i.exec(trimmed);
  if (urlMatch && isSafeGifUrl(urlMatch[1]!)) {
    return { url: urlMatch[1]!, title: 'GIF' };
  }
  return null;
}
