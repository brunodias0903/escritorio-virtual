# Tarefas Priorizadas — Calendário, Status "Em reunião" e Google Agenda

> Ordem recomendada de execução: **Domínio & Status** → **Backend Calendário & Tempo Real** → **Integração Google Agenda** → **Frontend Calendário & Auto-Status** → **Testes, QA e PR**.

## Fase 1 — Domínio Compartilhado e Status "Em reunião"

- [x] 1.1 Adicionar `'meeting'` (`"Em reunião"`) ao `StatusSchema`, `STATUS_LABELS` e `PERSON_STATUS_LABELS` em `backend/src/shared/domain/` e `frontend/src/shared/domain/`, mantendo `isUnavailableStatus` sem bloquear chamadas LiveKit para `meeting`.
- [x] 1.2 Exportar `listBookableSpaces()` e `findBookableSpace(map, areaId)` em `maps.ts` (derivados de `MAPS`, filtrando `!area.desk` — 12 espaços reserváveis).
- [x] 1.3 Criar `calendar.ts` no domínio compartilhado (`CalendarEventSchema`, `GoogleCalendarEventSchema`, `BookableSpaceAvailabilitySchema`, validações de janela/duração e códigos de erro em pt-BR) e adicionar `{ type: 'calendarChanged' }` em `protocol.ts`.
- [x] 1.4 Atualizar componentes de status na UI (`BottomBar`, `MobileCallBar`, `PeoplePanel`, `OfficeMap`, `AccountModal` e tokens de cor) para exibir e selecionar `"Em reunião"`.

## Fase 2 — Backend do Calendário e Tempo Real

- [x] 2.1 Criar migração `backend/migrations/030_calendar_and_google.sql` (`calendar_events`, `calendar_event_attendees`, `google_calendar_connections`, `google_calendar_events_cache` e índices de faixa de horário).
- [x] 2.2 Implementar `CalendarRepository` em `memory` e `postgres`, incluindo checagem atômica de conflito por `(server_id, map_id, area_id)` com lock transacional no PostgreSQL (`pg_advisory_xact_lock`).
- [x] 2.3 Implementar `CalendarService` (regras de conflito apenas para eventos nativos com sala/mesa, validação de permissões de edição/cancelamento, consulta de disponibilidade e janela máxima de 62 dias).
- [x] 2.4 Implementar rotas REST `backend/src/modules/calendar/calendar.http.ts`, integrar em `handler.ts`/`container.ts` com rate limit e publicar `{ type: 'calendarChanged' }` via `Cluster` escopado por `serverId`.

## Fase 3 — Integração Segura com Google Agenda

- [x] 3.1 Adicionar variáveis opcionais `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` e `GOOGLE_TOKEN_ENCRYPTION_KEY` em `backend/src/config/env.ts` (e documentar em `.env.example` e `docker-compose.yml`).
- [x] 3.2 Implementar utilitário de criptografia AES-256-GCM para tokens OAuth e assinatura/validação de `state` contra CSRF.
- [x] 3.3 Implementar `GoogleCalendarClient` com `fetch` nativo, timeout de 8s, refresh automático de token, sync com TTL (2 min) + lock por usuário + cooldown manual (15s) e isolamento total de falhas.
- [x] 3.4 Integrar endpoints `/api/calendar/google/*` e espelhamento opcional de criação/edição/cancelamento (sem gerar link Google Meet nesta etapa).

## Fase 4 — Frontend do Calendário e Auto-Status

- [x] 4.1 Criar `calendarApi.ts` e `calendarStore.ts` (escopado por `serverId`, reset ao trocar de servidor e refetch com debounce/jitter ao receber `calendarChanged`).
- [x] 4.2 Construir interface completa do Calendário (`CalendarModal` / `CalendarView`) com visualizações **Dia**, **Semana**, **Mês** e **Próximas reuniões**, responsivo para desktop, tablet e mobile.
- [x] 4.3 Construir formulário de criação/edição com listagem em tempo real de salas/mesas **disponíveis** e **ocupadas** para o horário selecionado, seletor de participantes do servidor e opção de espelhar no Google Agenda.
- [x] 4.4 Construir card de conexão/sincronização com Google Agenda, exibição dos eventos externos (com selo `Google Agenda` e abertura de link Meet/Agenda quando existente) e botão **"Ir para a sala/mesa"** no mapa.
- [x] 4.5 Implementar hook `useMeetingAutoStatus` no `OfficePage` para alternância automática para `"Em reunião"` durante reuniões ativas (com toggle de preferência e respeito a override manual).
- [x] 4.6 Implementar preferência de antecedência de lembrete (10, 5, 3 ou 1 min antes, ou desativado) e popup interativo (`MeetingReminderPopup`) estilo Google Meet com opção de levar o personagem automaticamente até a sala/mesa ou ignorar.

## Fase 5 — Testes, Qualidade e Pull Request

- [x] 5.1 Escrever testes unitários e de integração no backend (conflito de sala/mesa, eventos Google não bloqueando reserva, permissões, criptografia de token, fallback de erro da Google API, broadcast por `serverId`).
- [x] 5.2 Escrever testes unitários no frontend (`calendarStore`, `calendarApi`, lógica de grade/sobreposição e regras do auto-status `"Em reunião"`).
- [x] 5.3 Rodar `pnpm quality` (formatação, lint, typecheck, testes com cobertura >= 80% e build) e `pnpm qa:ui` se aplicável.
- [x] 5.4 Abrir PR da branch `feat/calendar-google-agenda` para `main` atribuído a `brunodias0903`.
