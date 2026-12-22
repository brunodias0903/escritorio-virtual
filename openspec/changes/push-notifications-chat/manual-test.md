# Checklist manual — Web Push em navegador e dispositivo real

A entrega de Push e a reprodução de som em background dependem do navegador e do sistema operacional. Playwright valida a interface, mas não substitui estas verificações.

## Preparação

- [ ] Servir o app por HTTPS com as três variáveis VAPID configuradas no backend.
- [ ] Confirmar que `/api/push/config` retorna `enabled: true` e apenas a chave pública.
- [ ] Criar duas contas de teste, entrar em um servidor compartilhado e manter acesso aos canais usados no teste.
- [ ] Fazer o teste em uma janela normal e, quando aplicável, no PWA instalado.

## Permissão e inscrição

- [ ] Confirmar que abrir/recarregar o app não abre o pedido nativo de permissão.
- [ ] Dispensar e reabrir o aviso; confirmar que a permissão só é pedida após tocar em **Ativar notificações**.
- [ ] Permitir notificações, confirmar o estado ativado e recarregar para verificar recuperação da inscrição existente.
- [ ] Bloquear a permissão, confirmar que o app não repete o pedido e que o guia explica como liberá-la nas configurações do navegador/SO.
- [ ] Desativar a inscrição deste dispositivo e confirmar que notificações deixam de chegar.

## Mensagem, contexto e filtros

- [ ] Com o app fechado ou em background, enviar uma DM: título com nome do remetente, prévia e servidor identificados.
- [ ] Enviar mensagem em canal/grupo: título com nome da conversa e corpo `Remetente: mensagem`, com servidor identificado.
- [ ] Testar conta sem acesso ao canal, remetente, menção, DM e cada modo de notificação; confirmar que só os destinatários e modos permitidos recebem Push.
- [ ] Confirmar foto de perfil reduzida no dispositivo; remover a foto e conferir fallback para o personagem.
- [ ] Tocar na notificação com o PWA encerrado e aberto; confirmar que abre o servidor e conversa corretos e que conteúdo restrito exige sessão/autorização válida.

## Primeiro plano e áudio

- [ ] Com o app visível e a conversa fora da tela/sidebar fechada, confirmar balão com remetente, conversa e servidor; abrir e dispensar.
- [ ] Com a conversa ativa e visível, confirmar ausência de balão duplicado.
- [ ] Testar o som local após interação explícita; em background, confirmar que o comportamento é o padrão do navegador/SO, sem expectativa de som customizado.

## Plataformas

- [ ] Desktop: testar ao menos Chromium e Safari/Firefox se fizerem parte das plataformas suportadas.
- [ ] Android: testar navegador e PWA instalado; revisar permissões do site e do app.
- [ ] iPhone/iPad: adicionar à Tela de Início, abrir o PWA instalado e conceder a permissão; Push não deve ser anunciado para uma aba comum quando a plataforma não o suportar.
