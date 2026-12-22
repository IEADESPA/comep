# Mapa dos processos da secretaria e da tesouraria

Minuta de 22/12/2026. Mostra quem passa o quê a quem. O passo a passo está em cada [POP](README.md).

## Visão geral

```mermaid
flowchart LR
  C[Candidato] -->|pedido e título| S[Secretaria]
  M[Ministro] -->|correção, pedido sobre dados| S
  I[Quem preside a igreja] -->|documentos, ata, correções| S
  S -->|resposta com o motivo| C
  S -->|resposta com o motivo| M
  S -->|resposta com o motivo| I
  S -->|pedidos conferidos| A[Assembleia Geral]
  M -->|comprovante| T[Tesouraria]
  T -->|recibo| M
  T -->|despesa a autorizar| P[Presidência]
  P -->|autorização ou recusa| T
  T -->|contas do mês| F[Conselho Fiscal]
  F -->|perguntas| T
  T -->|balanço do ano| P
  P -->|análise da diretoria| F
  F -->|parecer do ano| A
  A -->|valores aprovados| T
  P -->|perfis de acesso| S
  P -->|perfis de acesso| T
  P -->|perfis de acesso| F
```

## Quem passa o quê a quem

| POP | Começa com | Quem trabalha | Entrega | Para quem | Onde se vê ou quem avisa |
| --- | --- | --- | --- | --- | --- |
| 01 | pedido do candidato | secretaria | associado com número, ou recusa | candidato | o candidato recebe o aviso no sino |
| 01 | pedido conferido, depois da carga inicial | secretaria | pedido na pauta | assembleia | o candidato recebe o aviso no sino. A secretaria monta a pauta |
| 02 | documento ou correção | secretaria | dado conferido, ou recusa | igreja ou ministro | quem mandou recebe o aviso no sino |
| 03 | ata que deixa dúvida | secretaria ou presidência | acesso com a pessoa certa | igreja | a pendência aparece no Início |
| 04 | assunto a comunicar | secretaria ou tesouraria | recado | a pessoa | a pessoa recebe no sino |
| 05 | pedido sobre dados | secretaria ou presidência | resposta em até 15 dias | a pessoa | em Configurações, na lista das funções, Termo de uso de dados |
| 06 | comprovante ou dinheiro | tesouraria | recibo e lançamento | quem pagou | quem pagou recebe o aviso no sino |
| 07 | despesa lançada | presidência | autorização ou recusa | tesouraria | aparece no Início da presidência |
| 07 | mês terminado | tesouraria | contas do mês | Conselho Fiscal | aparece no Início do Conselho Fiscal, depois que o mês termina |
| 07 | pergunta do Conselho | tesouraria | resposta com o comprovante | Conselho Fiscal | a pergunta aparece no Início da tesouraria |
| 08 | exercício fechado | presidência, depois o Conselho Fiscal | análise e parecer | assembleia | em Financeiro › Prestação de contas, na parte O exercício |
| 09 | ata com a mudança | presidência | perfil dado ou tirado | quem entra ou sai | quem recebe é avisado no sino |
| 10 | ata com os valores | tesouraria ou presidência | cobranças no valor certo | associados | no reajuste, cada associado recebe o aviso no sino |

## Como é hoje e como deve ser

- **Como deve ser** é o que os POPs descrevem, a partir do estatuto, das decisões registradas e do que o sistema faz.
- **Como é hoje ainda não foi levantado.** As regras de gestão pedem que isso seja feito com quem executa, e não por suposição. Pergunte a cada pessoa, em cerca de 20 minutos por rotina:
  1. Quem faz hoje, e quem faz quando essa pessoa falta?
  2. O que chega até você, por onde e de quem?
  3. O que você anota fora do sistema, e por quê?
  4. Onde costuma parar, e quanto tempo fica parado?
  5. O que já deu errado, e como se resolveu?
  6. O que neste POP não é assim na prática?

## O que falta decidir

O que ninguém decidiu ainda está marcado em cada POP como "a definir pela coordenação": quem responde por cada rotina, quem substitui e em que prazo.
