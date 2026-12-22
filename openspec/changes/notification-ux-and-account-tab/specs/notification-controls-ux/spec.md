# Especificação: Controles de notificação no mapa e em Minha Conta

## MODIFIED Requirements

### Requirement: Opt-in e guia de ativação

O sistema SHALL oferecer uma explicação clara e um botão explícito para habilitar notificações sem obstruir a câmera própria do usuário durante chamadas nem outros controles essenciais do mapa. A permissão nativa MUST ser solicitada somente em resposta à ação do usuário. Após a ativação bem-sucedida neste dispositivo, o sistema MUST ocultar o indicador flutuante sobre o mapa em vez de manter um ícone permanente de conclusão.

#### Scenario: Posicionamento abaixo da câmera do usuário em desktop e tablet

- **WHEN** o usuário ainda não ativou notificações e visualiza o mapa em desktop ou tablet (inclusive durante uma chamada ativa com sua câmera exibida no canto superior direito)
- **THEN** o ícone compacto ou o cartão flutuante de ativação de notificações MUST ser posicionado mais abaixo na lateral direita, fora da área ocupada pelo quadro da câmera do usuário e sem sobrepor os controles de zoom.

#### Scenario: Posicionamento sem colisão em dispositivos móveis

- **WHEN** o usuário ainda não ativou notificações e visualiza o mapa em viewport mobile (com ou sem chamada ativa)
- **THEN** o ícone compacto ou o cartão flutuante de ativação MUST ser posicionado abaixo da barra superior, da tira de câmeras e dos controles de zoom, sem obstruir os controles inferiores de navegação ou chamada.

#### Scenario: Ocultação no modo chamada expandido

- **WHEN** o usuário expande a chamada para o modo tela cheia estilo Meet (`MeetCallView`)
- **THEN** o aviso e o ícone flutuante de configuração de notificações MUST permanecer ocultos enquanto o modo expandido estiver ativo.

#### Scenario: Remoção do ícone flutuante de conclusão após aceitar notificações

- **WHEN** o usuário já aceitou e ativou as notificações Push neste dispositivo (`subscribed === true`)
- **THEN** a interface MUST NOT exibir o botão/ícone flutuante de conclusão ("done" / checkmark) nem o cartão de convite de ativação sobre o mapa
- **AND** o gerenciamento das notificações deste dispositivo MUST permanecer acessível em `Minha Conta → Notificações`.

## ADDED Requirements

### Requirement: Aba Notificações em Minha Conta

O modal **Minha Conta (`AccountModal`)** SHALL disponibilizar uma aba dedicada chamada **Notificações** para consultar o estado das notificações Push neste dispositivo, ativá-las ou desativá-las, acessar o guia de configuração e ajustar as preferências de avisos do chat (`ChatNotifyMode`).

#### Scenario: Navegação para a aba Notificações em Minha Conta

- **WHEN** o usuário abre `Minha Conta`
- **THEN** a navegação lateral MUST apresentar a aba `Notificações` ao lado das demais abas (`Perfil`, `Segurança`, `Aparência`, `Notificações`, `Acessibilidade`, `Privacidade (LGPD)`)
- **AND** ao selecionar `Notificações`, o painel MUST exibir o estado atual do Web Push neste dispositivo e o seletor de modo de avisos do chat (`Todas`, `Menções e DMs`, `Apenas DMs`, `Apenas menções`, `Silenciado`).

#### Scenario: Ativar notificações Push pela aba Notificações

- **WHEN** o usuário abre `Minha Conta → Notificações` com o dispositivo ainda não inscrito e clica em `Ativar notificações`
- **THEN** o sistema MUST solicitar permissão (se necessário), criar/salvar a subscription Push e atualizar o estado na aba para `Ativadas`
- **AND** o aviso/ícone flutuante no mapa MUST desaparecer imediatamente por compartilhar o mesmo estado de inscrição.

#### Scenario: Desativar notificações Push pela aba Notificações

- **WHEN** o usuário abre `Minha Conta → Notificações` com notificações ativas e clica em `Desativar neste dispositivo`
- **THEN** o sistema MUST cancelar a subscription local e removê-la do backend para este dispositivo sem afetar outros dispositivos do usuário
- **AND** o estado na aba MUST atualizar para `Desativadas` com feedback claro
- **AND** o cartão flutuante no mapa MUST NOT reabrir automaticamente de forma intrusiva após o usuário optar por desativar.

#### Scenario: Estados de permissão bloqueada ou Push indisponível na aba Notificações

- **WHEN** o navegador bloqueou notificações (`denied`), não oferece suporte a Push/HTTPS (`unsupported`) ou o servidor não tem VAPID configurado
- **THEN** a aba `Notificações` MUST informar claramente o motivo do estado atual
- **AND** MUST desabilitar a ação impossível sem quebrar o restante das configurações da conta
- **AND** MUST oferecer acesso ao guia de configuração em português (Computador, Android e iPhone/iPad).

#### Scenario: Preferências de avisos do chat preservadas na aba Notificações

- **WHEN** o usuário altera o modo de notificações do chat em `Minha Conta → Notificações`
- **THEN** a nova preferência MUST ser persistida em `useNotificationPrefsStore` e sincronizada com a subscription Push ativa deste dispositivo
- **AND** a aba `Aparência` MUST continuar apresentando os controles de tema (`Claro | Escuro | Sistema`) e idioma.
