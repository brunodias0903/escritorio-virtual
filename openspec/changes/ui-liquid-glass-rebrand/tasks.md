# Tarefas Priorizadas — Rebrand Visual Liquid Glass Monocromático

> Ordem recomendada de execução: **Design System & Tema Monocromático** → **Shell Desktop & Chat/Pessoas** → **Floating Command Cluster, Popovers & Modo Meet** → **Modais Concêntricos** → **Mobile PWA & Login** → **Testes, Acessibilidade e QA UI**.

## Fase 1 — Design System, Tipografia e Tema Monocromático (Claro / Escuro / Sistema)

- [x] 1.1 Atualizar `frontend/index.html` para carregar **Plus Jakarta Sans**, **Instrument Sans** e **Source Code Pro**, além de sincronizar `<meta name="theme-color">` com Dark (`#090A0D`) e Light (`#F4F5F7`).
- [x] 1.2 Atualizar fundações em `design-system/src/tokens/` (`foundations.ts`, `typography.ts`, `motion.ts`): novos raios concêntricos (`8/12/16/22/26/28/32/9999`), espaçamentos (`edgeFloat: 16`, `railWidth: 56`, `panelWidth: 340`), escalas tipográficas e durações (`120ms`, `240ms`, `160ms`).
- [x] 1.3 Reescrever o resolvedor monocromático em `design-system/src/themes/resolveTheme.ts` e `design-system/src/web/applyCssVariables.ts` (e sincronizar `frontend/src/app/styles/tokens.css` e `global.css`) com tokens Dark/Light completos, variáveis `--glass-*` (blur, borda especular, sombra) e classes/utilitários de fallback para `data-high-contrast="true"`, `prefers-reduced-transparency` e `data-reduced-motion="true"`.
- [x] 1.4 Refatorar `frontend/src/features/theme/themeStore.ts` para gerenciar `preference: 'dark' | 'light' | 'system'` com listener de `prefers-color-scheme`, aplicando `data-theme="dark|light"` em `<html>` e mantendo hidratação/persistência 100% retrocompatível com `UiThemeSchema` no backend.
- [x] 1.5 Atualizar primitivos Tamagui (`frontend/src/shared/ui/tamagui/*` e `design-system/src/tamagui.config.ts`) — `ModalFrame`, `SettingsShell`, `ActionButton`, `IconButton`, `SurfaceCard`, `TextField`, `SelectField`, `ToggleSwitch`, `StatusBadge`, `ConfirmDialog` — para a linguagem monocromática concêntrica Liquid Glass.

## Fase 2 — Shell Desktop Flutuante, Chat e Pessoas

- [x] 2.1 Redesenhar `OfficePage.module.css` e `OfficePage.tsx` para mapa 2D full-bleed (`100vw × 100vh`) com margens flutuantes de `16px` e ajuste limpo de banners/notificações sobre o canvas.
- [x] 2.2 Reconstruir `WorkspaceSidebar.tsx` e `WorkspaceSidebar.module.css` no padrão **Rail Flutuante (`56px`, cápsula)** + **Painel Lateral Flutuante (`340px`, raio `26px`)**, incluindo ícones monocromáticos de servidores, alternador rápido Claro/Escuro (Sol/Lua) e suporte responsivo a tablet/compacto.
- [x] 2.3 Reestilizar `SlackChatView`, `MessageRow` e `Composer` com controle segmentado monocromático `Canais | Mensagens`, lista compacta de canais, feed em superfície interna limpa (`--bg-surface`), pílulas de reação/thread e composer em cápsula flutuante.
- [x] 2.4 Reestilizar `PeoplePanel` com cápsula de busca, card destacado do próprio usuário (`Minha mesa`), badges de cargo monocromáticos limpos e pílulas de ação (`Ir à mesa`, `Mensagem`, `Cutucar` com cooldown `tabular-nums`).

## Fase 3 — Floating Command Cluster, Popovers em Tempo Real e Modo Meet

- [x] 3.1 Reconstruir `BottomBar.tsx` e `BottomBar.module.css` no padrão **Floating Command Cluster** horizontal centralizado (cápsula principal com Avatar/Nome/Status + botões split de mídia com `chevron ^` clicável em 1 toque + cápsula adjacente `Emotes / Minha mesa / Modo Meet` + orbe `Sair da chamada` / estado `Ficar online`), removendo o controle remoto vertical e o hover oculto de `2,2s`.
- [x] 3.2 Atualizar `DevicePopover` para o estilo Liquid Glass (`22px`) acionado pelo `chevron ^` (mantendo preview de câmera, lista de dispositivos com checkmark e medidor de nível de áudio monocromático) e atualizar o popover de Status com toggle inline `Modo: Claro | Escuro` (removendo link para `ThemeModal`).
- [x] 3.3 Reestilizar `CallTiles` (pílula superior central da sala + faixa de miniaturas `16px` com anel monocromático de fala) e `ZoomControls` (cápsula vertical flutuante `+ / - / ?` no canto inferior direito).
- [x] 3.4 Reestilizar `NudgeAlertPopup` e `MeetingReminderPopup` como pilha de cartões Liquid Glass (`22px`) no canto superior direito com CTAs primários monocromáticos.
- [x] 3.5 Reestilizar `MeetCallView` (cabeçalho flutuante Liquid Glass, palco `28px`, pílulas de nome em vidro, toast dispensável de microfone mutado e integração visual com o Floating Command Cluster).

## Fase 4 — Folhas Modais Concêntricas

- [x] 4.1 Reestilizar `CalendarModal` na folha concêntrica `1060px` (`28px` radius Liquid Glass + grade semanal/diária/mensal monocromática limpa, toggle iOS de auto-status, dropdown de lembrete e painel lateral de detalhes com CTA `Ir para o espaço`).
- [x] 4.2 Reestilizar `AccountModal` na folha 2 colunas (`860px`), substituindo o botão da galeria de temas pelo controle segmentado monocromático `Aparência: Claro | Escuro | Sistema` e mantendo todas as 5 abas (`Perfil`, `Segurança`, `Aparência e avisos`, `Acessibilidade`, `Privacidade LGPD`).
- [x] 4.3 Reestilizar `ServerSettingsModal` e suas 4 abas (`Membros`, `Canais`, `Convites`, `Geral`) no mesmo shell `860px` com busca em cápsula, chips de filtro monocromáticos e linhas arejadas.
- [x] 4.4 Alinhar modais secundários e popups contextuais (`CreateServerModal`, `HelpFeedbackModal`, `AccessibilityModal`, `LegalModal`, `MfaSetupModal`, `DeskEditor`, `AvatarEditor`, `DeskBalloon`, `ReservedSpaceBalloon`, `PantryExitPrompt`, `SessionDisplacedModal`, `WelcomeGuide`) aos novos tokens monocromáticos e remover referências órfãs a `ThemeModal`.

## Fase 5 — Experiência Mobile / PWA e Tela de Login

- [x] 5.1 Reconstruir `MobileBottomNav` no estilo iOS 27 Liquid Glass: barra superior flutuante (pílula servidor + status + Calendário + Sol/Lua), **Tab Bar inferior destacada em cápsula** (4 abas com safe-area), Active Call Strip fina nas abas Chat/Pessoas e Bottom Sheet `32px` concêntrico `Seus servidores`.
- [x] 5.2 Reconstruir `MobileCallBar` com cápsula horizontal flutuante + orbe `Sair da chamada` destacado (e suporte limpo a joystick, toasts e `DevicePopover` sem sobreposição em `360×800` e `390×844`).
- [x] 5.3 Reconstruir `LoginPage` (`LocalLoginForm`, `LocalRegisterForm`, `ResetPasswordForm`, `SocialAuthButtons`) no layout 50/50 monocromático (Dark/Light) com grade arquitetônica discreta, 3 pílulas Liquid Glass e cartão concêntrico `28px`.

## Fase 6 — Testes, Acessibilidade e Auditoria Completa de UI

- [x] 6.1 Atualizar e expandir testes unitários afetados (`designSystem.test.ts`, `themeStore.test.ts`, testes de componentes e acessibilidade), garantindo cobertura >= 80%.
- [x] 6.2 Executar `pnpm quality` (`format:check`, `lint`, `typecheck`, `test:coverage`, `build`) e corrigir qualquer aviso ou regressão.
- [x] 6.3 Executar auditoria completa `pnpm qa:ui` (Mobile `360×800` / `390×844` + Tablet `768×1024` + Notebook `1366×768` + Desktop `1920×1080`) em Dark Mode e Light Mode, ajustando qualquer colisão ou contraste apontado.
