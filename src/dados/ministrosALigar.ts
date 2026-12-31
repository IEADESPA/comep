// O ministro aprovado com a igreja escrita (a regra de 27/11/2026): fica "em regularização" até a secretaria ligar a
// igreja ao cadastro dele, com prazo até a próxima AGO (28/04/2027). O banco guarda em
// ministros_a_ligar e mostra em vw_ministros_a_ligar (só os que esperam); a secretaria e a presidência veem todos, o
// ministro vê o dele (supabase/migrations/20261127140000_ministro_em_regularizacao.sql).
import { cliente, falha, ok, todasAsLinhas, type Resultado } from './cliente'

export type MinistroALigar = {
  pessoa_id: string
  nome: string
  numero_registro: number | null
  igreja_informada: string
  pastor_presidente: boolean
  funcao: string | null
  desde: string
  /** aaaa-mm-dd */
  prazo: string
  prazo_vencido: boolean
}

const CAMPOS = 'pessoa_id, nome, numero_registro, igreja_informada, pastor_presidente, funcao, desde, prazo, prazo_vencido'

/** A igreja que a pessoa escreveu e ainda espera ser ligada (null quando não espera). */
export async function igrejaALigarDe(pessoaId: string): Promise<Resultado<MinistroALigar | null>> {
  const { data, error } = await cliente().from('vw_ministros_a_ligar').select(CAMPOS).eq('pessoa_id', pessoaId).maybeSingle<MinistroALigar>()
  return error ? falha(error) : ok(data)
}

/** Todos os que esperam a ligação (a secretaria e a presidência), dos mais antigos para os mais novos. */
export async function listarMinistrosALigar(): Promise<Resultado<MinistroALigar[]>> {
  return todasAsLinhas((de, ate) =>
    cliente().from('vw_ministros_a_ligar').select(CAMPOS).order('desde').order('pessoa_id').range(de, ate).returns<MinistroALigar[]>(),
  )
}

/**
 * Liga a igreja ao cadastro do ministro (a tela 9.23, da frente da Igreja, chama esta função). A marca de pastor
 * presidente que ele pôs no pedido só vale com `confirmarPresidente`.
 */
export async function ligarMinistroAIgreja(pessoaId: string, igrejaId: string, confirmarPresidente: boolean): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('ligar_ministro_a_igreja', {
    p_pessoa_id: pessoaId,
    p_igreja_id: igrejaId,
    p_confirmar_presidente: confirmarPresidente,
  })
  return error ? falha(error) : ok(null)
}
