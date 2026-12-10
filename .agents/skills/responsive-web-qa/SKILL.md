---
name: responsive-web-qa
description: Audita layout, responsividade, densidade de informação, modais e fluxos completos em viewports tablet (768x1024), notebook (1366x768) e desktop (1920x1080) usando Playwright.
---

# Responsive Web QA Skill (Tablet, Notebook & Desktop)

Use esta skill para auditar layout, responsividade, legibilidade, truncamentos e integridade visual em telas médias e grandes.

## Viewports auditados

1. `tablet-768x1024` (`768x1024`, touch habilitado — valida transição mobile/tablet)
2. `notebook-1366x768` (`1366x768` — valida altura reduzida de notebooks para modais, sidebar e mapa)
3. `desktop-1920x1080` (`1920x1080` — valida alinhamento, proporção e ausência de quebras em Full HD)

## O que é verificado em todos os fluxos

- **Fluxos percorridos**: Login, Cadastro, Mapa do Escritório, Criação de Servidor, Ajuda & Feedback (local, global, guia e novo ticket), Tema, Chat (canais + composer), Configurações do Servidor (todas as abas), Pessoas e Conta/Segurança.
- **Métricas de DOM/CSS**:
  - Estouro horizontal (`horizontalOverflow`) e elementos fora da viewport
  - Textos cortados/truncados sem reticências (`clippedTexts`)
  - Textos ilegíveis (`< 12px` fora do canvas SVG)
  - Uso de `100vh` em vez de `100dvh` (`vhUsages`)
  - Modais que excedem a altura da viewport (`modalOverflowY`)

## Como executar

```bash
node .agents/skills/responsive-web-qa/scripts/desktop-audit.mjs http://localhost:5173 / --login-user <USUARIO> --login-pass '<SENHA>'
```

Para falhar automaticamente em CI caso haja regressão (`horizontalOverflow` ou `clippedTexts`):

```bash
node .agents/skills/responsive-web-qa/scripts/desktop-audit.mjs http://localhost:5173 / --login-user <USUARIO> --login-pass '<SENHA>' --assert
```

Os artefatos são gravados em `audit-desktop-output/report.json` e `audit-desktop-output/*_viewport.png`.
