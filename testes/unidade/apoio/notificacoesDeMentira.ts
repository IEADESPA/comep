// As notificações de mentira (no lugar de src/dados/notificacoes.ts, para o teste do sino): cada pedido ao banco fica
// parado na fila até o teste responder, como um celular lento. O teste escolhe o que o banco dizia quando atendeu a
// leitura (antes ou depois do toque) e em que ordem as respostas chegam.

type Resultado<T> = { dados: T; erro: null } | { dados: null; erro: string }

export type Notificacao = {
  id: string
  tipo: 'assembleias' | 'votacoes' | 'mural' | 'mensalidade' | 'documentos' | 'pedido' | 'recado'
  titulo: string
  texto: string
  link: string | null
  urgente: boolean
  quando: string
  lida_em: string | null
  enviada_por: string | null
}

export type MinhasNotificacoes = { itens: Notificacao[]; nao_lidas: number }

export type Leitura = { limite: number; responder: (resposta: Resultado<MinhasNotificacoes>) => void }
export type Toque = { ids: string[] | null; responder: (resposta: Resultado<number>) => void }

/** Os pedidos que chegaram ao banco, na ordem (o teste tira da fila ao responder). */
export const fila: { leituras: Leitura[]; toques: Toque[] } = { leituras: [], toques: [] }

export function minhasNotificacoes(limite = 30): Promise<Resultado<MinhasNotificacoes>> {
  return new Promise((responder) => fila.leituras.push({ limite, responder }))
}

export function marcarNotificacoesLidas(ids: string[] | null): Promise<Resultado<number>> {
  return new Promise((responder) => fila.toques.push({ ids, responder }))
}
