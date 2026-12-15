---
name: 'Escritório Virtual — Liquid Glass Monocromático'
description: 'Sistema de design monocromático ultra-refinado inspirado no iOS 27 Liquid Glass para o Escritório Virtual 2D (Web e PWA), com suporte nativo a Modo Escuro (padrão) e Modo Claro.'
---

## Overview

O **Escritório Virtual** combina a usabilidade leve, espacial e centrada no mapa do Gather Town com a linguagem tátil e luminosa do **Apple iOS 27 Liquid Glass**, executada em uma paleta **estritamente monocromática** (Modos Escuro e Claro). O objetivo é transmitir calma, foco e presença imediata sem ruído visual corporativo.

### Regra Estrita de Camadas (Liquid Glass vs. Superfícies de Conteúdo)

- **Liquid Glass (Cromo Flutuante):** Aplicado exclusivamente a cápsulas de navegação descoladas (14–16px das bordas), barras de comando, trilhos laterais, popovers em tempo real e molduras externas de modais/drawers. Possui translucidez fosca multicamada (`backdrop-filter: blur(28px) saturate(140%)`), refração sutil, borda especular luminosa no topo/contorno e sombras difusas suaves.
- **Superfícies de Conteúdo (Legibilidade Máxima):** O interior de feeds de chat, listas de pessoas, grades de calendário e formulários utiliza superfícies limpas, calmas e de alto contraste para leitura prolongada sem cansaço visual.
- **Regra do Mapa 2D:** Sempre que o mapa do escritório aparecer ao fundo, ele deve ser renderizado apenas como uma planta arquitetônica monocromática calma, espaçosa e discreta, com linhas de grade sutis e contornos mínimos de zonas rotuladas (_"Mesas"_, _"Sala de Reunião 1"_, _"Copa"_), mantendo 100% do foco na interface do produto.

## Colors

A interface é **95% monocromática pura** (branco, escalas de cinza neutro/zinco e grafite/obsidiana profundo). Não há temas coloridos, gradientes cromáticos ou barras de destaque arco-íris. A cor aparece exclusivamente em microindicadores semânticos de status e ações críticas.

- **Dark Mode (Padrão):** Canvas obsidiana profundo (`#090A0D`), superfícies grafite (`#111318`), vidro translúcido esfumaçado (`rgba(24, 26, 32, 0.74)`) com bordas especulares brancas (`rgba(255, 255, 255, 0.16)`), pílulas primárias branco puro (`#FFFFFF` com texto `#0B0C10`) e texto secundário prata/zinco (`#A1A1AA`).
- **Light Mode:** Canvas alabastro/porcelana limpo (`#F4F5F7`), superfícies branco puro (`#FFFFFF`), vidro leitoso translúcido (`rgba(255, 255, 255, 0.76)`) com bordas luminosas e sombras delicadas, pílulas primárias carvão profundo (`#111318` com texto `#FFFFFF`) e texto secundário ardósia (`#64748B`).

```yaml
colors:
  status-online: '#10B981'
  status-busy: '#EF4444'
  status-break: '#F59E0B'
  status-meeting: '#8B5CF6'
  light:
    canvas: '#F4F5F7'
    surface: '#FFFFFF'
    surface-elevated: '#F8FAFC'
    surface-subtle: '#E2E8F0'
    primary: '#111318'
    on-primary: '#FFFFFF'
    on-surface: '#0F172A'
    on-surface-muted: '#64748B'
    outline: '#CBD5E1'
    danger-surface: '#FEE2E2'
    on-danger: '#B91C1C'
  dark:
    canvas: '#090A0D'
    surface: '#111318'
    surface-elevated: '#181A20'
    surface-subtle: '#22252E'
    primary: '#FFFFFF'
    on-primary: '#0B0C10'
    on-surface: '#F4F4F5'
    on-surface-muted: '#A1A1AA'
    outline: '#2E323D'
    danger-surface: '#3B181C'
    on-danger: '#FCA5A5'
```

## Typography

A tipografia combina **Plus Jakarta Sans** para títulos e cabeçalhos geométricos limpos com **Instrument Sans** para textos funcionais, menus, mensagens e listas de alta legibilidade, além de **Source Code Pro** para contadores e atalhos. Todos os ícones seguem traço arredondado fino de `1.5px` (estilo Lucide) via SVG inline para nitidez absoluta em qualquer resolução.

```yaml
typography:
  display-lg:
    fontFamily: 'Plus Jakarta Sans'
    fontSize: 40px
    fontWeight: 700
    lineHeight: 46px
    letterSpacing: -0.75px
  display-lg-mobile:
    fontFamily: 'Plus Jakarta Sans'
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: 'Plus Jakarta Sans'
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.4px
  headline-md:
    fontFamily: 'Plus Jakarta Sans'
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.2px
  title-sm:
    fontFamily: 'Plus Jakarta Sans'
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: -0.1px
  body-md:
    fontFamily: 'Instrument Sans'
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: 'Instrument Sans'
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: 'Instrument Sans'
    fontSize: 13px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0px
  label-sm:
    fontFamily: 'Instrument Sans'
    fontSize: 11px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0.2px
  mono-sm:
    fontFamily: 'Source Code Pro'
    fontSize: 11px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0px
```

## Layout & Spacing

A arquitetura espacial prioriza o mapa em tela cheia (`100vw × 100vh`) com margens flutuantes consistentes de `16px` (`gutter-md`) entre os módulos Liquid Glass e as bordas da tela. No desktop (`1440×900`), o trilho esquerdo (`56px`) e o painel lateral (`340px`) deixam mais de 70% do mapa livre. No mobile PWA (`390×844`), a navegação se condensa em uma barra superior flutuante e uma Tab Bar inferior destacada de 4 abas.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  edge-float: 16px
  rail-width: 56px
  panel-width: 340px
```

## Elevation & Depth

A profundidade é construída em três planos ópticos distintos:

1. **Plano Base (Mapa 2D):** Planta arquitetônica monocromática estática com grade sutil (`1px`) e contraste reduzido para não competir com o primeiro plano.
2. **Plano Flutuante (Liquid Glass):** Cápsulas e painéis descolados com `backdrop-filter: blur(28px) saturate(140%)`, borda especular interna no topo (`inset 0 1px 0 rgba(255,255,255,0.22)` no escuro; `inset 0 1px 0 rgba(255,255,255,0.9)` no claro) e sombra ambiente difusa (`0 18px 44px -12px rgba(0,0,0,0.55)` no escuro; `0 16px 40px -12px rgba(15,23,42,0.14)` no claro).
3. **Plano Ativo (Modais e Popovers):** Folhas concêntricas centralizadas e notificações em tempo real acima do mapa com desfoque de fundo sutil.

## Shapes

Os raios de canto seguem **concentricidade rigorosa** (raio interno ≈ raio externo − preenchimento): pílulas completas (`9999px`) para barras de comando, botões primários e controles segmentados; `28px` para folhas modais e drawers; `26px` para o painel lateral flutuante; `22px` para popovers e cartões de notificação; `16px` para blocos de conteúdo internos e blocos de vídeo.

```yaml
rounded:
  sm: 8px
  DEFAULT: 12px
  md: 16px
  popover: 22px
  panel: 26px
  sheet: 28px
  mobile-sheet: 32px
  full: 9999px
```

## Motion & Micro-interaction

As transições são rápidas, táteis e inspiradas em física de mola contida. Mudanças de estado em botões e abas ocorrem em `120ms`, enquanto painéis e folhas modais entram com desaceleração suave em `240ms`. Elementos nunca pulsam sem propósito semântico.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 160ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Idioma:** 100% Português Brasileiro (pt-BR) em toda a interface, menus, tooltips, estados e exemplos.
- **Tom de voz:** Direto, acolhedor, humano e descomplicado (_"Trabalhe junto, como se estivesse ao lado."_). Evitar jargões corporativos pesados.
- **Capitalização:** Sentence case em botões, rótulos e títulos de seção (_"Ir à mesa"_, _"Salvar alterações"_, _"Sair da chamada"_).
- **Rótulos de ação:** Verbos claros e imediatos (_"Desbloquear mesa"_, _"Entrar no escritório"_, _"Ativar"_).
- **Números e datas:** Formato brasileiro com `tabular-nums` (`07 – 13 dez`, `12 online`, `2 respostas`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
