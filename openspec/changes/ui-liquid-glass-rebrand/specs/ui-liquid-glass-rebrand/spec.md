# Especificação: Rebrand Visual Liquid Glass Monocromático

## ADDED Requirements

### Requirement: Sistema de Aparência Monocromático (Claro, Escuro e Sistema)

A interface do Escritório Virtual SHALL operar exclusivamente em uma paleta monocromática de alto contraste com suporte a Modo Escuro (padrão), Modo Claro e modo Sistema (`prefers-color-scheme`), restringindo cores cromáticas apenas a microindicadores semânticos de status e ações destrutivas/mudo.

#### Scenario: Alternância rápida entre Modo Escuro e Modo Claro

- **WHEN** o usuário aciona o botão de alternância Claro/Escuro no trilho esquerdo (desktop), na barra superior (mobile) ou no popover de status
- **THEN** toda a interface MUST alternar imediatamente (`<= 120ms`) entre os tokens Dark (`#090A0D` / `#111318` / `#FFFFFF`) e Light (`#F4F5F7` / `#FFFFFF` / `#111318`)
- **AND** a escolha MUST ser persistida localmente e sincronizada de forma retrocompatível com a conta do usuário.

#### Scenario: Conta legada com tema colorido salvo

- **WHEN** um usuário com `uiTheme.presetId` legado (ex.: `'default'`, `'games'`, `'violet'`) inicia sessão
- **THEN** o sistema MUST hidratar a interface no sistema monocromático Liquid Glass preservando o `mode` (`'light'` ou `'dark'`) previamente salvo
- **AND** nenhum erro de validação de API ou quebra de contraste SHALL ocorrer.

#### Scenario: Modo Sistema acompanhando o sistema operacional

- **WHEN** o usuário seleciona `Sistema` em `Minha Conta → Aparência`
- **THEN** a interface MUST refletir `prefers-color-scheme` e atualizar automaticamente caso o tema do sistema operacional mude durante a sessão.

---

### Requirement: Regra Estrita de Camadas (Liquid Glass vs. Conteúdo)

O efeito óptico Liquid Glass (`backdrop-filter`, translucidez fosca, borda especular interna e sombra ambiente) SHALL ser aplicado exclusivamente à camada flutuante de navegação, barras de comando, popovers e molduras externas de folhas modais, enquanto áreas de leitura prolongada MUST utilizar superfícies limpas de alto contraste.

#### Scenario: Fallback de acessibilidade para alto contraste ou transparência reduzida

- **WHEN** o usuário ativa Alto Contraste nas preferências de acessibilidade (`data-high-contrast="true"`) ou o sistema informa `prefers-reduced-transparency: reduce`
- **THEN** todos os containers Liquid Glass MUST degradar automaticamente para superfícies opacas de alto contraste com borda visível
- **AND** toda a legibilidade de textos, ícones e botões SHALL ser preservada.

---

### Requirement: Shell Desktop Flutuante e Painel Lateral de Chat/Pessoas

No desktop (`>= 900px`), o mapa 2D SHALL ocupar toda a viewport, com o trilho esquerdo (`56px`) e o painel lateral recolhível (`340px`) flutuando descolados `16px` das bordas da tela em Liquid Glass, deixando a maior parte do mapa livre.

#### Scenario: Alternância entre Canais e Mensagens Diretas no painel flutuante

- **WHEN** o painel de comunicação está aberto na aba Chat
- **THEN** o painel MUST exibir um controle segmentado monocromático `Canais | Mensagens` e um botão `+` de criação rápida
- **AND** o feed de mensagens MUST permanecer dentro de uma superfície interna limpa (`--bg-surface`) com composer em cápsula na base.

#### Scenario: Interações rápidas na aba Pessoas

- **WHEN** o usuário abre a aba `Pessoas`
- **THEN** o painel MUST exibir busca em cápsula, cartão destacado do próprio usuário com atalho `Minha mesa`, e lista de colegas (online primeiro, offline esmaecido) com pílulas de ação `Ir à mesa`, `Mensagem` e `Cutucar` (exibindo contagem regressiva em `tabular-nums` durante cooldown).

---

### Requirement: Floating Command Cluster e Seleção de Dispositivos em 1 Clique

No desktop, os controles de status, mídia e ações rápidas SHALL ser organizados em um agrupamento flutuante horizontal centralizado na base do mapa (substituindo o controle remoto vertical e o hover oculto de 2,2 segundos).

#### Scenario: Seleção de dispositivo de áudio ou vídeo em 1 clique

- **WHEN** o usuário clica na seta (`chevron ^`) adjacente ao botão de Microfone, Câmera ou Áudio/Fone
- **THEN** o `DevicePopover` em Liquid Glass MUST abrir imediatamente acima do botão correspondente exibindo os dispositivos disponíveis, o item selecionado e o indicador de atividade/preview
- **AND** pressionar `Escape` ou clicar fora MUST fechar o popover sem interromper a chamada.

#### Scenario: Ações de chamada, status e atalhos no agrupamento inferior

- **WHEN** o usuário está conectado ao escritório no desktop
- **THEN** a cápsula principal MUST exibir Avatar, Nome, pílula clicável de Status (abrindo os 6 status + toggle `Claro | Escuro` + `Editar avatar e foto` + `Minha conta`) e controles de mídia (Microfone, Câmera, Áudio, Compartilhar tela)
- **AND** a cápsula adjacente MUST oferecer `Emotes`, `Minha mesa` e `Expandir Modo Meet` (quando em chamada), junto ao orbe destacado `Sair da chamada` (ou `Entrar na chamada` / `Ficar online` quando aplicável).

---

### Requirement: Alertas Contextuais em Tempo Real e Modo Meet Expandido

Notificações em tempo real (`NudgeAlertPopup`, `MeetingReminderPopup`) e a visualização expandida de vídeo (`MeetCallView`) SHALL utilizar cartões e barras Liquid Glass consistentes sem bloquear indevidamente o mapa.

#### Scenario: Cutucada ou lembrete de reunião recebido durante uso normal

- **WHEN** o usuário recebe uma cutucada ou um lembrete pré-reunião
- **THEN** um cartão Liquid Glass (`22px`) MUST aparecer na pilha superior direita com as ações contextuais (`Desbloquear mesa` / `Responder` ou `Ir para a sala` / `Calendário` / `Ignorar`)
- **AND** o usuário MUST conseguir dispensar ou acionar a ação primária em um único clique.

#### Scenario: Uso do Modo Meet Expandido

- **WHEN** o usuário expande uma chamada ativa para o Modo Meet
- **THEN** a interface MUST exibir cabeçalho flutuante Liquid Glass (`Sala · N participantes`, `Chat` com badge e `Voltar ao mapa`), palco com compartilhamento/grade em cantos `28px` e o mesmo Floating Command Cluster na base (incluindo toast dispensável caso o microfone entre mutado).

---

### Requirement: Modais Concêntricos (Calendário, Minha Conta e Servidor)

Os modais principais (`CalendarModal`, `AccountModal`, `ServerSettingsModal`) e modais utilitários SHALL compartilhar a moldura externa concêntrica em Liquid Glass (`28px`) envolvendo superfícies internas limpas e legíveis, sem perder nenhuma funcionalidade existente.

#### Scenario: Navegação no Calendário de Reuniões

- **WHEN** o usuário abre o Calendário
- **THEN** o modal (`max-width: 1060px`) MUST apresentar pílula de status do Google Agenda, controle segmentado `Dia | Semana | Mês | Próximos 30 dias`, CTA `+ Nova reunião`, toggle `Status automático: Em reunião`, seletor de antecedência do lembrete, grade monocromática e painel de detalhes com botão `Ir para o espaço`.

#### Scenario: Navegação em Minha Conta e Configurações do Servidor

- **WHEN** o usuário abre `Minha Conta` ou `Configurações do Servidor`
- **THEN** o modal (`max-width: 860px`) MUST apresentar navegação lateral translúcida em pílulas com todas as abas existentes (`Perfil`, `Segurança`, `Aparência e avisos`, `Acessibilidade`, `Privacidade (LGPD)` na conta; `Membros`, `Canais`, `Convites`, `Geral` no servidor) e cartões internos limpos de alto contraste.

---

### Requirement: Experiência Mobile / PWA Estilo iOS 27

Em viewports mobile (`<= 700px`, incluindo `360×800` e `390×844` em modo PWA standalone), a navegação SHALL usar barra superior flutuante, cápsula flutuante de chamada e Tab Bar inferior destacada em Liquid Glass com 4 abas (`Mapa`, `Chat`, `Pessoas`, `Conta`), respeitando safe areas e alvos táteis `>= 44px`.

#### Scenario: Alternar para Chat durante uma chamada ativa no Mobile

- **WHEN** o usuário está em chamada no mapa e toca na aba `Chat` ou `Pessoas`
- **THEN** a tela MUST exibir a barra fina Liquid Glass de chamada ativa (`Sala · Voltar ao mapa` + toggle rápido de microfone) no topo, preservando a Tab Bar flutuante na base sem sobrepor o composer de mensagens.

#### Scenario: Troca de servidor via Bottom Sheet no Mobile

- **WHEN** o usuário toca na pílula do servidor na barra superior mobile
- **THEN** um Bottom Sheet concêntrico Liquid Glass (`32px` no topo) com alça de arraste MUST abrir exibindo os servidores com checkmark no ativo, botão `Configurar` (quando autorizado) e CTA `+ Criar ou entrar com convite`.

---

### Requirement: Tela de Autenticação Monocromática e Invariantes do Mapa 2D

A tela de Login/Cadastro (`LoginPage`) SHALL adotar o sistema monocromático Liquid Glass em layout 50/50 responsivo, e nenhuma alteração do rebrand SHALL modificar a renderização ou a mecânica do mapa 2D e dos avatares pixel art.

#### Scenario: Acesso pela tela de Login e Cadastro

- **WHEN** um usuário não autenticado acessa o Escritório Virtual
- **THEN** a página MUST exibir o cartão concêntrico Liquid Glass com abas `Entrar | Criar conta`, opção `Continuar com Google` (quando habilitada), campos de credenciais, recuperação de senha e link `Termos de uso e Privacidade (LGPD)`, respeitando o modo Claro/Escuro ativo.

#### Scenario: Preservação integral do jogo/mapa 2D

- **WHEN** o rebrand visual é aplicado ao frontend
- **THEN** a renderização de tiles, móveis, avatares pixel art, colisão, pathfinding e zonas de chamada em `OfficeMap` SHALL permanecer funcional e visualmente preservada.
