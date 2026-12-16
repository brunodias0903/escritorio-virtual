# Design Técnico: Push Notifications e avisos direcionados de chat

## 1. Objetivos e garantias

- Entregar mensagens por Web Push mesmo se a aplicação não estiver aberta, em navegadores que suportam Push API e com permissão concedida.
- Manter o WebSocket como mecanismo em tempo real quando a sessão está ativa; Push é complementar e não fonte de verdade do chat.
- Não emitir notificações para o remetente, para membros sem acesso ao canal, nem quando o modo de notificação do usuário exclui aquele tipo de mensagem.
- Incluir servidor e conversa no payload para manter contexto em ambiente multi-servidor.
- Degradar sem falha quando push não estiver configurado ou não for suportado.

## 2. Fluxo proposto

### 2.1 Inscrição e remoção

1. O frontend consulta o estado de suporte/permissão e a chave pública VAPID por endpoint autenticado ou configuração pública.
2. Após clique em **Ativar notificações**, solicita permissão no navegador, aguarda o Service Worker ativo e chama `pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })`.
3. Envia o objeto de subscription ao backend autenticado. O backend valida formato e limites, associa a assinatura ao usuário da sessão e a persiste sem aceitar `userId` arbitrário informado pelo cliente.
4. Ao desativar, o frontend chama `unsubscribe()` e solicita ao backend remover aquela assinatura. Limpeza de endpoints que retornem `404`/`410` ocorre automaticamente.
5. Uma falha de push não deve atrasar nem reverter a persistência/broadcast da mensagem.

### 2.2 Envio de mensagem

1. O fluxo existente valida e persiste a mensagem, resolve servidor, canal/conversa e lista de destinatários autorizados.
2. Após persistência bem-sucedida, agenda o envio assíncrono às assinaturas dos destinatários, excluindo remetente e conversas/mensagens não notificáveis de acordo com `ChatNotifyMode`.
3. O payload inclui identificador da mensagem, `serverId`/nome do servidor, `channelId`, tipo/nome da conversa, nome do remetente, prévia limitada e segura, e URL/representação de avatar apropriada. Não incluir tokens, conteúdo não autorizado ou dados desnecessários.
4. O Service Worker recebe `push`, constrói a notificação nativa com `tag`/`renotify` apropriados e guarda os dados mínimos para o evento de clique.
5. Em `notificationclick`, fecha a notificação e foca uma janela existente ou abre o app; encaminha uma intenção segura para selecionar servidor e conversa. A rota valida que o usuário continua autenticado e autorizado antes de navegar.

### 2.3 Apresentação em primeiro plano

- Ao receber mensagem por WebSocket, o frontend determina se a conversa está efetivamente visível (aba/janela, sidebar, aba Chat e conversa ativa).
- Se não estiver visível, mostra balão flutuante com remetente, conteúdo, conversa e servidor; oferece ações de abrir e dispensar.
- Se a página estiver visível, não emite também uma notificação do sistema para a mesma mensagem. Se a página estiver oculta ou congelada, o envio ocorre pelo backend Push; o cliente não depende de evento JS em background.
- O som local segue o modo de notificação, usa a rotina de desbloqueio já existente e não toca para mensagens ignoradas pelas preferências.

## 3. Formatação e imagem

| Contexto    | Título              | Descrição                                                                                   |
| ----------- | ------------------- | ------------------------------------------------------------------------------------------- |
| DM          | Nome do remetente   | Prévia da mensagem; incluir servidor de forma claramente identificável                      |
| Grupo/canal | Nome do grupo/canal | `Nome do remetente: prévia da mensagem`; incluir servidor de forma claramente identificável |

- A identificação do servidor precisa ser visível em todas as plataformas: preferir campo `subtitle`/texto auxiliar quando suportado e incluir `Servidor: <nome>` no corpo quando não houver campo consistente. O balão do navegador sempre apresenta o servidor explicitamente.
- No mobile, usar foto de perfil como `icon`/`image` se suportado. Sem foto, usar avatar do personagem gerado a partir da aparência do remetente. Não usar imagem remota não confiável sem validar origem/protocolo; aplicar fallback para ícone do app/personagem padrão.
- Truncar prévias para limite seguro de payload e remover marcação/controles, preservando texto simples.

## 4. Persistência, API e configuração

- Criar tabela de subscriptions com identificador, `user_id`, endpoint único, chaves `p256dh`/`auth`, dispositivo opcional, timestamps e metadados mínimos. Índices para `user_id` e unicidade do endpoint.
- Endpoints autenticados para ler configuração/estado, registrar subscription e remover subscription. Operações sempre limitadas às assinaturas do usuário autenticado.
- Configurar VAPID via `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT`; a chave pública pode ser exposta para inscrição. Sem par configurado, endpoints retornam estado desabilitado de modo explícito e o restante do app permanece funcional.
- Usar biblioteca Web Push mantida e suportada pelo runtime do backend; verificar dependências e lockfile antes da implementação. Configurar timeout, limite de concorrência e tratamento de falha/endpoint expirado.
- Seguir os padrões existentes de módulos HTTP, autenticação, repositórios Postgres/memória, migrações e injeção de dependências.

## 5. Service Worker e compatibilidade

- Implementar `push` e `notificationclick` no `frontend/public/sw.js`; manter ciclo de vida atual e clique focando janela existente quando possível.
- A notificação nativa usa o comportamento sonoro padrão da plataforma. A API não oferece reprodução cross-browser de som próprio em background; áudio customizado permanece exclusivo do app aberto e sujeito a gesto/permissão do dispositivo.
- Em iOS/iPadOS, orientar instalação na Tela de Início e compatibilidade mínima exigida pelo sistema para Web Push; em desktop/mobile, exigir HTTPS (localhost permitido para desenvolvimento).
- Estados da UX: não suportado, permissão pendente, concedida/inscrita, bloqueada, subscription ausente/expirada e VAPID indisponível.

## 6. Privacidade e segurança

- Opt-in explícito por dispositivo; nunca solicitar permissão automaticamente ao carregar a página.
- Validar origem/autenticação da subscription e limitar payloads/tamanho de texto.
- O destinatário e a autorização de canal são decididos pelo backend usando membership/permissões, não pelo payload do cliente.
- Respeitar política de notificações silenciadas e `ChatNotifyMode`; oferecer controle para remover a inscrição deste dispositivo.
- Ao clicar, tratar o payload como não confiável e revalidar a sessão/servidor/canal antes de abrir o conteúdo.

## 7. Validação

- Testes unitários de formatação de payload, filtro de destinatários/modos, fallback de ícone e estados de permissão/subscription.
- Testes backend de autenticação/autorização, persistência de subscription, falha/expiração de endpoint e isolamento multi-servidor.
- Testes de Service Worker e UI para opt-in, guia, balão flutuante, clique e ausência de duplicação em foreground.
- Executar `pnpm quality` e `pnpm qa:ui`; complementar com teste de navegador real/dispositivo para Push, pois Playwright não reproduz fielmente a entrega do sistema operacional.
