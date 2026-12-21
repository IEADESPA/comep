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

/** O que está gravado, com o instante da última mudança: quem salva diz qual foi o que viu. */
export type PagamentoGravado = DadosPagamento & { atualizado_em: string }

export const DADOS_MUDARAM = 'Estes dados mudaram enquanto a tela estava aberta. Confira e salve de novo.'

export async function buscarDadosPagamento(): Promise<Resultado<PagamentoGravado>> {
  // a linha existe sempre: sem ela, é a conta que não vê, e a tela não pode dizer que a chave "não foi informada"
  const { data, error } = await cliente()
    .from('dados_pagamento')
    .select('pix_tipo, pix_chave, pix_nome, banco, agencia, conta, atualizado_em')
    .maybeSingle<PagamentoGravado>()
  if (error) return falha(error)
  return data ? ok(data) : { dados: null, erro: 'Só quem é do COMEP vê os dados para pagar.' }
}

/** `visto` é o `atualizado_em` que a tela leu: o banco recusa quando os dados mudaram depois dele. Devolve o que ficou gravado. */
export async function salvarDadosPagamento(dados: DadosPagamento, visto: string): Promise<Resultado<PagamentoGravado>> {
  const { data, error } = await cliente().rpc('salvar_dados_pagamento', {
    p_visto: visto,
    p_pix_tipo: dados.pix_tipo,
    p_pix_chave: dados.pix_chave,
    p_pix_nome: dados.pix_nome,
    p_banco: dados.banco,
    p_agencia: dados.agencia,
    p_conta: dados.conta,
  })
  if (error?.code === '23514') return { dados: null, erro: 'Confira a agência e a conta: só os números e o dígito (ex.: 00000-0). Nada foi salvo.' }
  return error ? falha(error) : ok(data as PagamentoGravado)
}
