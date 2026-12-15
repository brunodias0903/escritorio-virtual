const NAME_CONNECTORS = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);

/**
 * Formata o nome curto sutil exibido acima do avatar:
 * - "Bruno Dias" -> "Bruno D."
 * - "Maria da Silva" -> "Maria S."
 * - "Bruno" -> "Bruno"
 */
export function formatAvatarShortName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  const first =
    parts[0]!.length > 12 ? `${parts[0]!.slice(0, 11)}…` : parts[0]!;
  if (parts.length === 1) return first;
  const second =
    parts.slice(1).find((part) => !NAME_CONNECTORS.has(part.toLowerCase())) ??
    parts[1]!;
  return `${first} ${second.charAt(0).toUpperCase()}.`;
}
