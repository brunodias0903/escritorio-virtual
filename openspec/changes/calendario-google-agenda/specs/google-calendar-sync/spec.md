# Spec: Vínculo com Google Agenda

## ADDED Requirements

### Requirement: Per-user Google Calendar OAuth 2.0 connection

The system SHALL allow each authenticated user to connect and disconnect their Google Calendar via OAuth 2.0 when `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` are configured, storing tokens encrypted at rest (AES-256-GCM) and protecting the callback against CSRF with a signed `state` token.

#### Scenario: Connecting Google Calendar with valid OAuth credentials configured

- **WHEN** o usuário clica em "Conectar Google Agenda", autoriza o acesso no Google e retorna ao callback
- **THEN** o backend valida o `state` assinado, troca o `code` pelos tokens OAuth, armazena `access_token` e `refresh_token` criptografados em `google_calendar_connections`, executa a sincronização inicial e redireciona o usuário de volta ao escritório com a conexão ativa.

#### Scenario: Graceful degradation when Google credentials are not configured

- **WHEN** as variáveis de ambiente do Google não estão definidas no servidor
- **THEN** o backend SHALL continuar operando normalmente com o calendário nativo, informar `configured: false` na API e exibir na interface um aviso discreto sem erros ou crashes.

#### Scenario: Disconnecting Google Calendar

- **WHEN** o usuário clica em "Desconectar Google Agenda"
- **THEN** o backend tenta revogar o token no Google (best-effort), remove os tokens de `google_calendar_connections` e apaga o cache de eventos do usuário em `google_calendar_events_cache`.

### Requirement: Displaying Google Calendar and Google Meet events safely

The system SHALL sync and display the connected user's Google Calendar events (including existing Google Meet links when present on the Google event) inside the Escritório Virtual calendar, with clear visual distinction from server events and without affecting room/table availability.

#### Scenario: Viewing Google Agenda / Google Meet events alongside server meetings

- **WHEN** o usuário conectado abre o calendário
- **THEN** os eventos da sua conta Google aparecem integrados na grade (Dia/Semana/Mês) com selo `Google Agenda` (e link de abertura no Google Meet/Agenda se o evento externo já possuir), sem bloquear salas/mesas do sistema e visíveis apenas para o próprio dono da conta vinculada.

#### Scenario: Mirroring a native meeting to the organizer's Google Calendar (without creating Meet link yet)

- **WHEN** o organizador conectado ao Google Agenda cria, edita ou cancela uma reunião no sistema com a opção "Espelhar no meu Google Agenda" ativada
- **THEN** o backend cria/atualiza/remove o evento correspondente no Google Agenda (com título, descrição, horário, participantes e nome da sala/mesa no campo `location`, sem solicitar `conferenceData`/Google Meet nesta fase); caso a chamada ao Google falhe, o evento nativo MUST continuar salvo e o usuário recebe um aviso não bloqueante.

### Requirement: Fault isolation and anti-overload synchronization

The system MUST isolate Google Calendar API latency, rate limits, and failures from the core server and WebSocket gateway.

#### Scenario: Google API timeout, quota exceeded, or revoked token

- **WHEN** a Google Calendar API demora mais de 8 segundos, retorna erro `429`/`5xx` ou revoga o refresh token
- **THEN** o backend aborta a chamada com segurança, registra `last_error` na conexão do usuário, devolve os eventos nativos normalmente (e o último cache válido, se houver) e nunca interrompe o processo do servidor nem as conexões WebSocket.

#### Scenario: Sync throttling and deduplication

- **WHEN** o usuário abre ou atualiza o calendário repetidamente em menos de 2 minutos
- **THEN** o backend SHALL servir os eventos do cache local sem disparar novas requisições em excesso para a Google API, reservando sincronização forçada para o botão manual (com cooldown mínimo de 15 segundos) e bloqueando syncs paralelos duplicados para o mesmo usuário.
