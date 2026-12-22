# Design Técnico: Reposicionamento do aviso de notificações e aba Notificações em Minha Conta

## 1. Diagnóstico de layout e causa raiz

### 1.1 Sobreposição na borda direita

Hoje o `PushSetupPrompt` posiciona seus elementos fixos na borda direita com:

- `.prompt`: `top: max(86px, calc(env(safe-area-inset-top) + 76px)); right: max(16px, env(safe-area-inset-right));`
- `.reopen`: `top: max(90px, calc(env(safe-area-inset-top) + 80px)); right: max(16px, env(safe-area-inset-right));`

Por outro lado, os demais elementos fixos na lateral direita ocupam:

| Viewport / Estado                          | Elemento                                     | Faixa vertical aproximada |
| ------------------------------------------ | -------------------------------------------- | ------------------------- |
| Desktop / Tablet (`> 820px`), em chamada   | `CallTiles` `.selfTopRight` (botão + câmera) | `14px` até `~198px`       |
| Desktop / Tablet (`> 820px`), tela própria | `.selfTopRight` (+ prévia de tela 16:9)      | `14px` até `~319px`       |
| Desktop / Tablet (`> 820px`)               | `ZoomControls` (inferior direito)            | `bottom: 16px` (`~125px`) |
| Mobile portrait (`<= 820px`), sem chamada  | `mapTopBar` + `ZoomControls`                 | `10px` até `~183px`       |
| Mobile portrait (`<= 820px`), em chamada   | `mapTopBar` + `mobileCallDock` + `Zoom`      | `10px` até `~227px`       |
| Mobile landscape (`max-height: 540px`)     | `ZoomControls` horizontal                    | `10px` até `~52px`        |

Como `86px–90px` cai diretamente no meio da câmera própria (`58px–198px`) em desktop/tablet e no meio de `ZoomControls`/`mobileCallDock` em mobile, o ícone e o aviso ficam em cima da câmera do usuário.

### 1.2 Ícone "done" redundante e estado duplicado

- Em `PushSetupPrompt.tsx`, o terceiro ramo do ternário renderiza um `<IconButton icon={<Check />} disabled />` quando `push.subscribed === true`, ocupando espaço permanente na tela mesmo após a configuração concluída.
- O hook `usePushNotifications` hoje é instanciado apenas dentro de `PushSetupPrompt`. Para permitir ativar e desativar Push dentro de `AccountModal` mantendo sincronia instantânea com o mapa (e evitando duplicar o `setInterval` de 25s de `updatePresence`), o estado precisa ser compartilhado.

## 2. Arquitetura proposta

### 2.1 Compartilhamento do estado de Push (`usePushNotifications`)

1. Exportar o tipo de retorno `PushNotificationsController` em `frontend/src/features/notifications/hooks/usePushNotifications.ts`.
2. Instanciar `usePushNotifications(session.token, notifyMode)` uma única vez em `OfficePage.tsx`.
3. Passar a instância `push` como prop para:
   - `PushSetupPrompt` (junto com metadados de layout como `hidden` quando `effectiveMeetExpanded` estiver ativo e `hasSelfScreenShare` / `inCall` se necessário para offset adicional);
   - `AccountModal` (para exibir status, ativar, desativar e abrir o guia na aba `Notificações`).
4. Extrair o modal do guia de configuração para um componente reutilizável `PushGuideModal.tsx` em `frontend/src/features/notifications/components/`, consumido tanto por `PushSetupPrompt` quanto pela aba `Notificações` de `AccountModal`.

### 2.2 Novo posicionamento de `PushSetupPrompt`

Para ficar claramente abaixo da câmera do usuário sem colidir com `ZoomControls` nem sair da viewport:

- **Desktop / Tablet (`> 820px`)**:
  - Posicionamento padrão mais baixo: `top: max(216px, calc(env(safe-area-inset-top) + 216px))` e `right: max(16px, env(safe-area-inset-right))`.
  - Motivo: fica `~18px` abaixo do fim do quadro padrão da câmera própria (`198px`) e, em notebooks `1366×768`, ainda deixa mais de `400px` livres acima dos `ZoomControls` (`bottom: 16px`, altura `~125px`).
  - Quando o usuário também estiver compartilhando a própria tela no mapa (`hasSelfScreenShare = true`), aplicar classe modificadora (ex.: `.belowSelfShare`) com `top: min(336px, calc(100dvh - 180px))` (para o botão `.reopen`) e `max-height` seguro com scroll interno caso necessário no `.prompt`, evitando sobreposição tanto com a tela compartilhada quanto com os `ZoomControls`.
- **Mobile portrait (`<= 820px`)**:
  - Posicionar abaixo dos `ZoomControls` e da barra de câmeras:
    - Sem chamada: `top: max(198px, calc(env(safe-area-inset-top) + 190px))`, `right: max(12px, env(safe-area-inset-right))`.
    - Em chamada (`.belowMobileCall`): `top: max(242px, calc(env(safe-area-inset-top) + 234px))`, `right: max(12px, env(safe-area-inset-right))`.
  - No `360×800` e `390×844`, isso posiciona o ícone/aviso abaixo do `ZoomControls` (`183px` ou `227px`) e muito acima do `MobileCallBar` / `Joystick` / `MobileBottomNav` (base da tela).
- **Mobile landscape (`orientation: landscape` e `max-height: 540px`)**:
  - `top: max(64px, calc(env(safe-area-inset-top) + 60px))`, abaixo do `ZoomControls` horizontal (`10px..52px`) e acima do `Joystick`.
- **Modo Meet expandido (`effectiveMeetExpanded = true`)**:
  - Não renderizar o ícone `.reopen` nem o cartão `.prompt` sobre a tela expandida de chamada (o acesso às configurações permanece disponível via **Minha Conta → Notificações**).

### 2.3 Comportamento após aceitar ou desativar notificações

- Quando `push.subscribed === true`:
  - `PushSetupPrompt` **não renderiza** o cartão `.prompt` nem o botão `.reopen` com ícone `<Check />`.
  - Se o guia não estiver aberto, o componente não renderiza nenhum elemento flutuante sobre o mapa.
- Quando `push.subscribed === false`:
  - Se `!dismissed`: renderiza o cartão `.prompt` (com botão de fechar que grava `DISMISSED_KEY`).
  - Se `dismissed`: renderiza o botão compacto `.reopen` (`BellOff` / sino) na nova posição rebaixada.
- Quando o usuário **desativa** explicitamente as notificações dentro de **Minha Conta → Notificações**:
  - Chamar `push.disable()` e gravar `DISMISSED_KEY = '1'` para não reabrir abruptamente o cartão inteiro sobre o mapa assim que o usuário fechar o modal; apenas o ícone discreto rebaixado (ou a própria aba em Minha Conta) permanece disponível para reativar quando quiser.

### 2.4 Nova aba `Notificações` em `AccountModal`

- Atualizar o union `Tab` em `AccountModal.tsx`:
  `type Tab = 'profile' | 'security' | 'appearance' | 'notifications' | 'accessibility' | 'privacy';`
- Navegação lateral (`navItems` no `SettingsShell`):
  1. `Perfil` (`User`)
  2. `Segurança` (`ShieldCheck`)
  3. `Aparência` (`Palette`) — contém `Aparência` (`Claro | Escuro | Sistema`) e `Idioma`
  4. `Notificações` (`Bell`) — nova aba dedicada
  5. `Acessibilidade` (`Accessibility`)
  6. `Privacidade (LGPD)` (`Lock`)
- Conteúdo da aba **Notificações** (seguindo o padrão visual de `SurfaceCard`, `StatusBadge`, `ActionButton`, `SelectField` e `SettingsShell` em Liquid Glass monocromático):
  1. **Card "Notificações Push neste dispositivo"**:
     - Cabeçalho com ícone `Bell` / `BellOff`, título e `StatusBadge`:
       - `push.subscribed`: tom `success` — `Ativadas`
       - `push.permission === 'denied'`: tom `danger` (ou `warning`) — `Bloqueadas`
       - `push.permission === 'unsupported'` ou `push.config?.enabled === false`: tom `neutral` — `Indisponível`
       - Caso contrário: tom `neutral` — `Desativadas`
     - Texto explicativo adaptado a cada estado (incluindo aviso claro sobre bloqueio no navegador, exigência de HTTPS/PWA ou VAPID não configurado).
     - Botões de ação:
       - Se `push.subscribed`: `ActionButton` (`variant="secondary"`, `size="sm"`) **Desativar neste dispositivo** (desabilitado enquanto `push.busy`, exibe `Desativando…`).
       - Se `!push.subscribed`: `ActionButton` (`variant="primary"`, `size="sm"`) **Ativar notificações** (desabilitado se `push.busy`, `unsupported`, `denied` ou servidor sem Push; exibe `Ativando…`).
       - Botão secundário **Como habilitar** / **Guia de configuração** que abre `PushGuideModal`.
     - Feedback imediato via banner de `saved`/`error` do `AccountModal` ao ativar, desativar ou encontrar erro/permissão negada.
  2. **Card "Avisos do chat e alertas sonoros"** (migrado de `appearance`):
     - Mantém exatamente o `SelectField` `id="account-notify-mode"` ligado ao `useNotificationPrefsStore` (`CHAT_NOTIFY_MODES`), atualizando automaticamente a preferência local e sincronizando com a subscription Push ativa via `usePushNotifications`.

## 3. Considerações de acessibilidade e compatibilidade

- O `PushGuideModal` compartilhado preserva foco inicial, foco circular (`Tab` / `Shift+Tab`), fechamento por `Escape` e clique no backdrop, e `z-index` acima do `ModalFrame` do `AccountModal` quando aberto a partir de dentro de Minha Conta.
- Alvos táteis no mobile permanecem `>= 44px` no botão flutuante/ações do modal.
- `AccountModal` mantém a largura concêntrica `maxWidth={860}` e navegação horizontal rolável/adaptada no mobile (`SettingsShell` já trata `isMobile`).
- Atualizar os scripts de auditoria visual (`mobile-audit.mjs` / `desktop-audit.mjs`, se aplicável) para também visitar a nova aba `Notificações` sem quebrar seletores existentes.

## 4. Validação planejada

- Testes unitários (Vitest + Testing Library):
  - `PushSetupPrompt`: não renderiza ícone `<Check />` nem cartão quando `subscribed === true`; renderiza `.prompt` / `.reopen` quando `subscribed === false`; respeita `hidden` (modo Meet).
  - `AccountModal`: exibe aba `Notificações`; permite acionar `Ativar notificações`, `Desativar neste dispositivo`, abrir o guia e alterar `ChatNotifyMode`; aba `Aparência` preserva tema e idioma.
- Qualidade e UI QA:
  - `pnpm quality`
  - `pnpm qa:ui` validando ausência de sobreposição em `360×800`, `390×844`, `768×1024`, `1366×768` e `1920×1080`.
