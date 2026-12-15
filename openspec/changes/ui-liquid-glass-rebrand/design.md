# Design Técnico: Rebrand Visual — Liquid Glass Monocromático

> Referência visual canônica gerada no Google Stitch: `art/stitch-rebrand/escrit_rio_virtual_design_system.md` e os 11 protótipos HTML em `art/stitch-rebrand/*`.

---

## 1. Visão Geral da Arquitetura Visual

O rebrand reorganiza a interface do **Escritório Virtual** em **três planos ópticos estritos** (regra de camadas do Apple iOS 27 Liquid Glass aplicada sobre o canvas 2D existente):

1. **Plano Base — Canvas 2D do Escritório (`z-index: 0`)**:
   - `OfficeMap` ocupa `100vw × 100vh` (full-bleed no desktop e no mobile) sem ser esmagado por sidebars fixas opacas coladas à borda.
   - A câmera continua centralizada na área útil visível (compensando o painel flutuante quando aberto no desktop, para o personagem não ficar escondido atrás do painel de chat/pessoas).
2. **Plano Flutuante — Cromo Liquid Glass (`z-index: 10–30`)**:
   - Todos os elementos de navegação e comando flutuam descolados `16px` (`--edge-float`) das bordas da viewport: trilho esquerdo (`56px`), painel lateral (`340px`), barra superior de chamada, barra inferior de comando (Floating Command Cluster), controles de zoom/ajuda e Tab Bar mobile.
   - Material óptico: translucidez fosca multicamada + borda especular superior interna + sombra ambiente difusa.
3. **Plano de Conteúdo e Folhas Modais (`z-index: 40–60`)**:
   - Dentro de painéis laterais e modais, a moldura externa usa Liquid Glass com raio concêntrico (`26px` / `28px` / `32px`), mas **as áreas de leitura e entrada de dados** (mensagens de chat, linhas de pessoas, grade semanal do calendário, formulários de conta/servidor) usam superfícies limpas de alto contraste (`--bg-surface` / `--bg-surface-elevated`) para conforto prolongado.

---

## 2. Tokens do Design System (Fonte Única em `design-system/`)

### 2.1 Paleta Monocromática (Escuro Padrão e Claro)

| Token Semântico                 | Dark Mode (Padrão) | Light Mode | Uso                                                           |
| ------------------------------- | ------------------ | ---------- | ------------------------------------------------------------- |
| `--bg-canvas` / `--bg-app`      | `#090A0D`          | `#F4F5F7`  | Fundo base do app / login / telas cheias                      |
| `--bg-surface`                  | `#111318`          | `#FFFFFF`  | Interior limpo de chat, pessoas, calendário e formulários     |
| `--bg-surface-elevated`         | `#181A20`          | `#F8FAFC`  | Cartões internos, composer, blocos de evento, inputs elevados |
| `--bg-surface-subtle`           | `#22252E`          | `#E2E8F0`  | Controles secundários, chips, hover states, abas inativas     |
| `--primary` / `--accent`        | `#FFFFFF`          | `#111318`  | Pílulas primárias, aba ativa, botão enviar, microfone ativo   |
| `--on-primary`                  | `#0B0C10`          | `#FFFFFF`  | Texto e ícone sobre `--primary`                               |
| `--text-primary`                | `#F4F4F5`          | `#0F172A`  | Títulos, nomes e conteúdo principal                           |
| `--text-muted`                  | `#A1A1AA`          | `#64748B`  | Metadados, timestamps, placeholders, ícones inativos          |
| `--border-subtle` / `--outline` | `#2E323D`          | `#CBD5E1`  | Divisórias, bordas de inputs e cartões internos               |
| `--danger-bg`                   | `#3B181C`          | `#FEE2E2`  | Superfície de alerta/mudo/ação destrutiva                     |
| `--danger-text`                 | `#FCA5A5`          | `#B91C1C`  | Texto/ícone sobre `--danger-bg`                               |

### 2.2 Microindicadores Semânticos (Únicas Cores Fora da Escala Cinza)

| Token                                | Valor                 | Uso Estrito                                                      |
| ------------------------------------ | --------------------- | ---------------------------------------------------------------- |
| `--status-available`                 | `#10B981`             | Ponto de status `Online`, chamada ativa, Google Agenda conectado |
| `--status-busy`                      | `#EF4444`             | Ponto `Ocupado`, borda/tinta de `Sair da chamada`                |
| `--status-break` (`coffee`/`lunch`)  | `#F59E0B`             | Pontos `Tomando café` e `Almoçando`                              |
| `--status-meeting`                   | `#8B5CF6`             | Ponto `Em reunião` e indicador de reunião ativa no Calendário    |
| `--status-away` / `--status-offline` | `#A1A1AA` / `#64748B` | Ponto `Ausente` e estado `Offline`                               |

> **Observação sobre cargos (`ACCOUNT_TIER_COLORS`)**: nos painéis reestilizados (`PeoplePanel`, `ServerSettingsModal`), os badges de cargo passam a usar pílulas monocromáticas limpas (`--bg-surface-subtle` + `--text-muted`), preservando a semântica textual clara (`Master`, `Administrador`, `Desenvolvedor`, `Designer`, `Tester`, `Membro`) sem ruído cromático.

### 2.3 Superfícies Liquid Glass (CSS Variables)

| Token                   | Dark Mode                                 | Light Mode                                 |
| ----------------------- | ----------------------------------------- | ------------------------------------------ |
| `--glass-bg`            | `rgba(24, 26, 32, 0.74)`                  | `rgba(255, 255, 255, 0.76)`                |
| `--glass-bg-sheet`      | `rgba(24, 26, 32, 0.84)`                  | `rgba(255, 255, 255, 0.86)`                |
| `--glass-bg-danger`     | `rgba(59, 24, 28, 0.78)`                  | `rgba(254, 226, 226, 0.84)`                |
| `--glass-border`        | `rgba(255, 255, 255, 0.16)`               | `rgba(255, 255, 255, 0.92)`                |
| `--glass-border-danger` | `rgba(239, 68, 68, 0.35)`                 | `rgba(239, 68, 68, 0.35)`                  |
| `--glass-specular`      | `inset 0 1px 0 rgba(255, 255, 255, 0.22)` | `inset 0 1px 0 rgba(255, 255, 255, 0.98)`  |
| `--glass-shadow`        | `0 18px 44px -12px rgba(0, 0, 0, 0.55)`   | `0 16px 40px -12px rgba(15, 23, 42, 0.14)` |
| `--glass-shadow-sheet`  | `0 24px 64px -16px rgba(0, 0, 0, 0.70)`   | `0 24px 60px -16px rgba(15, 23, 42, 0.18)` |
| `--glass-blur`          | `blur(28px) saturate(140%)`               | `blur(28px) saturate(140%)`                |
| `--glass-blur-sheet`    | `blur(32px) saturate(140%)`               | `blur(32px) saturate(140%)`                |

### 2.4 Tipografia, Espaçamento, Raios Concêntricos e Movimento

- **Fontes (`frontend/index.html` + `design-system/src/tokens/typography.ts`)**:
  - `--font-display`: `'Plus Jakarta Sans', system-ui, -apple-system, sans-serif` (`display-lg: 40px/46px`, `display-lg-mobile: 28px/34px`, `headline-lg: 24px/30px`, `headline-md: 18px/24px`, `title-sm: 15px/20px`)
  - `--font-sans`: `'Instrument Sans', system-ui, -apple-system, sans-serif` (`body-md: 14px/20px`, `body-sm: 13px/18px`, `label-lg: 13px/16px 600`, `label-sm: 11px/14px 500`)
  - `--font-mono`: `'Source Code Pro', ui-monospace, monospace` (`mono-sm: 11px/14px 500`, sempre com `font-variant-numeric: tabular-nums`)
- **Raios Concêntricos (`RADII`)**:
  - `sm: 8px`, `md: 12px`, `lg: 16px`, `popover: 22px`, `panel: 26px`, `sheet: 28px`, `mobileSheet: 32px`, `pill: 9999px`
  - Regra concêntrica: dentro de uma moldura `panel (26px)` com `padding: 8px`, o container interno usa `16px–18px` (`--radius-lg`).
- **Dimensões Espaciais (`SIZES`)**:
  - `edgeFloat: 16px`, `railWidth: 56px`, `panelWidth: 340px` (redimensionável opcionalmente entre `320px` e `460px` no desktop mantendo margem de segurança para o mapa).
- **Movimento (`MOTION`)**:
  - `stateChange`: `120ms ease-out`
  - `surfaceEnter`: `240ms cubic-bezier(0.2, 0, 0, 1)`
  - `surfaceExit`: `160ms cubic-bezier(0.3, 0, 1, 1)`

---

## 3. Simplificação do Sistema de Temas e Retrocompatibilidade

Atualmente o backend persiste `uiTheme` com `UiThemeSchema` (`presetId`, `mode: 'light' | 'dark'`, `colors`, `customized`) e o frontend usa `themeStore.ts` + `ThemeModal.tsx`.

**Estratégia sem quebra (zero migração de banco obrigatória):**

1. **Nova preferência de aparência no frontend (`ThemePreference`)**:
   - `preference: 'dark' | 'light' | 'system'` (padrão `'dark'`), resolvendo para `resolvedMode: 'dark' | 'light'` via `window.matchMedia('(prefers-color-scheme: light)')` quando `'system'`.
   - O `themeStore` escuta mudanças em `matchMedia` automaticamente quando `preference === 'system'` e atualiza `<html data-theme="dark|light">` e `<meta name="theme-color">` (`#090A0D` no escuro, `#F4F5F7` no claro).
2. **Normalização automática de contas existentes**:
   - Ao hidratar `account.uiTheme` vindo da API (`GET /api/account`), qualquer `presetId` legado (`default`, `games`, `violet`, etc.) é mapeado transparentemente para o novo tema `monochrome` Liquid Glass, respeitando o `mode` salvo (`'light'` ou `'dark'`).
   - Ao persistir de volta via `PUT /api/account/theme`, envia `{ presetId: 'monochrome', mode: resolvedMode, colors: MONOCHROME_COLORS[resolvedMode], customized: false }`, mantendo 100% de compatibilidade com o `UiThemeSchema` atual do backend sem alterar contrato HTTP nem banco de dados.
   - A preferência `'system'` é persistida localmente em `localStorage` (`voffice:ui-theme:v2`).
3. **Aposentadoria da Galeria de Temas Coloridos**:
   - `ThemeModal` deixa de ser exibido na barra inferior, no menu mobile e em `AccountModal`.
   - O usuário alterna o tema em 1 clique pelo ícone Sol/Lua (no Rail esquerdo desktop e na barra superior mobile), pelo controle inline `Claro | Escuro` no popover de Status, ou pelo controle segmentado `Claro | Escuro | Sistema` em **Minha Conta → Aparência e avisos**.

---

## 4. Mapeamento de Componentes e Mudanças de UX

| Tela Stitch (`art/stitch-rebrand/`)            | Componentes Reais no Repositório                                                                       | Principais Mudanças Estruturais / UX                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `1a` / `1b` Workspace Principal (Dark & Light) | `OfficePage`, `WorkspaceSidebar`, `SlackChatView`, `BottomBar`, `CallTiles`, `ZoomControls`            | Rail (`56px`) e Painel (`340px`) passam a ser cápsulas/folhas flutuantes (`position: fixed/absolute`, `inset: 16px`) sobre o mapa full-bleed; `SlackChatView` adota segmented control `Canais \| Mensagens` + lista compacta acima do feed com composer em cápsula; `BottomBar` vertical/remoto vira **Floating Command Cluster** horizontal no centro inferior.                                                                               |
| `2` Pessoas & Popovers em Tempo Real           | `PeoplePanel`, `BottomBar` (popovers), `DevicePopover`, `NudgeAlertPopup`, `MeetingReminderPopup`      | `PeoplePanel` com cápsula de busca, card próprio destacado e pílulas limpas (`Ir à mesa`, `Mensagem`, `Cutucar` + cooldown); remoção do hover escondido de `2,2s` substituído por **botões split (`ícone + chevron ^`)** para abrir o `DevicePopover` em 1 clique (com medidor de nível de áudio real ou indicador de atividade); pilha de alertas Liquid Glass `22px` no topo direito; popover de Status com toggle inline `Claro \| Escuro`. |
| `3` Modo Meet Expandido                        | `MeetCallView`, `CallTiles`, `CallTileCard`                                                            | Header flutuante com pílulas Liquid Glass (`Sala · N participantes`, `Chat` com badge, `Voltar ao mapa`); palco com raio `28px` e pílulas de nome em vidro; reutilização do **Floating Command Cluster** na base + toast dispensável de microfone mutado.                                                                                                                                                                                      |
| `4` Calendário de Reuniões                     | `CalendarModal`                                                                                        | Folha concêntrica `1060px` (`28px` radius, moldura Liquid Glass + interior `--bg-surface`); segmented view switcher (`Dia \| Semana \| Mês \| Próximos 30 dias`), pílula `Google Agenda conectado`, toolbar com toggle iOS de auto-status e dropdown de lembrete, grade semanal monocromática e painel lateral de detalhes com CTA `Ir para o espaço`.                                                                                         |
| `5a` Minha Conta & `5b` Servidor               | `ModalFrame`, `SettingsShell`, `AccountModal`, `ServerSettingsModal`, primitivos `shared/ui/tamagui/*` | Folha concêntrica `860px` (`28px` radius): navegação esquerda translúcida em pílulas (`col-span-4`) + cartões limpos em `--bg-surface` / `--bg-surface-elevated` à direita (`col-span-8`). Em `AccountModal`, seletor `Claro \| Escuro \| Sistema` integrado na aba Aparência e Perfil rápido. Em `ServerSettingsModal`, chips de filtro monocromáticos e tabela/linhas arejadas de membros.                                                   |
| `6a` / `6b` / `6c` Mobile PWA                  | `MobileBottomNav`, `MobileCallBar`                                                                     | Top bar flutuante minimalista (servidor à esquerda; status + Calendário + Sol/Lua à direita); Call Pill horizontal flutuante + orbe `Sair da chamada` destacado; **Tab Bar inferior destacada em cápsula Liquid Glass** (4 abas: `Mapa`, `Chat`, `Pessoas`, `Conta` com safe-area iOS); Active Call Strip fina em Liquid Glass nas abas Chat/Pessoas; Bottom Sheet `32px` concêntrico para `Seus servidores`.                                  |
| `7` Entrar / Criar Conta                       | `LoginPage`, `LocalLoginForm`, `LocalRegisterForm`, `ResetPasswordForm`, `SocialAuthButtons`           | Remoção da `CosmicArtwork` colorida; novo layout 50/50 monocromático sobre grade arquitetônica discreta; 3 pílulas Liquid Glass de recursos à esquerda; cartão concêntrico `28px` à direita com abas segmentadas `Entrar \| Criar conta`, botão Google monocromático e formulário de alto contraste (adaptável a Dark e Light).                                                                                                                |

---

## 5. Acessibilidade, Performance e Garantia de Qualidade

1. **Acessibilidade de Transparência e Contraste**:
   - Quando `document.documentElement.dataset.highContrast === 'true'` ou `@media (prefers-reduced-transparency: reduce)`, todas as superfícies `.liquid-glass*` devem fazer fallback automático para fundos sólidos de alto contraste (`--bg-surface-elevated` com borda `1.5px` nítida), removendo dependência de `backdrop-filter`.
   - Quando `dataset.reducedMotion === 'true'` ou `@media (prefers-reduced-motion: reduce)`, transições e entradas de superfície são reduzidas a `0ms`.
   - Todos os botões interativos mantêm `aria-label`, `aria-pressed` / `aria-selected`, foco visível por teclado (`:focus-visible`) e alvos táteis `>= 36px` no desktop e `>= 44px` no mobile.
2. **Performance sobre o Canvas 2D**:
   - `backdrop-filter` é limitado aos containers de cromo flutuante (não aplicado em cada linha de lista/mensagem), evitando quedas de FPS durante a movimentação do personagem no mapa.
3. **Compatibilidade com Testes e Auditorias Existentes**:
   - Preservar `aria-label`s e roles semânticos usados pelas skills `pwa-mobile-qa` (`360×800`, `390×844`) e `responsive-web-qa` (`768×1024`, `1366×768`, `1920×1080`), garantindo zero overflow horizontal, zero sobreposição entre HUD/joystick/modais e passagem limpa em `pnpm quality` e `pnpm qa:ui`.
