# Especificação: Push Notifications e avisos direcionados de chat

## ADDED Requirements

### Requirement: Inscrição Push segura por usuário e dispositivo

O sistema SHALL permitir que um usuário autenticado registre e remova subscriptions Web Push por dispositivo, associando-as exclusivamente à identidade validada da sessão. O sistema SHALL usar VAPID configurado no servidor e SHALL continuar operando sem Push configurado ou suportado.

#### Scenario: Usuário aceita notificações

- **WHEN** o usuário clica explicitamente em `Ativar notificações` e concede a permissão do navegador
- **THEN** o cliente MUST registrar o Service Worker ativo, criar uma subscription Push com a chave pública VAPID e enviá-la ao backend autenticado
- **AND** o backend MUST associá-la ao usuário da sessão, sem confiar em identificador de usuário enviado no corpo
- **AND** a interface MUST confirmar que este dispositivo está inscrito.

#### Scenario: Usuário desativa notificações neste dispositivo

- **WHEN** o usuário desativa notificações nas preferências
- **THEN** o cliente MUST remover a subscription local e solicitar a remoção correspondente no backend
- **AND** outras subscriptions do mesmo usuário em seus demais dispositivos SHALL permanecer ativas.

#### Scenario: Push indisponível

- **WHEN** o navegador não suporta Push API, a permissão está bloqueada, o contexto não é seguro ou VAPID não está configurado
- **THEN** o chat MUST continuar funcional
- **AND** a interface MUST explicar o estado e oferecer instruções/alternativas sem repetir uma solicitação de permissão impossível.

### Requirement: Entrega de Push para mensagens autorizadas

Após persistir uma mensagem, o backend SHALL tentar enviar Web Push aos demais destinatários autorizados e inscritos, respeitando membership, preferências de notificação, conversas silenciadas e exclusão do remetente. Falhas de Push MUST NOT impedir persistência ou entrega normal via WebSocket.

#### Scenario: Mensagem chega com app fechado

- **WHEN** uma mensagem elegível é persistida e o destinatário possui subscription ativa
- **THEN** o backend MUST enviar um payload pequeno ao endpoint daquele destinatário
- **AND** MUST excluir o remetente, usuários sem acesso ao canal e destinatários cuja preferência não contempla a mensagem
- **AND** falha ou timeout de Push MUST NOT reverter ou atrasar de forma bloqueante a mensagem já persistida.

#### Scenario: Subscription expirada

- **WHEN** o provedor Push informa que uma subscription não é mais válida (`404` ou `410`)
- **THEN** o backend MUST remover a subscription inválida e MUST continuar processando as demais subscriptions.

#### Scenario: Isolamento entre servidores

- **WHEN** um usuário está em mais de um servidor e uma mensagem ocorre em apenas um deles
- **THEN** somente destinatários autorizados daquele servidor/canal MUST receber o aviso
- **AND** a notificação MUST identificar o servidor de origem sem usar o servidor atualmente selecionado pelo destinatário como fonte do contexto.

### Requirement: Conteúdo contextual e imagem do remetente

Notificações de mensagem SHALL identificar conversa, remetente e servidor de origem, aplicando formatos distintos para DM e grupo/canal. Em dispositivos móveis, o sistema MUST preferir a foto de perfil do remetente e MUST usar o avatar/personagem do remetente como fallback quando não houver foto, sujeito ao suporte do navegador.

#### Scenario: Mensagem direta

- **WHEN** o destinatário recebe uma mensagem privada
- **THEN** o título MUST exibir o nome do remetente
- **AND** a descrição MUST exibir uma prévia da mensagem e identificar explicitamente o servidor de origem.

#### Scenario: Mensagem em grupo ou canal

- **WHEN** o destinatário recebe uma mensagem de grupo/canal
- **THEN** o título MUST exibir o nome do grupo/canal
- **AND** a descrição MUST seguir o formato `Nome do remetente: mensagem` e identificar explicitamente o servidor de origem.

#### Scenario: Avatar em dispositivo móvel

- **WHEN** uma notificação de mensagem é exibida em dispositivo móvel e o navegador aceita ícone/imagem personalizados
- **THEN** o sistema MUST usar a foto de perfil do remetente quando disponível
- **AND** na ausência de foto MUST usar o avatar do personagem correspondente
- **AND** se a plataforma ignorar a imagem personalizada MUST exibir o ícone de app/personagem de fallback sem impedir a notificação.

#### Scenario: Prévia segura

- **WHEN** o texto de uma mensagem é colocado em uma notificação
- **THEN** o sistema MUST remover marcação/controles, limitar o tamanho da prévia e nunca incluir segredos, tokens ou conteúdo de canais não autorizados.

### Requirement: Notificações nativas no Service Worker

O Service Worker SHALL apresentar notificações recebidas por Web Push mesmo quando a aplicação não estiver aberta, e SHALL abrir/focar o app na conversa e servidor informados no clique, revalidando autenticação e autorização antes de navegar.

#### Scenario: Push recebido em background

- **WHEN** o Service Worker recebe um evento `push` válido
- **THEN** MUST apresentar uma notificação nativa com título, descrição, servidor e imagem/fallback do payload
- **AND** MUST guardar dados mínimos para rotear o clique, sem tratar o payload como confiável.

#### Scenario: Clique em notificação

- **WHEN** o usuário clica em uma notificação de chat
- **THEN** o Service Worker MUST fechar a notificação e focar uma janela existente ou abrir o app
- **AND** o cliente MUST selecionar o servidor/conversa de origem somente após confirmar sessão e acesso atuais.

#### Scenario: Som em segundo plano

- **WHEN** uma notificação é exibida pelo navegador/SO com a aplicação suspensa ou fechada
- **THEN** o sistema MUST usar o comportamento sonoro padrão da plataforma
- **AND** MUST NOT prometer ou tentar tocar um arquivo de som personalizado fora de uma página ativa, pois a Web Notifications API não oferece suporte portátil para isso.

### Requirement: Balões de chat no navegador em primeiro plano

Quando a janela do app estiver visível e a conversa notificável não estiver efetivamente aberta/visível, a interface SHALL mostrar um balão flutuante acessível com contexto suficiente para identificar a mensagem, incluindo servidor. O app MUST evitar duplicação entre balão e notificação nativa para a mesma mensagem em primeiro plano.

#### Scenario: Sidebar fechada ou outra conversa ativa

- **WHEN** uma mensagem elegível chega pelo WebSocket e a sidebar está fechada ou a conversa de destino não está aberta/visível
- **THEN** a interface MUST exibir um balão flutuante com nome do remetente, prévia, conversa e servidor
- **AND** MUST oferecer ação para abrir a conversa e ação para dispensar o balão.

#### Scenario: Conversa visível

- **WHEN** a conversa de destino está aberta e visível para o usuário
- **THEN** o sistema MUST atualizar o chat e contadores sem mostrar balão redundante nem notificação nativa duplicada.

#### Scenario: Som enquanto o app está aberto

- **WHEN** uma mensagem elegível chega enquanto o app está aberto
- **THEN** o app MUST reproduzir o som local apropriado após desbloqueio por gesto do usuário, respeitando modo de notificação, silenciamento e preferências do sistema
- **AND** MUST NOT tocar sons para mensagens filtradas pelas preferências.

### Requirement: Opt-in e guia de ativação

O sistema SHALL oferecer uma explicação clara e um botão explícito para habilitar notificações. A permissão nativa MUST ser solicitada somente em resposta à ação do usuário. O guia SHALL explicar os passos necessários por tipo de dispositivo/navegador e as limitações conhecidas.

#### Scenario: Aviso de ativação

- **WHEN** o usuário ainda não habilitou notificações e Push está disponível
- **THEN** a interface MUST exibir um aviso não bloqueante com botão `Ativar notificações` e acesso ao guia
- **AND** MUST chamar o prompt de permissão somente após o clique no botão.

#### Scenario: Permissão bloqueada

- **WHEN** o usuário já bloqueou notificações no navegador/SO
- **THEN** a interface MUST explicar que o app não pode reabrir o prompt automaticamente
- **AND** MUST apresentar passos para permitir notificações nas configurações do navegador/SO.

#### Scenario: Guia mobile/PWA

- **WHEN** o usuário abre o guia em mobile
- **THEN** MUST encontrar instruções para habilitar notificações no navegador e instalar o PWA na Tela de Início quando exigido pela plataforma
- **AND** MUST ser informado de que HTTPS é necessário fora de localhost e de que disponibilidade de imagem/som depende do navegador/SO.
