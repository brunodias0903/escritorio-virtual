# Spec: Calendário em Tempo Real e Reserva de Salas/Mesas

## ADDED Requirements

### Requirement: Server-scoped real-time calendar

The system SHALL provide a server-scoped calendar accessible from desktop/tablet (`WorkspaceSidebar`) and mobile (`MobileBottomNav`) with Day, Week, Month, and Upcoming views, and MUST propagate create/update/cancel changes in real time to all connected members of the same `serverId`.

#### Scenario: Creating a meeting and updating connected peers in real time

- **WHEN** um membro autenticado cria uma reunião válida no servidor ativo
- **THEN** o backend persiste o evento em `calendar_events` (e participantes em `calendar_event_attendees`), emite `{ type: 'calendarChanged' }` somente para os sockets do mesmo `serverId` e os demais membros têm a visualização do calendário atualizada automaticamente sem precisar recarregar a página.

#### Scenario: Isolation across different servers

- **WHEN** uma reunião é criada ou editada no servidor A
- **THEN** ela MUST NOT aparecer no calendário do servidor B, nem disparar notificação WebSocket para usuários conectados ao servidor B.

#### Scenario: Bounded queries and rate limiting for server stability

- **WHEN** um cliente consulta eventos do calendário ou executa operações de escrita em excesso
- **THEN** o backend SHALL limitar a janela de consulta a no máximo 62 dias, aplicar rate limit nas operações de escrita e aplicar debounce/jitter no refetch após `calendarChanged` para evitar picos de carga no servidor.

### Requirement: Room and meeting-table availability listing

The system SHALL list all bookable meeting spaces from `maps.ts` (all non-desk areas: `Sala de reunião` e mesas 1:1 / 4 lugares da Recepção e do Andar 2) indicating whether each space is available or occupied for the chosen time interval.

#### Scenario: Viewing available spaces for a chosen time slot

- **WHEN** o usuário escolhe data, hora de início e hora de fim no formulário de criação/edição de reunião
- **THEN** o sistema consulta `GET /api/calendar/availability` e exibe a lista de todas as salas e mesas destacando claramente quais estão **disponíveis** (com andar e capacidade) e quais já estão **ocupadas** naquele intervalo.

#### Scenario: Navigating directly to the reserved space on the map

- **WHEN** o usuário clica em "Ir para a sala/mesa" nos detalhes de uma reunião vinculada a um espaço do escritório
- **THEN** o sistema fecha/minimiza o calendário e inicia o deslocamento do avatar até a sala ou mesa correspondente (inclusive trocando de andar quando necessário).

### Requirement: Conflict prevention only for system-created space bookings

The system MUST prevent creating or editing a meeting if and only if another active meeting created inside the system is already booked for the exact same `serverId`, `mapId`, and `areaId` with an overlapping time range (`startsAt < otherEndsAt && endsAt > otherStartsAt`).

#### Scenario: Rejecting double-booking on the same room or table

- **WHEN** um usuário tenta agendar uma reunião na `Mesa 4 Lugares Oeste` das 14:00 às 15:00 e já existe uma reunião ativa criada no sistema na `Mesa 4 Lugares Oeste` das 14:30 às 15:30
- **THEN** o backend MUST rejeitar a operação com status `409` (`space_unavailable`), mesmo em requisições concorrentes, e a interface exibe mensagem clara em pt-BR permitindo escolher outro espaço disponível ou horário.

#### Scenario: Allowing back-to-back bookings without overlap

- **WHEN** uma reunião termina exatamente às 15:00 e outra começa às 15:00 na mesma sala/mesa
- **THEN** o sistema SHALL permitir o agendamento normalmente.

#### Scenario: External Google Calendar events and spaceless meetings do not block bookings

- **WHEN** existe um evento importado do Google Agenda/Google Meet no horário das 14:00 às 15:00, ou uma reunião do sistema sem sala/mesa vinculada (`areaId = null`)
- **THEN** o sistema SHALL permitir normalmente a criação de novas reuniões no mesmo horário em qualquer sala ou mesa disponível.

### Requirement: Configurable pre-meeting reminder popup with auto-walk option

The system SHALL display a reminder popup before an upcoming meeting in which the user is organizer or attendee (defaulting to 10 minutes before start, configurable by the user to 10, 5, 3, or 1 minute before, or disabled), allowing the user to either send their character automatically to the meeting room/table or dismiss the reminder.

#### Scenario: Showing reminder popup at the user's configured lead time

- **WHEN** faltam N minutos (10, 5, 3 ou 1 conforme preferência do usuário) para iniciar uma reunião em que o usuário participa (criada no sistema ou sincronizada do Google Agenda)
- **THEN** o sistema exibe um popup de lembrete (com alerta sonoro discreto e notificação PWA quando aplicável) contendo título, horário, tempo restante e local reservado.

#### Scenario: User chooses to send their character automatically to the meeting space

- **WHEN** a reunião possui uma sala ou mesa vinculada no escritório e o usuário confirma o deslocamento no popup de lembrete
- **THEN** o popup é fechado, o lembrete daquele evento não volta a aparecer e o avatar do usuário caminha automaticamente sozinho até a sala ou mesa reservada (inclusive trocando de andar pela porta se necessário).

#### Scenario: User ignores the reminder

- **WHEN** o usuário clica em "Ignorar" no popup de lembrete
- **THEN** o popup é fechado sem mover o avatar e não volta a ser exibido para aquela mesma reunião.

### Requirement: Event editing and cancellation permissions

The system SHALL allow only the event organizer or a server administrator (`canManageServer`) to edit or cancel a native calendar event.

#### Scenario: Unauthorized member tries to cancel another user's meeting

- **WHEN** um membro comum que não é o organizador tenta editar ou cancelar um evento de terceiros
- **THEN** o backend MUST responder `403` (`forbidden`) mantendo o evento intacto.
