# Design Técnico: Calendário em Tempo Real, Status "Em reunião" e Google Agenda

## 1. Visão Geral da Arquitetura

O recurso será dividido em três pilares desacoplados, mantendo o padrão hexagonal já usado no repositório (`shared/domain`, `modules/*`, `infra/persistence/{memory,postgres}`):

1. **Domínio compartilhado (`calendar.ts`, `maps.ts`, `appearance.ts`, `protocol.ts`)**:
   - Helper `listBookableSpaces()` derivado diretamente de `MAPS` (`area` onde `!area.desk`), garantindo fonte única de verdade entre o mapa e o calendário.
   - Schemas Zod para eventos, disponibilidade de espaços, filtros por janela de tempo e status `meeting`.
2. **Módulo `calendar` no backend**:
   - Persistência em PostgreSQL (com equivalente em memória para testes/dev sem DB).
   - Checagem transacional de conflito por sala/mesa.
   - Integração isolada com Google Calendar REST API v3 (usando `fetch` nativo do Node 24, sem adicionar SDKs pesados).
   - Notificação leve em tempo real (`{ type: 'calendarChanged' }`) via `Cluster`, restrita aos clientes conectados no `serverId` afetado.
3. **Feature `calendar` no frontend**:
   - Store Zustand (`calendarStore`) escopado por `serverId` e resetado ao trocar de servidor.
   - Consultas por janela de tempo (`from` / `to`) para evitar carregar histórico ilimitado.
   - Hook `useMeetingAutoStatus` no `OfficePage` para alternar automaticamente para `meeting` durante reuniões ativas do usuário (com controle de preferência e override manual).

---

## 2. Modelagem de Dados (Migração `030_calendar_and_google.sql`)

### 2.1 `calendar_events`

Eventos nativos criados dentro do Escritório Virtual:

- `id TEXT PRIMARY KEY` (UUID)
- `server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE`
- `title TEXT NOT NULL` (1..120 chars)
- `description TEXT NOT NULL DEFAULT ''` (até 2000 chars)
- `starts_at TIMESTAMPTZ NOT NULL`
- `ends_at TIMESTAMPTZ NOT NULL` (constraint `CHECK (ends_at > starts_at)`)
- `map_id TEXT NULL` (`'lobby' | 'andar-2'`, obrigatório se `area_id` estiver preenchido)
- `area_id TEXT NULL` (id da sala/mesa em `MAPS`; `NULL` = reunião sem espaço físico reservado)
- `organizer_email TEXT NOT NULL`
- `google_event_id TEXT NULL` (preenchido se espelhado no Google Agenda do organizador)
- `google_html_link TEXT NULL`
- `status TEXT NOT NULL DEFAULT 'active'` (`'active' | 'cancelled'`)
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

**Índices:**

- `idx_calendar_events_server_range ON calendar_events (server_id, starts_at, ends_at) WHERE status = 'active'`
- `idx_calendar_events_space_range ON calendar_events (server_id, map_id, area_id, starts_at, ends_at) WHERE status = 'active' AND area_id IS NOT NULL`

### 2.2 `calendar_event_attendees`

Participantes convidados para o evento do sistema:

- `event_id TEXT NOT NULL REFERENCES calendar_events(id) ON DELETE CASCADE`
- `email TEXT NOT NULL`
- `PRIMARY KEY (event_id, email)`

### 2.3 `google_calendar_connections`

Credenciais OAuth 2.0 criptografadas por conta (um vínculo por `email`):

- `email TEXT PRIMARY KEY`
- `google_email TEXT NOT NULL`
- `access_token_enc TEXT NOT NULL` (criptografado com AES-256-GCM)
- `refresh_token_enc TEXT NOT NULL` (criptografado com AES-256-GCM)
- `expires_at TIMESTAMPTZ NOT NULL`
- `scope TEXT NOT NULL`
- `last_synced_at TIMESTAMPTZ NULL`
- `last_error TEXT NULL`
- `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

### 2.4 `google_calendar_events_cache`

Cache local dos eventos lidos do Google Agenda do usuário (evita sobrecarregar a API do Google e mantém o calendário rápido e estável):

- `email TEXT NOT NULL REFERENCES google_calendar_connections(email) ON DELETE CASCADE`
- `google_event_id TEXT NOT NULL`
- `title TEXT NOT NULL`
- `description TEXT NOT NULL DEFAULT ''`
- `starts_at TIMESTAMPTZ NOT NULL`
- `ends_at TIMESTAMPTZ NOT NULL`
- `all_day BOOLEAN NOT NULL DEFAULT FALSE`
- `meet_link TEXT NULL` (apenas leitura de links já existentes em eventos do Google/Meet)
- `html_link TEXT NULL`
- `response_status TEXT NOT NULL DEFAULT 'accepted'`
- `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- `PRIMARY KEY (email, google_event_id)`

---

## 3. Regra de Disponibilidade e Prevenção de Conflitos

Dois intervalos `[startA, endA)` e `[startB, endB)` conflitam se e somente se:
`startA < endB AND endA > startB` (reuniões encostadas, como `10:00–10:30` e `10:30–11:00`, **não** conflitam).

**Regra de negócio:**

- Ao criar ou editar um evento com `mapId` e `areaId`:
  1. Validar que `(mapId, areaId)` existe em `listBookableSpaces()`.
  2. Dentro de uma transação (usando `pg_advisory_xact_lock` por hash de `serverId:mapId:areaId` no PostgreSQL, garantindo atomicidade mesmo sob requisições simultâneas), verificar se há qualquer evento em `calendar_events` com `status = 'active'`, mesmo `server_id`, `map_id`, `area_id`, `id <> editingId` e sobreposição de horário.
  3. Se houver conflito, retornar `409 Conflict` (`space_unavailable`) com detalhes do conflito (horário ocupado) para a UI destacar e sugerir salas/mesas livres.
- Eventos vindos de `google_calendar_events_cache` e eventos nativos com `area_id IS NULL` **nunca** entram na checagem de conflito de sala/mesa.

---

## 4. Proteção contra Quedas e Estabilidade do Servidor

1. **Broadcast leve em tempo real**:
   - Quando um evento nativo é criado, editado ou cancelado, o servidor publica `{ type: 'calendarChanged', serverId }` via `Cluster` apenas para os sockets do `serverId` correspondente.
   - O cliente refaz `GET /api/calendar/events?serverId=...&from=...&to=...` com pequeno jitter/debounce (ex.: 150–400ms), evitando rajadas simultâneas ("thundering herd") quando dezenas de pessoas estão conectadas.
2. **Isolamento total da Google Calendar API**:
   - Chamadas HTTP à API do Google usam `AbortController` com timeout rígido (**8 segundos**).
   - **Sync com TTL (mínimo 2 minutos entre syncs automáticos por usuário)** + lock em memória por e-mail para impedir chamadas duplicadas paralelas quando o usuário abre várias vezes o calendário.
   - Botão manual "Sincronizar agora" protegido por cooldown (ex.: 15 segundos).
   - Qualquer erro da API do Google (timeout, `429`, `5xx`, token revogado) é capturado, registrado em `last_error` e devolvido como aviso não bloqueante na UI — **nunca** impede o carregamento dos eventos do servidor nem derruba o processo Node/WebSocket.
3. **Limites de entrada e segurança**:
   - Janela máxima por consulta: **62 dias** (evita queries gigantes).
   - Duração máxima de um evento nativo: **12 horas**; máximo de **50 participantes** por evento.
   - Rate limit dedicado para criação/edição de eventos e início de OAuth.
   - Criptografia **AES-256-GCM** para `access_token` e `refresh_token` usando chave derivada via HKDF/SHA-256 de `GOOGLE_TOKEN_ENCRYPTION_KEY` (com fallback seguro para `SESSION_SECRET` se não definida separadamente).
   - Parâmetro `state` assinado (HMAC/JWT de curta duração, 10 min) no fluxo OAuth 2.0 contra CSRF.

---

## 5. Endpoints HTTP e Mensagens WebSocket

### HTTP (`/api/calendar/...`)

- `GET /api/calendar/spaces` — lista os 12 espaços reserváveis (`map`, `areaId`, `name`, `capacity`, `private`).
- `GET /api/calendar/availability?serverId=...&from=...&to=...&excludeEventId=...` — devolve os 12 espaços marcados com `available: boolean` e lista de reservas conflitantes naquele intervalo.
- `GET /api/calendar/events?serverId=...&from=...&to=...` — devolve:
  - `events`: eventos nativos do servidor na janela solicitada
  - `googleEvents`: eventos em cache do Google Agenda do usuário autenticado na janela solicitada (se conectado)
  - `googleConnection`: estado da conexão Google (`configured`, `connected`, `googleEmail`, `lastSyncedAt`, `lastError`)
- `POST /api/calendar/events` — cria evento nativo (com checagem atômica de disponibilidade + espelhamento opcional no Google Agenda se `syncToGoogle: true`).
- `PATCH /api/calendar/events/:id` — edita evento (somente organizador ou admin do servidor).
- `DELETE /api/calendar/events/:id` — cancela evento (somente organizador ou admin do servidor).
- `GET /api/calendar/google/auth-url` — gera URL OAuth 2.0 do Google com `state` assinado (retorna `503 google_not_configured` se env vars ausentes).
- `GET /api/calendar/google/callback` — recebe `code` e `state` do Google, troca por tokens, criptografa e salva no banco, faz sync inicial assíncrono e redireciona de volta para a página principal (`/?calendar=google-connected`).
- `POST /api/calendar/google/sync` — força sincronização manual respeitando cooldown.
- `DELETE /api/calendar/google/connection` — desconecta a conta Google, revoga token (best-effort) e limpa o cache local do usuário.

### WebSocket (`protocol.ts`)

- Servidor → Cliente: `{ type: 'calendarChanged' }` (entregue apenas aos sockets conectados no `serverId` onde houve alteração).

---

## 6. Comportamento do Status `"Em reunião"` (`meeting`)

- Adicionado a `STATUSES` como `'meeting'`, label `'Em reunião'`, cor de destaque distinta (ex.: índigo/violeta `#8b5cf6`) e ícone de calendário/reunião.
- `isUnavailableStatus(status)` **permanece** `status === 'busy' || status === 'coffee' || status === 'lunch'` para que quem está em reunião continue podendo usar microfone, câmera e tela dentro da sala/mesa do escritório.
- **Auto-status no cliente (`useMeetingAutoStatus`)**:
  - Preferência salva em `localStorage` (`ev.calendar.autoMeetingStatus`, padrão `true`), alternável pelo usuário no painel do Calendário.
  - Verifica a cada 30 segundos (e imediatamente ao receber eventos) se há alguma reunião ativa agora (`startsAt <= now < endsAt`) na qual o usuário é organizador ou participante (seja evento nativo do servidor ou evento aceito do Google Agenda).
  - Se houver reunião ativa e o status atual for `available` (não sobrescrevendo `busy`, `coffee`, `lunch` ou `away`), alterna automaticamente para `meeting` e memoriza que a troca foi automática.
  - Se o usuário trocar o status manualmente durante aquela reunião, o sistema respeita a escolha dele até o próximo evento.
  - Quando todas as reuniões ativas terminam e o status atual ainda for `meeting` (ativado automaticamente), retorna para `available`.
