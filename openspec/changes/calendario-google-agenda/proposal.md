# Proposta: Calendário em Tempo Real, Status "Em reunião" e Vínculo com Google Agenda

## Why

Equipes usando o **Escritório Virtual** precisam coordenar reuniões nas salas e mesas compartilhadas do mapa (Sala de reunião e mesas 1:1 / 4 lugares nos dois andares) sem conflito de horário, visualizar quem está ocupado em reunião em tempo real e enxergar sua agenda do Google Agenda/Google Meet no mesmo lugar.

Hoje não há calendário nativo no sistema, nem reserva de salas/mesas, nem indicador de status `"Em reunião"`, tampouco integração com o Google Agenda.

## What Changes

1. **Calendário completo em tempo real por servidor**:
   - Nova aba/modal de **Calendário** acessível pela `WorkspaceSidebar` (desktop/tablet) e pela navegação mobile (`MobileBottomNav`), com visualizações **Dia**, **Semana**, **Mês** e lista de **Próximas reuniões**.
   - Criação, edição, visualização de detalhes e cancelamento de reuniões escopadas por `serverId`, com participantes do servidor, horário de início/fim, descrição e botão rápido **"Ir até a sala/mesa"** no mapa.
   - Atualização em tempo real para todos os membros conectados no mesmo servidor via WebSocket (`calendarChanged`), com payloads leves e controle de carga para proteger a estabilidade do servidor.

2. **Disponibilidade e reserva de salas e mesas do escritório**:
   - Catálogo automático dos **12 espaços reserváveis** definidos em `maps.ts` (todos os `areas` onde `!area.desk`):
     - **Recepção (`lobby`)**: `Sala de reunião` (privada), `Mesa 1:1 Norte`, `Mesa 1:1 Canto NE`, `Mesa 1:1 Sul`, `Mesa 4 Lugares Oeste`, `Mesa 4 Lugares Sudeste`.
     - **Andar 2 (`andar-2`)**: `Mesa 1:1 Norte`, `Mesa 1:1 Canto NE`, `Mesa 1:1 Sul`, `Mesa 4 Lugares Sudoeste`, `Mesa 4 Lugares Leste`, `Mesa 4 Lugares Sudeste`.
   - Ao escolher data e horário no formulário de criação/edição, o sistema consulta a disponibilidade em tempo real e exibe claramente quais espaços estão **disponíveis** e quais já estão **reservados** (mostrando o conflito).
   - **Regra de bloqueio de conflito**: o sistema **impede** a criação/edição apenas quando já existir uma reunião **criada dentro do sistema** com sobreposição de horário na **mesma sala/mesa** (`serverId + map + areaId`). Reuniões importadas do Google Agenda/Meet (ou reuniões do sistema sem sala vinculada) **nunca bloqueiam** a criação de reuniões nem reservas de mesas.

3. **Novo status `"Em reunião"` (`meeting`)**:
   - Adição de `meeting` (`"Em reunião"`) ao `StatusSchema` em `appearance.ts` e `people.ts`, com cor e ícone próprios na barra inferior, lista de pessoas, cartão de perfil e marcador no mapa.
   - **Importante**: diferente de `busy`/`coffee`/`lunch`, o status `meeting` **não** desconecta o usuário das chamadas LiveKit do mapa (pois ele pode estar participando da reunião dentro da própria sala/mesa do escritório).
   - **Sincronização automática opcional** (habilitada por padrão, com opção de alternar manualmente ou desativar): quando uma reunião em que o usuário é organizador ou participante entra em andamento, o status muda automaticamente para `"Em reunião"` e retorna ao status anterior (ex.: `"Disponível"`) quando ela termina — exceto se o usuário tiver definido manualmente `busy`, `coffee`, `lunch` ou `away`, ou alterado o status manualmente durante a reunião.

4. **Lembrete configurável pré-reunião e redirecionamento automático do personagem**:
   - Lembrete estilo Google Meet exibido antes do início da reunião (padrão **10 minutos antes**, configurável pelo usuário para **10, 5, 3 ou 1 minuto antes**, ou desativado).
   - Popup interativo informando quanto tempo falta, o título e o local da reunião, permitindo escolher entre **enviar o personagem automaticamente sozinho até a sala/mesa reservada** (inclusive atravessando de andar pelo mapa), abrir o link do Google Meet (quando vier do Google Agenda) ou **Ignorar** o lembrete.

5. **Vínculo com Google Agenda (OAuth 2.0 + sincronização segura)**:
   - Fluxo OAuth 2.0 por usuário (conectar/desconectar conta Google no calendário ou em Minha Conta), pronto para funcionar assim que `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` e `GOOGLE_REDIRECT_URI` forem configurados no ambiente.
   - Sem essas variáveis configuradas, o calendário nativo continua 100% funcional e a opção do Google exibe mensagem clara de configuração pendente (sem quebrar o servidor nem a UI).
   - **Leitura**: sincroniza os eventos do Google Agenda do usuário (incluindo eventos com link do Google Meet) e os exibe no calendário junto aos eventos do servidor com identificação visual clara (`Google Agenda`), **sem** bloquear salas/mesas do sistema.
   - **Escrita opcional**: ao criar/editar/cancelar uma reunião no Escritório Virtual com o Google Agenda conectado, o organizador pode optar por espelhar o evento no seu Google Agenda (sem criar link de chamada Google Meet nesta primeira etapa).
   - **Isolamento de falhas**: tokens criptografados em repouso (AES-256-GCM), timeout curto nas chamadas à Google API, cache com TTL e tratamento resiliente de erros para que instabilidades/cotas do Google nunca derrubem o servidor.

## Out of Scope (Próximas Fases)

- **Geração automática de link do Google Meet** ao criar eventos pelo sistema (`conferenceDataVersion=1` / `hangoutsMeet`) — deixada para uma segunda entrega, aproveitando a base OAuth construída aqui.
- **Link público de convidado efêmero (LiveKit Guest Link)** para usuários externos participarem da chamada na sala do Escritório Virtual sem precisar criar conta ou entrar no servidor.
- **Ponte simultânea de áudio/vídeo entre LiveKit e Google Meet** — descartada por inviabilidade de API pública aberta do Google Meet.
- **Recorrência complexa (RRULE editando ocorrências individuais)** na criação nativa (eventos recorrentes vindos do Google Agenda já vêm expandidos com `singleEvents=true`).

## Impact

- **Backend**:
  - Nova migração SQL `backend/migrations/030_calendar_and_google.sql` (`calendar_events`, `calendar_event_attendees`, `google_calendar_connections`, `google_calendar_events_cache`).
  - Novo módulo `backend/src/modules/calendar/` (repositórios `postgres` e `memory`, `calendar.service.ts`, `google-calendar.client.ts`, `calendar.http.ts`, criptografia de tokens).
  - Extensão de `env.ts` com variáveis opcionais `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `GOOGLE_TOKEN_ENCRYPTION_KEY`.
  - Extensão do domínio compartilhado (`appearance.ts`, `people.ts`, `maps.ts`, `calendar.ts`, `protocol.ts`) e broadcast `calendarChanged` no `Cluster`/`WsGateway`.
- **Frontend**:
  - Sincronização do domínio compartilhado (`frontend/src/shared/domain/`).
  - Nova feature `frontend/src/features/calendar/` (API, store Zustand, visualização Dia/Semana/Mês, seletor de sala/mesa com disponibilidade em tempo real, modal de criação/edição/detalhes, card de vínculo com Google Agenda e hook de auto-status `"Em reunião"`).
  - Atualização dos seletores e indicadores de status (`BottomBar`, `MobileCallBar`, `PeoplePanel`, `OfficeMap`, `AccountModal`) para suportar `"Em reunião"`.
  - Entrada de navegação do Calendário em `WorkspaceSidebar` e `MobileBottomNav`.
