# Proposta: Rebrand Visual — Liquid Glass Monocromático (iOS 27 + UX Gather Town)

## Why

A interface atual do **Escritório Virtual** (excluindo o mapa 2D e os personagens em pixel art) cresceu organicamente com múltiplos presets de cores saturadas (`default`, `games`, `fantasy`, `scifi`, `violet`, `emerald`, etc.), uma barra lateral colada à borda em estilo pesado, e controles de chamada em formato de "controle remoto vertical" com gestos escondidos (hover de 2,2 segundos para trocar microfone/câmera/áudio).

Esse acúmulo cria ruído visual sobre o escritório 2D, aumenta a carga cognitiva para novos usuários e fragmenta a consistência entre desktop, modais e PWA mobile.

O rebrand visual — prototipado integralmente no Google Stitch em `art/stitch-rebrand/` — unifica toda a camada de interface sob uma estética **profissional, leve, monocromática (Modo Escuro e Modo Claro)** e inspirada em dois referenciais complementares:

1. **Apple iOS 27 Liquid Glass**: cápsulas e folhas flutuantes descoladas das bordas (`16px`), translucidez fosca multicamada, borda especular luminosa e raios concêntricos aplicados **exclusivamente ao cromo flutuante**, preservando superfícies limpas de alto contraste para leitura.
2. **Ergonomia Gather Town**: arquitetura _map-first_ (> 70% da viewport dedicada ao escritório no desktop), barra de comando horizontal intuitiva na base do mapa com seleção de dispositivos em 1 clique (`chevron ^`), e descoberta progressiva de ações secundárias.

## What Changes

1. **Design System Monocromático (Claro, Escuro e Sistema) + Liquid Glass**:
   - Substituição da galeria de 11 presets coloridos e seletores de cor customizada por um sistema **95% monocromático** de alto contraste com suporte nativo a **Modo Escuro (padrão)**, **Modo Claro** e **Seguir Sistema (`prefers-color-scheme`)**.
   - Cores semânticas restritas exclusivamente a microindicadores funcionais: `status-online` (`#10B981`), `status-busy` / sair da chamada (`#EF4444`), `status-break` (`#F59E0B`) e `status-meeting` (`#8B5CF6`).
   - Nova tipografia do sistema: **Plus Jakarta Sans** (display/títulos), **Instrument Sans** (corpo/menus/rótulos) e **Source Code Pro** (contadores, horários e badges com `tabular-nums`), mantendo ícones Lucide de traço `1.5px`.
   - Novos tokens de elevação óptica Liquid Glass, raios concêntricos (`8px`, `12px`, `16px`, `22px`, `26px`, `28px`, `32px`, `9999px`) e transições rápidas (`120ms` / `240ms` / `160ms`).
   - Remoção do fluxo de `ThemeModal` (galeria de temas coloridos) da navegação principal, substituído por alternância rápida Claro/Escuro (no rail, popover de status e barra mobile) e seletor `Claro | Escuro | Sistema` em **Minha Conta**.

2. **Shell Desktop Flutuante (Rail + Painel de Chat e Pessoas)**:
   - **Trilho Esquerdo Flutuante (`56px`, cápsula `9999px`)**: descolado `16px` das bordas esquerda/topo/base em Liquid Glass, contendo ícones monocromáticos dos servidores (com badge `@menções`/não lidas), `+` criar/entrar, Chat, Pessoas (badge online), Calendário (ponto de reunião ativa), Melhorias (quando permitido), alternador Claro/Escuro, recolher painel, avatar do usuário com dot de status e sair.
   - **Painel Lateral Flutuante (`340px`, raio `26px`)**: moldura externa Liquid Glass envolvendo uma superfície interna limpa e legível (`bg-surface`).
     - **Aba Chat (`SlackChatView`)**: cabeçalho com nome do servidor, botão circular de Configurações do Servidor e recolher; controle segmentado monocromático `Canais | Mensagens` + botão `+`; lista compacta de canais acima do feed agrupado (mantendo suporte a threads, reações, menções `@`, indicador digitando e composer em cápsula flutuante).
     - **Aba Pessoas (`PeoplePanel`)**: cabeçalho com pílula `N online`, campo de busca em cápsula, cartão destacado do usuário atual com atalho `Minha mesa` e lista arejada de colegas (online primeiro, offline esmaecido) com pílulas limpas `Ir à mesa`, `Mensagem` e `Cutucar` (com cooldown em `tabular-nums`).

3. **HUD Flutuante de Chamada e Popovers em Tempo Real**:
   - **Pílula Superior Central + Strip de Câmeras (`CallTiles`)**: pílula Liquid Glass com nome da sala/zona e contagem de participantes + faixa horizontal de miniaturas arredondadas (`16px`) com anel monocromático luminoso de quem está falando.
   - **Floating Command Cluster (substituindo `BottomBar` vertical/hover 2,2s)**:
     - Cápsula principal Liquid Glass: Avatar + Nome + pílula de status (`● Online ▾`) + divisória + botões split de mídia (Microfone, Câmera, Áudio/Fone com botão principal + `chevron ^` clicável em 1 toque para abrir o `DevicePopover`) + Compartilhar tela.
     - Cápsula adjacente destacada: Emotes, `Minha mesa`, Expandir Modo Meet.
     - Orbe destacado em vidro vermelho sutil (`liquid-glass-danger`): `Sair da chamada` (ou pílula `Entrar na chamada` / `Ficar online` conforme estado).
   - **Cápsula Vertical Direita (`ZoomControls`)**: `+`, `-`, divisória e `?` (Ajuda/Feedback) flutuando a `16px` do canto inferior direito.
   - **Popovers e Alertas Liquid Glass (`22px`)**: pilha no canto superior direito para Cutucada (`NudgeAlertPopup`) e Lembrete de Reunião (`MeetingReminderPopup`); popover de Status + alternador inline `Modo: Claro / Escuro` + atalhos `Editar avatar e foto` e `Minha conta`; `DevicePopover` com lista de dispositivos e medidor de nível de áudio monocromático.

4. **Modo Chamada Expandido (`MeetCallView`)**:
   - Barra superior flutuante Liquid Glass (`Sala · N participantes` à esquerda; pílulas `Chat` com badge e `Voltar ao mapa` à direita).
   - Palco limpo com apresentação fixada (`28px` radius) e coluna lateral de tiles de vídeo com pílulas de nome em Liquid Glass.
   - Mesma barra de comando inferior (`Floating Command Cluster`) + toast dispensável de microfone mutado acima da barra.

5. **Folhas Modais Concêntricas (`28px` Liquid Glass Frame + Interior Limpo)**:
   - **Calendário de Reuniões (`CalendarModal`)**: folha `1060px` com header limpo, selo `Google Agenda conectado`, controle segmentado `Dia | Semana | Mês | Próximos 30 dias`, CTA `+ Nova reunião`, toolbar de período + switch iOS `Status automático: Em reunião` + dropdown de lembrete, grade semanal monocromática e painel de detalhes com botão `Ir para o espaço`.
   - **Minha Conta (`AccountModal`)** e **Configurações do Servidor (`ServerSettingsModal`)**: shell padronizado em 2 colunas (`860px`, navegação lateral translúcida em pílulas + cartões agrupados de alto contraste à direita), preservando integralmente todas as abas e fluxos atuais (`Perfil`, `Segurança`/MFA, `Aparência e avisos`, `Acessibilidade`, `Privacidade LGPD`; `Membros`, `Canais`, `Convites`, `Geral`).
   - **Demais modais utilitários** (`CreateServerModal`, `HelpFeedbackModal`, `AccessibilityModal`, `LegalModal`, `MfaSetupModal`, `DeskEditor`, `AvatarEditor`, `PantryExitPrompt`, `SessionDisplacedModal`, `WelcomeGuide`, `ConfirmDialog`): alinhados aos novos tokens monocromáticos e moldura concêntrica via `ModalFrame` e `SettingsShell`.

6. **Experiência Mobile / PWA Estilo iOS 27 (`390×844` / `360×800`)**:
   - **Mapa + HUD**: barra superior flutuante (pílula do servidor à esquerda; pílula de status + Calendário + alternador Claro/Escuro à direita), cápsula horizontal de chamada + orbe `Sair da chamada`, e **Tab Bar flutuante destacada** de 4 abas (`Mapa`, `Chat`, `Pessoas`, `Conta`) em Liquid Glass.
   - **Chat e Pessoas Mobile**: cabeçalho flutuante, barra fina Liquid Glass de chamada ativa (`Sala · Voltar ao mapa` + toggle rápido de microfone), pílulas horizontais de canais/DMs, feed limpo em superfície `bg-surface` e composer em cápsula acima da Tab Bar.
   - **Bottom Sheet "Seus Servidores"**: folha inferior concêntrica (`32px` no topo) com alça de arraste, botão `Configurar`, linhas neutras com checkmark e CTA `+ Criar ou entrar com convite`.

7. **Tela de Autenticação (`LoginPage`)**:
   - Layout 50/50 monocromático sobre grade arquitetônica sutil (sem arte cósmica/neon), com marca minimalista, headline acolhedora e 3 pílulas Liquid Glass à esquerda, e cartão concêntrico (`28px`) à direita com abas `Entrar | Criar conta`, `Continuar com Google`, formulário limpo, recuperação de senha e link `Termos de uso e Privacidade (LGPD)`.

## Out of Scope

- **Mapa 2D, salas, móveis, física de colisão, pathfinding e sprites/avatares pixel art** (`OfficeMap`, `MapLayer`, `PixelAvatar`, `DeskArt`, `officeWorld.ts`): **não** sofrem redesenho visual nem mudança de gameplay — o canvas real do escritório permanece intacto sob os novos menus flutuantes.
- **Regras de negócio de backend, protocolo WebSocket, mídia LiveKit, Google Agenda OAuth e permissões**: permanecem inalterados (inclusive `UiThemeSchema` no backend permanece retrocompatível para contas antigas).
- **Novas funcionalidades de produto não existentes**: este rebrand transforma UI/UX e arquitetura visual dos menus existentes, sem adicionar novas APIs ou novas entidades de domínio.

## Impact

- **Design System (`design-system/`)**:
  - Atualização de `tokens/foundations.ts`, `tokens/typography.ts`, `tokens/motion.ts`, `themes/presets.ts`, `themes/resolveTheme.ts`, `web/applyCssVariables.ts` e `tamagui.config.ts` para suportar nativamente o sistema **Liquid Glass Monocromático** (`dark` | `light` | `system`) com variáveis CSS dedicadas para vidro, borda especular e sombras.
- **Frontend (`frontend/`)**:
  - Atualização de `index.html` (Google Fonts: `Plus Jakarta Sans`, `Instrument Sans`, `Source Code Pro` e `theme-color` dinâmico), `app/styles/tokens.css`, `app/styles/global.css` e `features/theme/themeStore.ts`.
  - Refatoração visual/UX dos componentes de shell e overlay (`OfficePage`, `WorkspaceSidebar`, `SlackChatView`, `PeoplePanel`, `BottomBar`, `DevicePopover`, `CallTiles`, `MeetCallView`, `ZoomControls`, `NudgeAlertPopup`, `MeetingReminderPopup`, `MobileBottomNav`, `MobileCallBar`).
  - Atualização das folhas modais e primitivas Tamagui (`ModalFrame`, `SettingsShell`, `ActionButton`, `IconButton`, `SurfaceCard`, `TextField`, `SelectField`, `ToggleSwitch`, `CalendarModal`, `AccountModal`, `ServerSettingsModal`, `LoginPage` e modais utilitários).
  - Garantia de acessibilidade (`data-high-contrast="true"`, `data-reduced-motion="true"`, `prefers-reduced-transparency: reduce`) e atualização de testes unitários e auditorias Playwright (`pnpm quality` e `pnpm qa:ui`).
