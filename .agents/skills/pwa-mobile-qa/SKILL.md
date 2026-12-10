---
name: pwa-mobile-qa
description: Audita layout, responsividade, usabilidade tátil e suporte PWA standalone em viewports mobile (360x800 Android e 390x844 iPhone) percorrendo todos os fluxos, menus, abas e modais do sistema.
---

# PWA & Mobile QA Skill

Use esta skill para executar auditorias completas de layout, responsividade, ergonomia mobile e compatibilidade PWA standalone percorrendo **todo o sistema** (telas públicas, fluxos de autenticação, navegação mobile, drawers, abas e todos os modais).

## O que é verificado

1. **Viewports auditados**:
   - `android-compact` (`360x800`, `deviceScaleFactor: 2`, touch habilitado)
   - `iphone` (`390x844`, `deviceScaleFactor: 3`, touch habilitado)
2. **Cobertura completa de telas e interações** (quando `--login-user` e `--login-pass` são informados):
   - Tela de login (`initial_login`) e cadastro (`auth_register`)
   - Mapa do escritório sem overlays (`office_map`)
   - Drawer de servidores (`drawer_servers`) e modal de criar/entrar em servidor (`modal_create_server`)
   - Central de Ajuda e Feedback (`modal_help_feedback`, `modal_help_guide`, `modal_help_global`, `modal_help_new`)
   - Modal de Tema (`modal_theme`)
   - Aba Chat (`tab_chat`, `tab_chat_channel`) e Configurações do Servidor com todas as abas (`modal_server_settings_members`, `channels`, `general`, `invites`)
   - Aba Pessoas (`tab_people`)
   - Modal de Conta e Segurança/Acessibilidade (`modal_account`, `modal_account_security`, `modal_account_accessibility`)
3. **Métricas de DOM e CSS extraídas por estado**:
   - **Estouro horizontal (`horizontalOverflow`)**: `document.documentElement.scrollWidth > window.innerWidth` e elementos fora da viewport.
   - **Textos pequenos (`smallTexts`)**: nós visíveis com `fontSize < 12px`.
   - **Inputs `< 16px` (`smallInputs`)**: `input`, `select`, `textarea` visíveis que causam zoom automático no iOS.
   - **Textos truncados/cortados (`clippedTexts`)**: elementos com `scrollWidth > clientWidth + 2` sem `text-overflow: ellipsis`.
   - **Áreas de toque `< 44x44px` (`smallTouchTargets`)** e **espaçamento `< 8px` (`crowdedTouchTargets`)**.
   - **Uso de `100vh` em vez de `100dvh` (`vhUsages`)** e **suporte a `env(safe-area-inset-*)` (`safeAreaSupport`)**.

## Como executar

1. Garanta que o servidor local esteja rodando (ex.: `http://localhost:5173`).
2. Execute o script de auditoria passando a URL base, as rotas e as credenciais de teste:

```bash
node .agents/skills/pwa-mobile-qa/scripts/mobile-audit.mjs http://localhost:5173 / --login-user <USUARIO> --login-pass '<SENHA>'
```

3. Analise `audit-mobile-output/report.json` e os screenshots `audit-mobile-output/*_viewport.png` e `*_full.png`.
4. Classifique os achados por severidade (**Alta**, **Média**, **Baixa**), corrija CSS/layout/responsividade sem alterar regras de negócio e reexecute o script para validar que todos os estados estão limpos.
