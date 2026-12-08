// A busca da igreja (rodada 39, tela 9.26, aprovada pelo presidente em 08/12/2026): uma busca só, no servidor, para o
// "Quero me associar", a troca de igreja e a secretaria ligando o ministro "em regularização"
// (supabase/migrations/20261208150000_busca_da_igreja.sql). O CNPJ só serve para achar: ele volta só para a secretaria
// e a presidência, com a situação da igreja.
import type { JeitoDeAchar } from '../utilitarios/buscaDeIgreja'
import { cliente, falha, ok, type Resultado } from './cliente'
import type { NivelIgreja } from './igrejas'

export type IgrejaAchada = {
  id: string
  nome: string
  sigla: string | null
  bairro: string | null
  achada_por: JeitoDeAchar
  parecido: boolean
  /** o nome conhecido que bateu (quando achada por ele) */
  nome_conhecido: string | null
  /** só para a secretaria e a presidência */
  cnpj: string | null
  /** só para a secretaria e a presidência */
  situacao: NivelIgreja | null
}

/** Procura a igreja pelo CNPJ inteiro, pela sigla, pelo nome ou pelo nome conhecido (no máximo 20). */
export async function buscarIgrejas(texto: string): Promise<Resultado<IgrejaAchada[]>> {
  const { data, error } = await cliente().rpc('buscar_igrejas', { p_texto: texto })
  return error ? falha(error) : ok((data ?? []) as IgrejaAchada[])
}

/** Grava a lista inteira dos nomes pelos quais a igreja é conhecida (a secretaria, a presidência ou quem preside). */
export async function salvarNomesConhecidos(igrejaId: string, nomes: readonly string[]): Promise<Resultado<string[]>> {
  const { data, error } = await cliente().rpc('salvar_nomes_conhecidos', { p_igreja_id: igrejaId, p_nomes: [...nomes] })
  return error ? falha(error) : ok((data ?? []) as string[])
}

/** O prazo para ligar a igreja escrita no pedido (aaaa-mm-dd): o "Seguir com o nome que escrevi" mostra a data. */
export async function prazoLigarIgreja(): Promise<Resultado<string | null>> {
  const { data, error } = await cliente().rpc('prazo_ligar_igreja')
  return error ? falha(error) : ok((data as string | null) ?? null)
}
