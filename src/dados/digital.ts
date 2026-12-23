// A digital ou o rosto do aparelho, para quem tem perfil de acesso ou preside a igreja (#99, tela 23.10). A chave fica no
// aparelho e na Auth do Supabase; o banco guarda qual vale, confirma a sessão e corta o acesso (migração 20261223190000).
import { erroDaDigital } from '../utilitarios/digital'
import { cliente, falha, ok, type Resultado } from './cliente'
import type { Perfil } from './perfis'

export type AparelhoDaDigital = { id: string; aparelho: string; cadastrada_em: string; usada_em: string | null }

export type MinhaDigital =
  | { ligada: false }
  | {
      ligada: true
      /** o último dia para cadastrar */
      prazo_ate: string
      dias: number
      venceu: boolean
      /** tem perfil de acesso ou preside a igreja */
      obrigatoria: boolean
      /** esta sessão já passou pela digital */
      confirmada: boolean
      /** os perfis da pessoa, valendo ou não agora */
      perfis: Perfil[]
      aparelhos: AparelhoDaDigital[]
    }

export type SituacaoDaDigital = { pessoa_id: string; cadastrada: boolean; obrigatoria: boolean; posso_liberar: boolean }

/** Na tela de entrar: mostra o botão da digital? Sem resposta (ou no banco antigo), não mostra. */
export async function digitalLigada(): Promise<boolean> {
  const { data, error } = await cliente().rpc('digital_ligada')
  return !error && data === true
}

/** Cadastra a digital deste aparelho; a sessão aberta já fica confirmada. */
export async function cadastrarDigital(aparelho: string): Promise<Resultado<null>> {
  const antes = await cliente().rpc('preparar_digital')
  if (antes.error) return falha(antes.error)
  const chave = await cliente().auth.registerPasskey()
  if (chave.error) return { dados: null, erro: erroDaDigital(chave.error) }
  const { error } = await cliente().rpc('cadastrar_digital', { p_chave: chave.data.id, p_aparelho: aparelho })
  return error ? falha(error) : ok(null)
}

/** Entra (ou confirma quem já entrou com a senha) com a digital. A sessão se confirma ao ler a conta (dados/perfis.ts). */
export async function entrarComDigital(): Promise<Resultado<null>> {
  const { error } = await cliente().auth.signInWithPasskey()
  return error ? { dados: null, erro: erroDaDigital(error) } : ok(null)
}

/** Tira a digital de um dos meus aparelhos. */
export async function tirarDigital(id: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('tirar_digital', { p_id: id })
  return error ? falha(error) : ok(null)
}

/** Quem já cadastrou (só a secretaria e a presidência). */
export async function situacaoDasDigitais(pessoas: readonly string[]): Promise<Resultado<SituacaoDaDigital[]>> {
  const { data, error } = await cliente().rpc('situacao_das_digitais', { p_pessoas: [...new Set(pessoas)] })
  return error ? falha(error) : ok((data as SituacaoDaDigital[] | null) ?? [])
}

/** "Perdeu o celular?": as digitais de antes deixam de valer, e a pessoa sai de todos os aparelhos. */
export async function liberarDigital(pessoaId: string, motivo: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('liberar_digital', { p_pessoa_id: pessoaId, p_motivo: motivo })
  return error ? falha(error) : ok(null)
}
