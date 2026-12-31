// S6-04 (LGPD, decisão do presidente de 25/11/2026): a tesouraria e o Conselho Fiscal veem só o nome e o número do
// ministro, e só de quem tem cobrança ou lançamento. Eles não leem mais a tabela das pessoas: os nomes do Financeiro
// e do Conselho Fiscal vêm da função nomes_no_financeiro, numa consulta à parte (src/utilitarios/nomes.ts junta). Ela
// segue a regra da visão vw_pessoas_financeiro, mas confere só os ids pedidos (#222).
import { emLotes } from '../utilitarios/nomes'
import { cliente, falha, ok, type Resultado } from './cliente'

/** Até 500 ids por consulta (o servidor devolve no máximo mil linhas: max_rows, em supabase/config.toml). */
const POR_CONSULTA = 500

/** Os nomes dos ids pedidos (os que o banco não mostra a quem pede ficam de fora). */
export async function nomesNoFinanceiro(ids: readonly string[]): Promise<Resultado<Map<string, string>>> {
  const nomes = new Map<string, string>()
  for (const lote of emLotes(ids, POR_CONSULTA)) {
    const { data, error } = await cliente().rpc('nomes_no_financeiro', { p_ids: lote })
    if (error) return falha(error)
    for (const p of data as { id: string; nome: string }[]) nomes.set(p.id, p.nome)
  }
  return ok(nomes)
}
