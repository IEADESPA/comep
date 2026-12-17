// Os dados para pagar ao COMEP (issue #182): a chave PIX, o banco, a agência e a conta. Tabela própria, que o visitante do site
// não lê (migração 20261217140000). Vê quem é do COMEP; mudam a tesouraria e a presidência (o banco confere).
import type { TipoDeChave } from '../utilitarios/pix'
import { cliente, falha, ok, type Resultado } from './cliente'

/** O PIX vem inteiro (os três) ou vazio; a conta também. */
export type DadosPagamento = {
  pix_tipo: TipoDeChave | null
  /** Como o PIX guarda: a tela mostra com `escreverChave`. */
  pix_chave: string | null
  pix_nome: string | null
  banco: string | null
  agencia: string | null
  conta: string | null
}

export async function buscarDadosPagamento(): Promise<Resultado<DadosPagamento>> {
  // a linha existe sempre: sem ela, é a conta que não vê, e a tela não pode dizer que a chave "não foi informada"
  const { data, error } = await cliente().from('dados_pagamento').select('pix_tipo, pix_chave, pix_nome, banco, agencia, conta').maybeSingle()
  if (error) return falha(error)
  return data ? ok(data as DadosPagamento) : { dados: null, erro: 'Só quem é do COMEP vê os dados para pagar.' }
}

export async function salvarDadosPagamento(dados: DadosPagamento): Promise<Resultado<null>> {
  const { data, error } = await cliente().from('dados_pagamento').update(dados).eq('id', true).select('id')
  if (error?.code === '23514') return { dados: null, erro: 'Confira a agência e a conta: só os números e o dígito (ex.: 00000-0). Nada foi salvo.' }
  if (error) return falha(error)
  // sem o perfil, o banco não dá erro: só não acha a linha
  return data.length > 0 ? ok(null) : { dados: null, erro: 'Só a tesouraria e a presidência mudam estes dados. Nada foi salvo.' }
}
