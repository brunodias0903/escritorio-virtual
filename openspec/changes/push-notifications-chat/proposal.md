# Proposta: Push Notifications e avisos direcionados de chat

## Why

O PWA atualmente registra um Service Worker e exibe notificações locais apenas quando a página ainda está ativa para processar eventos em tempo real. Isso não entrega mensagens quando o usuário fecha o app/navegador, não identifica de forma consistente o servidor de origem e oferece pouco contexto para distinguir conversas privadas de grupos.

A experiência também precisa tornar a ativação compreensível: pedir permissão somente após uma ação explícita, explicar como habilitar notificações no navegador e oferecer avisos flutuantes dentro do app quando o chat relevante não está visível.

## What Changes

1. **Web Push real para PWA e navegador**:
   - Implementar inscrição Push API por usuário e dispositivo, persistida no backend, usando chaves VAPID configuradas por ambiente.
   - Enviar notificações para assinaturas ativas dos destinatários autorizados quando uma nova mensagem de chat for persistida; respeitar permissões do servidor, preferências de notificação e exclusão do próprio remetente.
   - Remover assinaturas expiradas/inválidas e permitir que o usuário habilite/desabilite notificações por dispositivo.
   - Manter fallback gracioso: sem VAPID, Push API, HTTPS ou permissão, o chat segue funcionando e a interface informa o estado sem quebrar a sessão.

2. **Notificações contextualizadas e multi-servidor**:
   - Mensagem direta: título com o nome do remetente e descrição com a mensagem.
   - Grupo/canal: título com o nome do grupo/canal e descrição no formato `Nome do remetente: mensagem`.
   - Identificar sempre o servidor de origem, tanto na notificação nativa quanto nos avisos flutuantes, inclusive quando a pessoa participa de vários servidores.
   - No celular, usar a foto de perfil do remetente como imagem da notificação; sem foto, usar o avatar/personagem correspondente. Manter um ícone/badge de app apropriado e fallback quando o navegador não aceitar imagem personalizada.
   - Aplicar prévia segura e limitada da mensagem, respeitando o modo de notificações do chat e evitando exibir conteúdo de mensagens silenciadas.

3. **Avisos flutuantes no app**:
   - Quando a janela do app estiver visível e a conversa correspondente não estiver aberta/visível — incluindo a sidebar fechada — apresentar um balão flutuante acessível com remetente, prévia, conversa e servidor.
   - Permitir abrir a conversa/servidor a partir do balão e dispensá-lo; evitar duplicar o balão e a notificação nativa para o mesmo evento em primeiro plano.
   - Continuar usando som de mensagem/menção enquanto o app está aberto, respeitando preferências e controles do navegador.

4. **Pedido de permissão e guia de ativação**:
   - Exibir aviso claro, não bloqueante, com botão explícito para habilitar notificações. Solicitar a permissão nativa somente após o clique do usuário.
   - Após permissão concedida, criar/atualizar a assinatura Push e confirmar o estado. Se o usuário bloqueou a permissão, explicar como reabilitá-la nas configurações do navegador/SO.
   - Disponibilizar guia curto em português para desktop e mobile, incluindo instalação do PWA no iOS quando necessária, HTTPS, permissões do navegador e limitações específicas da plataforma.

5. **Som e limites da plataforma**:
   - Tocar o som configurado no app quando ele estiver aberto e puder reproduzir áudio, com desbloqueio após gesto do usuário e respeitando preferências de notificação.
   - Em notificações entregues pelo sistema com o app em segundo plano/fechado, usar o som padrão controlado pelo navegador/SO. A Web Notifications API não permite definir de forma portável um arquivo de som próprio; não prometer som personalizado nesses estados.

## Out of Scope

- Entrega de mensagens do chat por SMS, e-mail ou serviços externos de push.
- Prometer execução de áudio personalizado em notificações do sistema quando a página estiver suspensa/fechada.
- Substituir as preferências existentes de contagem, menções e mensagens por um novo sistema incompatível.
- Garantir imagem rica em plataformas/navegadores que ignoram `icon`/`image` de notificações; nesses casos deve haver fallback visual.

## Impact

- **Backend**: novo módulo de assinaturas push e endpoints autenticados; persistência por usuário/dispositivo; configuração VAPID; integração assíncrona e resiliente com o fluxo de mensagens de chat; testes de autorização, entrega e limpeza de endpoints expirados.
- **Frontend**: gestão de subscription e permissão, registro/uso do Service Worker, payload contextual, balões flutuantes, guia de ativação e controles de notificação.
- **PWA**: tratamento do evento `push` e clique em notificação, foco/abertura da conversa e navegação ao servidor correto.
- **Segurança e privacidade**: validar associação entre assinatura e usuário autenticado, autorização de servidor/canal, payload mínimo, opt-in explícito e respeito às preferências de notificação existentes.
- **Configuração operacional**: documentar geração e configuração de `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT`, além do uso obrigatório de HTTPS em produção.
