import { describe, expect, it } from 'vitest';

import { useAudioSpeedStore } from './audioSpeedStore';
import { formatLanguageLabel, highlightCode } from './codeHighlight';
import {
  formatBytes,
  formatDurationMs,
  inferClientKind,
} from './mediaCompress';
import {
  parseInlineTokens,
  parseMessageParts,
  parseRichBlocks,
} from './richText';
import { normalizeWaveform } from './voiceRecorder';

describe('rich chat helpers', () => {
  it('destaca sintaxe de TypeScript, Python, HTML, JSON, Bash e SQL', () => {
    const tsTokens = highlightCode(
      '/* block */ const total: MyType = 42; "str\\n" // ok\nfn(x)',
      'ts',
    );
    expect(
      tsTokens.some((t) => t.kind === 'keyword' && t.text === 'const'),
    ).toBe(true);
    expect(tsTokens.some((t) => t.kind === 'number' && t.text === '42')).toBe(
      true,
    );
    expect(tsTokens.some((t) => t.kind === 'comment')).toBe(true);
    expect(tsTokens.some((t) => t.kind === 'type' && t.text === 'MyType')).toBe(
      true,
    );

    const pyTokens = highlightCode(
      '# comment\ndef run():\n  return True',
      'python',
    );
    expect(pyTokens.some((t) => t.kind === 'comment')).toBe(true);
    expect(pyTokens.some((t) => t.kind === 'keyword' && t.text === 'def')).toBe(
      true,
    );

    const htmlTokens = highlightCode('<div class="a">ok</div>', 'html');
    expect(htmlTokens.some((t) => t.kind === 'string')).toBe(true);

    const bashTokens = highlightCode(
      '# deploy\nif true; then echo "ok"; fi',
      'bash',
    );
    expect(bashTokens.some((t) => t.kind === 'comment')).toBe(true);
    expect(bashTokens.some((t) => t.kind === 'keyword')).toBe(true);

    const jsonTokens = highlightCode('{"ok": true, "n": 1}', 'json');
    expect(jsonTokens.some((t) => t.kind === 'string')).toBe(true);
    expect(jsonTokens.some((t) => t.kind === 'keyword')).toBe(true);

    const plainTokens = highlightCode('apenas texto puro', 'plaintext');
    expect(plainTokens).toEqual([{ text: 'apenas texto puro', kind: 'plain' }]);

    const sqlTokens = highlightCode("SELECT 'ok' FROM users -- x", 'sql');
    expect(
      sqlTokens.some((t) => t.kind === 'keyword' && t.text === 'SELECT'),
    ).toBe(true);
    expect(sqlTokens.some((t) => t.kind === 'string')).toBe(true);
    expect(formatLanguageLabel('typescript')).toBe('TypeScript');
    expect(formatLanguageLabel('unknownlang')).toBe('UNKNOWNLANG');
    expect(formatLanguageLabel('plaintext')).toBe('Texto');
  });

  it('divide blocos cercados de código com linguagem e título + formatação inline', () => {
    const blocks = parseRichBlocks(
      'Olha o ajuste:\n```ts:api.ts\nexport const ok = true;\n```\nVeja **importante** e `npm test`',
    );
    expect(blocks).toHaveLength(3);
    expect(blocks[1]).toEqual({
      kind: 'code',
      language: 'ts',
      title: 'api.ts',
      code: 'export const ok = true;',
    });

    const plainOnly = parseRichBlocks('sem codigo');
    expect(plainOnly).toEqual([{ kind: 'paragraph', text: 'sem codigo' }]);

    const untitled = parseRichBlocks('```\nhello\n```');
    expect(untitled[0]).toEqual({
      kind: 'code',
      language: 'plaintext',
      code: 'hello',
    });

    const inline = parseInlineTokens(
      'Oi @ana **Ana** e *Bia* com `code` ~~old~~ https://example.com/a)',
    );
    expect(inline.some((t) => t.kind === 'mention' && t.text === '@ana')).toBe(
      true,
    );
    expect(inline.some((t) => t.kind === 'bold' && t.text === 'Ana')).toBe(
      true,
    );
    expect(inline.some((t) => t.kind === 'italic' && t.text === 'Bia')).toBe(
      true,
    );
    expect(inline.some((t) => t.kind === 'code' && t.text === 'code')).toBe(
      true,
    );
    expect(inline.some((t) => t.kind === 'strike' && t.text === 'old')).toBe(
      true,
    );
    expect(inline.some((t) => t.kind === 'link')).toBe(true);

    const legacy = parseMessageParts('Veja @todos em https://a.com');
    expect(legacy.some((p) => p.kind === 'mention')).toBe(true);
    expect(legacy.some((p) => p.kind === 'link')).toBe(true);
  });

  it('formata bytes, durações, tipos de mídia, waveform e ciclo de velocidade 1x/1.5x/2x', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(2.5 * 1024 * 1024)).toBe('2.5 MB');
    expect(formatDurationMs(65_000)).toBe('1:05');
    expect(inferClientKind('image/webp')).toBe('image');
    expect(inferClientKind('video/mp4')).toBe('video');
    expect(inferClientKind('audio/webm;codecs=opus')).toBe('audio');
    expect(inferClientKind('application/pdf')).toBe('file');

    const bars = normalizeWaveform([10, 50, 90, 30], 8);
    expect(bars).toHaveLength(8);
    expect(bars.every((n) => n >= 12 && n <= 100)).toBe(true);

    useAudioSpeedStore.setState({ speed: 1 });
    const store = useAudioSpeedStore.getState();
    expect(store.speed).toBe(1);
    expect(store.cycleSpeed()).toBe(1.5);
    expect(store.cycleSpeed()).toBe(2);
    expect(store.cycleSpeed()).toBe(1);
  });
});
