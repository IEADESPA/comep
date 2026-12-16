// As notificações de mentira (no lugar de src/dados/notificacoes.ts, para o teste do sino): cada pedido ao banco fica
// parado na fila até o teste responder, como um celular lento. O teste escolhe o que o banco dizia quando atendeu a
// leitura (antes ou depois do toque), em que ordem as respostas chegam e se o toque dá erro (a promessa rejeitada).
// Os tipos e as assinaturas vêm do arquivo de verdade: se ele mudar, o `tsc -b` (tsconfig.testes.json) avisa aqui.

import type { Resultado } from '../../../src/dados/cliente.ts'
import type * as DeVerdade from '../../../src/dados/notificacoes.ts'
import type { MinhasNotificacoes, Notificacao } from '../../../src/dados/notificacoes.ts'

export type { MinhasNotificacoes, Notificacao }

export type Leitura = { limite: number; responder: (resposta: Resultado<MinhasNotificacoes>) => void }
export type Toque = {
  /** o toque num aviso (null no "Marcar todos") */
  ids: string[] | null
  /** o "Marcar todos": até onde a leitura chegou (#143; null no toque num aviso) */
  ate: string | null
  responder: (resposta: Resultado<number>) => void
  /** o pedido que fica sem resposta do banco (a promessa rejeitada) */
  falhar: (erro: Error) => void
}

/** Os pedidos que chegaram ao banco, na ordem (o teste tira da fila ao responder), e quantas leituras o sino pediu. */
export const fila: { leituras: Leitura[]; toques: Toque[]; leiturasPedidas: number } = { leituras: [], toques: [], leiturasPedidas: 0 }

export const minhasNotificacoes: typeof DeVerdade.minhasNotificacoes = (limite = 30) => {
  fila.leiturasPedidas += 1
  return new Promise((responder) => fila.leituras.push({ limite, responder }))
}

export const marcarNotificacoesLidas: typeof DeVerdade.marcarNotificacoesLidas = (ids) =>
  new Promise((responder, falhar) => fila.toques.push({ ids, ate: null, responder, falhar }))

export const marcarTodasNotificacoesLidas: typeof DeVerdade.marcarTodasNotificacoesLidas = (ate) =>
  new Promise((responder, falhar) => fila.toques.push({ ids: null, ate, responder, falhar }))
