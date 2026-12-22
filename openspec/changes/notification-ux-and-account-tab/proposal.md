# Proposta: Reposicionamento do aviso de notificações e aba Notificações em Minha Conta

## Why

O fluxo atual de configuração de Web Push (`PushSetupPrompt`) apresenta três atritos de usabilidade na interface do **Escritório Virtual**:

1. **Sobreposição com a câmera do usuário**: o botão flutuante `.reopen` (`top: max(90px, ...)`) e o cartão `.prompt` (`top: max(86px, ...)`) ficam ancorados na borda direita exatamente sobre a área ocupada pela câmera própria do usuário durante chamadas (`.selfTopRight`, que vai de `14px` a `~198px` no desktop/tablet), além de conflitar com a pilha de `ZoomControls` e a tira de câmeras no mobile.
2. **Ícone permanente de "done" (`Check`) após ativação**: quando o usuário já aceitou e ativou as notificações neste dispositivo (`push.subscribed === true`), o componente mantém um `IconButton` desabilitado com ícone de confirmação (`Check`) flutuando permanentemente sobre o mapa sem nenhuma ação útil.
3. **Ausência de gestão de notificações Push em Minha Conta**: o hook `usePushNotifications` já implementa `enable` e `disable`, mas o modal **Minha Conta (`AccountModal`)** não oferece uma aba dedicada de **Notificações** onde o usuário possa consultar o status da permissão/inscrição neste dispositivo, ativar ou desativar o Push, consultar o guia de habilitação e ajustar as preferências de avisos de chat no mesmo lugar.

## What Changes

1. **Reposicionamento vertical do ícone e do cartão flutuante de notificações (`PushSetupPrompt`)**:
   - Abaixar o posicionamento vertical de `.reopen` e `.prompt` na lateral direita para que fiquem claramente abaixo da câmera do usuário (`.selfTopRight`) em desktop/tablet e sem sobreposição com os controles de zoom (`ZoomControls`) nem com a tira de câmeras no mobile.
   - Respeitar o modo de chamada expandido (`MeetCallView`), ocultando o gatilho flutuante enquanto a visualização expandida estiver ativa para não cobrir o cabeçalho ou quadros da chamada.

2. **Remoção do ícone flutuante de "done" quando notificações já estiverem aceitas**:
   - Quando `push.subscribed === true`, não renderizar o botão desabilitado com ícone `<Check />` nem o cartão flutuante sobre o mapa.
   - Manter o aviso/ícone discreto de reabertura apenas enquanto o dispositivo ainda não estiver inscrito (`!push.subscribed`).

3. **Nova aba `Notificações` no menu `Minha Conta` (`AccountModal`)**:
   - Adicionar a aba dedicada **Notificações** (`id: 'notifications'`, ícone de sino) na navegação lateral de `AccountModal`.
   - Consolidar nessa aba:
     - **Notificações Push neste dispositivo**: indicador de estado (`Ativadas`, `Pendente`, `Bloqueadas`, `Indisponível`), explicação clara conforme o estado, botão para **Ativar notificações** (quando não inscrito e disponível) ou **Desativar neste dispositivo** (quando inscrito), e acesso ao **Guia de configuração** (Computador, Android, iPhone/iPad, HTTPS e comportamento de som).
     - **Preferências de avisos do chat (`ChatNotifyMode`)**: migrar o seletor existente (`Todas`, `Menções e DMs`, `Apenas DMs`, `Apenas menções`, `Silenciado`) da aba `Aparência e avisos` para a nova aba **Notificações**, renomeando a aba anterior para **Aparência**.
   - Compartilhar uma única instância de estado do `usePushNotifications` entre `OfficePage`, `PushSetupPrompt` e `AccountModal` para que ativar ou desativar em qualquer ponto reflita imediatamente em toda a interface, sem duplicar requisições ou heartbeats de presença.

## Out of Scope

- Alterações no protocolo de backend Web Push, endpoints `/api/push/*`, geração de chaves VAPID ou lógica do Service Worker (`frontend/public/sw.js`).
- Alterações nos balões flutuantes de novas mensagens de chat (`ChatMessageToastStack`) ou nos popovers de lembrete/cutucada (`MeetingReminderPopup`, `NudgeAlertPopup`).
- Gerenciamento remoto de assinaturas de outros dispositivos do mesmo usuário (desativar em Minha Conta atua apenas sobre o dispositivo atual).

## Impact

- **Frontend — Notificações (`frontend/src/features/notifications/`)**:
  - Extração/compartilhamento do controlador `usePushNotifications` (via elevação em `OfficePage` ou contexto dedicado) e do modal do guia de configuração (`PushGuideModal`) para reuso entre `PushSetupPrompt` e `AccountModal`.
  - Atualização de `PushSetupPrompt.tsx` e `PushSetupPrompt.module.css` para abaixar o posicionamento, remover o estado flutuante de ícone `Check` quando `subscribed === true` e respeitar estados de chamada/tela cheia.
- **Frontend — Conta (`frontend/src/features/auth/components/AccountModal.tsx`)**:
  - Inclusão da aba `notifications` (`Notificações`) em `AccountModal`, renomeação da aba `appearance` para `Aparência` e integração dos controles de Push e `ChatNotifyMode`.
- **Frontend — Página do Escritório (`frontend/src/pages/office/OfficePage.tsx`)**:
  - Elevação de `usePushNotifications(session.token, notifyMode)` para compartilhar o mesmo estado entre `PushSetupPrompt` e `AccountModal`, passando flags de layout (`inCall`, `hasSelfScreenShare`, `hiddenInMeet`) quando necessário.
- **Testes e QA**:
  - Testes unitários de UI para `PushSetupPrompt` e `AccountModal` (aba `Notificações`), além da validação completa via `pnpm quality` e `pnpm qa:ui` (Mobile, Tablet, Notebook e Desktop).
