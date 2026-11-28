// S6-04 (LGPD, decisão do presidente de 25/11/2026): a tesouraria e o Conselho Fiscal veem só o nome e o número do
// ministro, e só de quem tem cobrança ou lançamento. Eles não leem mais a tabela das pessoas: os nomes do Financeiro
// e do Conselho Fiscal vêm da visão vw_pessoas_financeiro, numa consulta à parte (src/utilitarios/nomes.ts junta).
import { emLotes } from '../utilitarios/nomes'
import { cliente, falha, ok, type Resultado } from './cliente'

/** Até 100 ids por consulta (o endereço da consulta tem tamanho limitado). */
const POR_CONSULTA = 100

/** Os nomes dos ids pedidos (os que a visão não devolve ficam de fora). */
export async function nomesNoFinanceiro(ids: readonly string[]): Promise<Resultado<Map<string, string>>> {
  const nomes = new Map<string, string>()
  for (const lote of emLotes(ids, POR_CONSULTA)) {
    const { data, error } = await cliente()
      .from('vw_pessoas_financeiro')
      .select('id, nome')
      .in('id', lote)
      .returns<{ id: string; nome: string }[]>()
    if (error) return falha(error)
    for (const p of data) nomes.set(p.id, p.nome)
  }
  return ok(nomes)
}
