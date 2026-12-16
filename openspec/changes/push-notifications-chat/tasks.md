# Tarefas — Push Notifications e avisos direcionados de chat

## Fase 1 — Base de Web Push no backend

- [x] 1.1 Verificar compatibilidade da biblioteca Web Push com runtime/Node atual; adicionar dependência e lockfile se necessário.
- [x] 1.2 Adicionar configuração e validação de `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT`, com estado desabilitado explícito quando não configurados.
- [x] 1.3 Criar migração de subscriptions por usuário/dispositivo, com endpoint único, chaves, timestamps e índices necessários.
- [x] 1.4 Implementar repositórios Postgres e memória para registrar, listar e remover subscriptions, incluindo remoção de endpoints expirados.
- [x] 1.5 Criar endpoints autenticados de configuração pública, registro e remoção; cobrir validação de payload e isolamento por usuário.

## Fase 2 — Integração segura ao chat

- [x] 2.1 Mapear e expor internamente os destinatários autorizados e metadados da mensagem persistida: servidor, conversa, remetente, prévia, avatar e tipo DM/grupo.
- [x] 2.2 Criar serviço de envio assíncrono que exclui remetente, aplica membership/permissões, `ChatNotifyMode` e silenciamento, e isola falhas do fluxo de chat.
- [x] 2.3 Gerar payloads compactos com formatação correta de DM/grupo, nome do servidor, limite de prévia e tratamento de avatar/personagem.
- [x] 2.4 Cobrir entrega multi-servidor, filtros de destinatários/preferências, falha do provedor, expiração `404`/`410` e deduplicação.

## Fase 3 — Service Worker e inscrição no frontend

- [x] 3.1 Atualizar `frontend/public/sw.js` para eventos `push` e `notificationclick`, incluindo apresentação, clique e roteamento seguro.
- [x] 3.2 Implementar utilitário/feature frontend para consultar suporte/estado, solicitar permissão após gesto, criar subscription e sincronizá-la com API.
- [x] 3.3 Implementar desativação por dispositivo, recuperação de inscrição existente e estados de VAPID/permissão indisponíveis.
- [x] 3.4 Criar testes unitários de subscription, permissões, payload e comportamento do Service Worker.

## Fase 4 — UX, avisos e guia

- [x] 4.1 Adicionar aviso não bloqueante com ação explícita `Ativar notificações` e confirmação do estado.
- [x] 4.2 Adicionar guia acessível em pt-BR para desktop, Android e iOS/PWA; explicar HTTPS, permissões, bloqueio prévio e limites de som/imagem.
- [x] 4.3 Implementar balões flutuantes de mensagem para conversa não visível/sidebar fechada, com servidor, remetente, prévia, avatar/fallback, abrir e dispensar.
- [x] 4.4 Integrar os balões com navegação multi-servidor, evitar duplicação com notificações nativas e respeitar preferências/silenciamentos.
- [x] 4.5 Garantir som local em primeiro plano após gesto do usuário, sem prometer som personalizado para notificações de sistema em background.

## Fase 5 — Validação e operação

- [x] 5.1 Documentar criação/armazenamento de chaves VAPID em desenvolvimento e produção, sem versionar segredo privado.
- [ ] 5.2 Adicionar testes de integração HTTP e testes UI para opt-in, bloqueio, guia, balão, contexto do servidor e clique em notificação. Cobertura atual inclui API HTTP, permissão, payload e Service Worker; falta automatizar os fluxos de UI de opt-in/guia/balão.
- [x] 5.3 Executar `pnpm quality` e `pnpm qa:ui`; corrigir erros encontrados.
- [x] 5.4 Registrar checklist de teste manual em HTTPS/dispositivos reais para entrega Push, abertura do PWA, áudio e renderização de imagem, pois esses recursos dependem do navegador/SO. Ver `manual-test.md`.
