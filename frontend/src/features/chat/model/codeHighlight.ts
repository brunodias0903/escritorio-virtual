import type { ChatCodeLanguage } from '@/shared/domain';

export type CodeTokenKind =
  'plain' | 'keyword' | 'string' | 'comment' | 'number' | 'type';

export type CodeToken = {
  kind: CodeTokenKind;
  text: string;
};

export const CODE_LANGUAGE_LABELS: Record<ChatCodeLanguage, string> = {
  plaintext: 'Texto',
  typescript: 'TypeScript',
  javascript: 'JavaScript',
  tsx: 'TSX / React',
  python: 'Python',
  sql: 'SQL',
  json: 'JSON',
  html: 'HTML',
  css: 'CSS',
  bash: 'Bash / Shell',
  go: 'Go',
  java: 'Java',
  csharp: 'C#',
  rust: 'Rust',
  php: 'PHP',
  yaml: 'YAML',
  markdown: 'Markdown',
};

const KEYWORDS_BY_FAMILY: Record<string, Set<string>> = {
  cStyle: new Set([
    'const',
    'let',
    'var',
    'function',
    'return',
    'if',
    'else',
    'for',
    'while',
    'switch',
    'case',
    'break',
    'continue',
    'import',
    'export',
    'from',
    'default',
    'type',
    'interface',
    'class',
    'extends',
    'implements',
    'new',
    'async',
    'await',
    'try',
    'catch',
    'finally',
    'throw',
    'true',
    'false',
    'null',
    'undefined',
    'void',
    'public',
    'private',
    'protected',
    'static',
    'readonly',
    'enum',
    'struct',
    'fn',
    'pub',
    'mut',
    'impl',
    'match',
    'package',
    'func',
    'defer',
    'go',
    'using',
    'namespace',
  ]),
  python: new Set([
    'def',
    'class',
    'return',
    'if',
    'elif',
    'else',
    'for',
    'while',
    'in',
    'not',
    'and',
    'or',
    'import',
    'from',
    'as',
    'with',
    'try',
    'except',
    'finally',
    'raise',
    'pass',
    'yield',
    'lambda',
    'async',
    'await',
    'True',
    'False',
    'None',
  ]),
  sql: new Set([
    'SELECT',
    'FROM',
    'WHERE',
    'INSERT',
    'INTO',
    'VALUES',
    'UPDATE',
    'SET',
    'DELETE',
    'CREATE',
    'ALTER',
    'DROP',
    'TABLE',
    'INDEX',
    'JOIN',
    'LEFT',
    'RIGHT',
    'INNER',
    'ON',
    'GROUP',
    'BY',
    'ORDER',
    'LIMIT',
    'OFFSET',
    'AS',
    'AND',
    'OR',
    'NOT',
    'NULL',
    'PRIMARY',
    'KEY',
    'REFERENCES',
    'BEGIN',
    'COMMIT',
    'ROLLBACK',
  ]),
  bash: new Set([
    'if',
    'then',
    'else',
    'fi',
    'for',
    'do',
    'done',
    'while',
    'case',
    'esac',
    'export',
    'local',
    'echo',
    'cd',
    'ls',
    'grep',
    'curl',
    'docker',
    'git',
    'pnpm',
    'npm',
    'node',
  ]),
};

const TOKEN_RE =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*|--[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

const resolveKeywordSet = (lang: string): Set<string> | null => {
  const clean = lang.toLowerCase();
  if (clean === 'plaintext' || clean === 'markdown') return null;
  if (clean === 'python' || clean === 'py') return KEYWORDS_BY_FAMILY.python!;
  if (clean === 'sql') return KEYWORDS_BY_FAMILY.sql!;
  if (clean === 'bash' || clean === 'sh' || clean === 'shell') {
    return KEYWORDS_BY_FAMILY.bash!;
  }
  return KEYWORDS_BY_FAMILY.cStyle!;
};

/**
 * Tokenizer leve e sem dependências para destaque de sintaxe no chat.
 */
export function highlightCode(code: string, language: string): CodeToken[] {
  const cleanLang = language.toLowerCase();
  if (cleanLang === 'plaintext' || !code) {
    return [{ kind: 'plain', text: code }];
  }
  const keywords = resolveKeywordSet(cleanLang);
  const tokens: CodeToken[] = [];
  let last = 0;

  for (const match of code.matchAll(TOKEN_RE)) {
    const raw = match[0];
    const idx = match.index ?? 0;
    if (idx > last) {
      tokens.push({ kind: 'plain', text: code.slice(last, idx) });
    }
    if (
      raw.startsWith('//') ||
      raw.startsWith('/*') ||
      (raw.startsWith('#') &&
        (cleanLang === 'python' ||
          cleanLang === 'bash' ||
          cleanLang === 'yaml')) ||
      (raw.startsWith('--') && cleanLang === 'sql')
    ) {
      tokens.push({ kind: 'comment', text: raw });
    } else if (
      raw.startsWith('"') ||
      raw.startsWith("'") ||
      raw.startsWith('`')
    ) {
      tokens.push({ kind: 'string', text: raw });
    } else if (/^\d/.test(raw)) {
      tokens.push({ kind: 'number', text: raw });
    } else if (
      keywords &&
      (keywords.has(raw) ||
        (cleanLang === 'sql' && keywords.has(raw.toUpperCase())))
    ) {
      tokens.push({ kind: 'keyword', text: raw });
    } else if (/^[A-Z][A-Za-z0-9_]+$/.test(raw) && cleanLang !== 'sql') {
      tokens.push({ kind: 'type', text: raw });
    } else {
      tokens.push({ kind: 'plain', text: raw });
    }
    last = idx + raw.length;
  }

  if (last < code.length) {
    tokens.push({ kind: 'plain', text: code.slice(last) });
  }
  return tokens;
}

export function formatLanguageLabel(language: string): string {
  const key = language.toLowerCase() as ChatCodeLanguage;
  return CODE_LANGUAGE_LABELS[key] ?? language.toUpperCase();
}
