# Spec: Status "Em reunião"

## ADDED Requirements

### Requirement: Native "Em reunião" (`meeting`) presence status

The system SHALL support `meeting` (`"Em reunião"`) as a first-class user status across the shared domain (`appearance.ts`, `people.ts`, `protocol.ts`), map avatars, `PeoplePanel`, `BottomBar`, `MobileCallBar`, and `AccountModal`.

#### Scenario: Selecting "Em reunião" manually

- **WHEN** um usuário seleciona `"Em reunião"` no seletor de status
- **THEN** o status é propagado via WebSocket para todos os colegas no servidor, exibindo o selo/cor de `"Em reunião"` na lista de pessoas e no avatar do mapa.

#### Scenario: Keeping LiveKit audio/video calls active while "Em reunião"

- **WHEN** um usuário está com status `meeting` dentro de uma sala de reunião ou mesa de chamada no mapa
- **THEN** o sistema MUST manter microfone, câmera, áudio e compartilhamento de tela habilitados (ao contrário de `busy`, `coffee` e `lunch`, que desconectam da chamada).

### Requirement: Optional automatic "Em reunião" transition during scheduled meetings

The system SHALL automatically switch an online user's status from `available` to `meeting` when a scheduled meeting in which they are organizer or attendee starts (from either the server calendar or their synced Google Calendar), and return it to `available` when the meeting ends, unless the user disabled auto-status or manually overrode their status.

#### Scenario: Automatic transition when meeting begins and ends

- **WHEN** a preferência de status automático está ativada (padrão), o usuário está `available` e chega o horário de uma reunião em que ele participa
- **THEN** o cliente muda o status para `meeting` automaticamente e, ao término da reunião (sem outra reunião ativa em seguida), restaura o status para `available`.

#### Scenario: Respecting manual status and unavailability states

- **WHEN** o usuário já está como `busy`, `coffee`, `lunch` ou `away`, OU altera manualmente o status durante uma reunião em andamento
- **THEN** o sistema MUST NOT sobrescrever o status escolhido pelo usuário.

#### Scenario: Disabling automatic meeting status

- **WHEN** o usuário desativa a opção "Mudar status para Em reunião automaticamente" no calendário
- **THEN** o sistema SHALL manter o status sob controle 100% manual e persistir a preferência localmente.
