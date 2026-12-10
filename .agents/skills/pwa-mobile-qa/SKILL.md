---
name: pwa-mobile-qa
description: Audita layout, responsividade, usabilidade tátil e suporte PWA standalone em viewports mobile (360x800 Android e 390x844 iPhone) usando Playwright e captura evidências visuais.
---

# PWA & Mobile QA Skill

Use esta skill para executar auditorias completas de layout, responsividade, ergonomia mobile e compatibilidade PWA standalone em aplicações web.

## O que é verificado

1. **Viewports auditados**:
   - `android-compact` (`360x800`, `deviceScaleFactor: 2`, touch habilitado)
   - `iphone` (`390x844`, `deviceScaleFactor: 3`, touch habilitado)
2. **Métricas de DOM e CSS extraídas por rota**:
   - **Estouro horizontal (`horizontalOverflow`)**: `document.documentElement.scrollWidth > window.innerWidth` e lista dos elementos que ultrapassam a largura da viewport.
   - **Textos pequenos (`smallTexts`)**: nós visíveis com `fontSize < 12px`.
   - **Inputs com zoom automático no iOS (`smallInputs`)**: `input`, `select`, `textarea` visíveis com `fontSize < 16px`.
   - **Textos truncados/cortados (`clippedTexts`)**: elementos onde `scrollWidth > clientWidth + 2` ou `scrollHeight > clientHeight + 2` com `overflow: hidden`.
   - **Áreas de toque insuficientes (`smallTouchTargets`)**: botões, links e controles interativos visíveis com largura ou altura `< 44px` (`WCAG` / `Apple HIG`).
   - **Espaçamento entre elementos clicáveis (`crowdedTouchTargets`)**: pares de alvos interativos adjacentes separados por menos de `8px`.
   - **Uso de `100vh` em vez de `100dvh` (`vhUsages`)**: folhas de estilo carregadas contendo `100vh` (que quebra quando a barra do navegador mobile expande/recolhe).
   - **Suporte a Safe Area (`safeAreaSupport`)**: verificação de `viewport-fit=cover` na meta tag `viewport` e uso de `env(safe-area-inset-*)` no CSS para modo standalone PWA.
   - **Scroll bloqueado ou altura excessiva** e metadados PWA (`manifest`, `apple-mobile-web-app-capable`).

## Como executar

1. Garanta que o servidor local esteja rodando (ex.: `http://localhost:5000`).
2. Execute o script de auditoria passando a URL base e as rotas (e opcionalmente `--login-user` / `--login-pass` para rotas autenticadas):

```bash
node .agents/skills/pwa-mobile-qa/scripts/mobile-audit.mjs http://localhost:5000 /
```

3. Analise o relatório estruturado em `audit-mobile-output/report.json` e inspecione os screenshots `audit-mobile-output/*_viewport.png` e `audit-mobile-output/*_full.png`.
4. Para fluxos dinâmicos (abrir drawers, modais, tabs, focar inputs e teclados virtuais), utilize também o subagente de browser redimensionado para `360x800` e `390x844`.
5. Classifique os achados por severidade (**Alta**, **Média**, **Baixa**), corrija CSS/layout/responsividade sem alterar regras de negócio e reexecute o script para comprovar que `horizontalOverflow` zerou e que os problemas críticos foram resolvidos.
