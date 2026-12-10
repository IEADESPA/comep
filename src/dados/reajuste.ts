// O reajuste das cobranças em aberto (issue #136; a 10.13 da rodada 42): o aviso e os reajustes do exercício, a prévia
// (nada muda), o reajuste e, para o associado, o "era" das suas cobranças. O banco confere o papel de quem chama.
import type { MeusReajustes, PreviaDoReajuste, SituacaoDosReajustes } from '../utilitarios/reajusteDasCobrancas'
import { cliente, falha, ok, type Resultado } from './cliente'

/** Os valores novos do exercício, o que ainda está no valor antigo e os reajustes feitos. */
export async function situacaoDosReajustes(exercicio: number): Promise<Resultado<SituacaoDosReajustes>> {
  const { data, error } = await cliente().rpc('situacao_dos_reajustes', { p_exercicio: exercicio })
  return error ? falha(error) : ok(data as SituacaoDosReajustes)
}

/** A prévia do reajuste do valor novo (a vigência), a partir do mês escolhido. Nada muda. */
export async function previaDoReajuste(vigenteDesde: string, aPartirDe: string): Promise<Resultado<PreviaDoReajuste>> {
  const { data, error } = await cliente().rpc('previa_do_reajuste', { p_vigente_desde: vigenteDesde, p_a_partir_de: aPartirDe })
  return error ? falha(error) : ok(data as PreviaDoReajuste)
}

export type ReajusteRegistrado = { id: string; cobrancas: number; associados: number; diferenca: number; avisados: number }

/** Reajusta as cobranças em aberto ao valor novo, a partir do mês escolhido (um ato só, com os avisos no sino). */
export async function reajustarCobrancas(vigenteDesde: string, aPartirDe: string): Promise<Resultado<ReajusteRegistrado>> {
  const { data, error } = await cliente().rpc('reajustar_cobrancas', { p_vigente_desde: vigenteDesde, p_a_partir_de: aPartirDe })
  return error ? falha(error) : ok(data as ReajusteRegistrado)
}

/** As cobranças reajustadas de quem está no sistema, no exercício (o "era" e o último reajuste). */
export async function meusReajustes(exercicio: number): Promise<Resultado<MeusReajustes>> {
  const { data, error } = await cliente().rpc('meus_reajustes', { p_exercicio: exercicio })
  return error ? falha(error) : ok(data as MeusReajustes)
}
