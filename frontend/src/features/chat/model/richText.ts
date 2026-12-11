import { splitMentions } from './mentions';

export type MessagePart =
  | { kind: 'text'; text: string }
  | { kind: 'mention'; text: string }
  | { kind: 'link'; text: string; href: string };

export type RichBlock =
  | { kind: 'code'; language: string; title?: string; code: string }
  | { kind: 'paragraph'; text: string };

export type InlineToken =
  | { kind: 'text'; text: string }
  | { kind: 'mention'; text: string }
  | { kind: 'link'; text: string; href: string }
  | { kind: 'code'; text: string }
  | { kind: 'bold'; text: string }
  | { kind: 'italic'; text: string }
  | { kind: 'strike'; text: string };

const URL_RE = /(https?:\/\/[^\s<>"']+)/gi;
const TRAILING_PUNCT_RE = /[.,;:!?)]+$/;
const FENCED_CODE_RE = /```([a-zA-Z0-9_+#.-]*)(?::([^\n`]+))?\n([\s\S]*?)```/g;
const INLINE_MD_RE = /(`[^`\n]+`|\*\*[^*\n]+\*\*|~~[^~\n]+~~|\*[^*\n]+\*)/g;

/** Divide um texto de chat em trechos simples, `@menções` e links clicáveis (`http`/`https`). */
export const parseMessageParts = (text: string): MessagePart[] => {
  const parts: MessagePart[] = [];
  for (const seg of splitMentions(text)) {
    if (seg.mention) {
      parts.push({ kind: 'mention', text: seg.text });
      continue;
    }
    let last = 0;
    for (const match of seg.text.matchAll(URL_RE)) {
      const raw = match[0];
      const start = match.index ?? 0;
      if (start > last) {
        parts.push({ kind: 'text', text: seg.text.slice(last, start) });
      }
      const punct = TRAILING_PUNCT_RE.exec(raw)?.[0] ?? '';
      const cleanUrl = punct ? raw.slice(0, -punct.length) : raw;
      parts.push({ kind: 'link', text: cleanUrl, href: cleanUrl });
      if (punct) {
        parts.push({ kind: 'text', text: punct });
      }
      last = start + raw.length;
    }
    if (last < seg.text.length) {
      parts.push({ kind: 'text', text: seg.text.slice(last) });
    }
  }
  return parts;
};

/** Divide uma mensagem em blocos de código cercados (```lang ... ```) e parágrafos de texto. */
export const parseRichBlocks = (text: string): RichBlock[] => {
  if (!text) return [];
  const blocks: RichBlock[] = [];
  let cursor = 0;
  for (const match of text.matchAll(FENCED_CODE_RE)) {
    const start = match.index ?? 0;
    if (start > cursor) {
      const before = text.slice(cursor, start).trim();
      if (before) blocks.push({ kind: 'paragraph', text: before });
    }
    const language = (match[1] ?? '').trim().toLowerCase() || 'plaintext';
    const title = match[2]?.trim() || undefined;
    const code = (match[3] ?? '').replace(/\n$/, '');
    blocks.push({
      kind: 'code',
      language,
      ...(title ? { title } : {}),
      code,
    });
    cursor = start + match[0].length;
  }
  if (cursor < text.length) {
    const rest = text.slice(cursor).trim();
    if (rest) blocks.push({ kind: 'paragraph', text: rest });
  }
  return blocks;
};

/** Interpreta formatação inline (código, negrito, itálico, tachado), menções e links. */
export const parseInlineTokens = (text: string): InlineToken[] => {
  const out: InlineToken[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE_MD_RE)) {
    const raw = match[0];
    const start = match.index ?? 0;
    if (start > last) {
      out.push(...parseMessageParts(text.slice(last, start)));
    }
    if (raw.startsWith('`') && raw.endsWith('`')) {
      out.push({ kind: 'code', text: raw.slice(1, -1) });
    } else if (raw.startsWith('**') && raw.endsWith('**')) {
      out.push({ kind: 'bold', text: raw.slice(2, -2) });
    } else if (raw.startsWith('~~') && raw.endsWith('~~')) {
      out.push({ kind: 'strike', text: raw.slice(2, -2) });
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      out.push({ kind: 'italic', text: raw.slice(1, -1) });
    }
    last = start + raw.length;
  }
  if (last < text.length) {
    out.push(...parseMessageParts(text.slice(last)));
  }
  return out;
};
