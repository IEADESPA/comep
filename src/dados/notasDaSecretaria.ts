// As notas da secretaria sobre o ministro (rodada 38, 13.11, aprovada em 27/11/2026): o recado (o ministro vê, no
// Meu pedido e na ficha) e a anotação interna (só a secretaria e a presidência). Só se acrescentam: a mais nova de
// cada tipo vale; nada se muda nem se apaga. O banco confere quem escreve e quem lê
// (supabase/migrations/20261127140100_fila_dos_pedidos.sql).
import { cliente, falha, ok, type Resultado } from './cliente'

export type TipoNota = 'recado' | 'anotacao'

export type NotaDaSecretaria = {
  id: string
  tipo: TipoNota
  texto: string
  criado_em: string
  /** quem escreveu (vazio para quem não pode ler o cadastro de quem escreveu) */
  autor: { nome: string } | null
}

export const TAMANHO_DA_NOTA = 1000

/** As notas sobre a pessoa, da mais nova para a mais antiga (o ministro recebe só os recados dele). */
export async function notasDaPessoa(pessoaId: string): Promise<Resultado<NotaDaSecretaria[]>> {
  const { data, error } = await cliente()
    .from('notas_da_secretaria')
    .select('id, tipo, texto, criado_em, autor:pessoas!notas_da_secretaria_por_fkey(nome)')
    .eq('pessoa_id', pessoaId)
    .is('arquivado_em', null)
    .order('criado_em', { ascending: false })
    .returns<NotaDaSecretaria[]>()
  return error ? falha(error) : ok(data)
}

/** A mais nova de cada tipo (a que vale). */
export function notaQueVale(notas: readonly NotaDaSecretaria[], tipo: TipoNota): NotaDaSecretaria | null {
  return notas.find((n) => n.tipo === tipo) ?? null
}

/** Escreve uma nota nova (texto vazio não grava nada). */
export async function escreverNota(pessoaId: string, pedidoId: string | null, tipo: TipoNota, texto: string): Promise<Resultado<null>> {
  const limpo = texto.trim()
  if (!limpo) return ok(null)
  const { error } = await cliente().from('notas_da_secretaria').insert({ pessoa_id: pessoaId, pedido_id: pedidoId, tipo, texto: limpo })
  return error ? falha(error) : ok(null)
}
