# Escritório Virtual — Guia para Agentes de IA (Codex, Claude, Antigravity, Cursor)

Este repositório segue o padrão aberto de skills em `.agents/skills/` (com espelho em `.claude/skills/` para compatibilidade direta com Claude Code).

## Skills de QA disponíveis

1. **`pwa-mobile-qa`** (`.agents/skills/pwa-mobile-qa/SKILL.md`)
   - Audita viewports mobile (`360x800` Android e `390x844` iPhone) em todos os fluxos, abas, drawers e modais.
   - Script: `node .agents/skills/pwa-mobile-qa/scripts/mobile-audit.mjs <URL_LOCAL> / --login-user <USER> --login-pass '<PASS>' [--assert]`

2. **`responsive-web-qa`** (`.agents/skills/responsive-web-qa/SKILL.md`)
   - Audita viewports tablet (`768x1024`), notebook (`1366x768`) e desktop (`1920x1080`) em todos os fluxos.
   - Script: `node .agents/skills/responsive-web-qa/scripts/desktop-audit.mjs <URL_LOCAL> / --login-user <USER> --login-pass '<PASS>' [--assert]`

## Pipeline de qualidade

- **Qualidade completa de código**: `pnpm quality`
- **Auditoria completa de UI (Mobile + Tablet + Notebook + Desktop)**: `pnpm qa:ui`
  - Sobe automaticamente o backend em memória (`:5001`) e o frontend (`:5173`), registra um usuário de teste temporário e executa as duas skills com `--assert`.
