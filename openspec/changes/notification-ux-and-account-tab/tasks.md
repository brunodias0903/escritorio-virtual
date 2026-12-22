# Tarefas — Reposicionamento do aviso de notificações e aba Notificações em Minha Conta

## Fase 1 — Estado compartilhado e guia reutilizável

- [x] 1.1 Exportar o tipo `PushNotificationsController` em `frontend/src/features/notifications/hooks/usePushNotifications.ts` para permitir injeção do estado compartilhado sem duplicar hooks/heartbeats.
- [x] 1.2 Extrair o diálogo do guia de habilitação para `frontend/src/features/notifications/components/PushGuideModal.tsx` (com estilos e acessibilidade de foco/Escape preservados, e `z-index` compatível sobre `AccountModal`).
- [x] 1.3 Instanciar `usePushNotifications(session.token, notifyMode)` em `frontend/src/pages/office/OfficePage.tsx` e repassar a instância compartilhada para `PushSetupPrompt` e `AccountModal`.

## Fase 2 — Reposicionamento e remoção do ícone "done" no `PushSetupPrompt`

- [x] 2.1 Atualizar `frontend/src/features/notifications/components/PushSetupPrompt.tsx` para receber o controlador `push`, remover completamente o botão flutuante desabilitado com ícone `<Check />` quando `push.subscribed === true` e ocultar os elementos flutuantes quando `hidden` (modo Meet expandido) for verdadeiro.
- [x] 2.2 Ajustar `frontend/src/features/notifications/components/PushSetupPrompt.module.css` para abaixar `.prompt` e `.reopen` abaixo da câmera própria do usuário em desktop/tablet (incluindo offset quando houver tela própria compartilhada) e abaixo de `ZoomControls`/`mobileCallDock` em mobile portrait e landscape, sem sobrepor a barra inferior ou `ZoomControls`.

## Fase 3 — Nova aba `Notificações` em `AccountModal`

- [x] 3.1 Adicionar a aba `notifications` (`Notificações`, ícone `Bell`) em `frontend/src/features/auth/components/AccountModal.tsx` e renomear a aba `appearance` para `Aparência`.
- [x] 3.2 Implementar o cartão de **Notificações Push neste dispositivo** na aba `Notificações` com badge de status (`Ativadas`, `Desativadas`, `Bloqueadas`, `Indisponível`), descrições contextuais, ações `Ativar notificações` / `Desativar neste dispositivo`, feedback de sucesso/erro e abertura do `PushGuideModal`.
- [x] 3.3 Migrar o cartão de preferências de avisos do chat (`ChatNotifyMode` / `account-notify-mode`) da aba `Aparência` para a aba `Notificações`, mantendo persistência e sincronização com o Push; ao desativar Push pela conta, marcar o aviso flutuante como dispensado para evitar reabertura intrusiva.

## Fase 4 — Testes e validação visual (QA)

- [x] 4.1 Criar/atualizar testes unitários para a lógica de estado do `PushSetupPrompt` e da aba `Notificações` do `AccountModal` (`frontend/src/features/notifications/model/pushUiState.test.ts`).
- [x] 4.2 Atualizar os scripts de QA (`.agents/skills/pwa-mobile-qa` e `.agents/skills/responsive-web-qa`) para incluir a nova aba `Notificações` nas capturas do `AccountModal`.
- [x] 4.3 Executar `pnpm quality` e `pnpm qa:ui`, confirmando ausência de erros e de sobreposição entre o controle de notificações, a câmera do usuário e os controles do mapa em mobile, tablet, notebook e desktop.
