// A auditoria: o que cada um criou, mudou e arquivou (Administração › Auditoria; a presidência e o administrador técnico).
import type { Parte } from '../estado/useEmPartes'
import { cliente, falha, ok, type Resultado } from './cliente'

export type RegistroAuditoria = {
  id: number
  tabela: string
  registro_id: string | null
  operacao: 'INSERT' | 'UPDATE' | 'DELETE'
  dados_antes: Record<string, unknown> | null
  dados_depois: Record<string, unknown> | null
  usuario_id: string | null
  ocorrido_em: string
}

export type RegistroLido = RegistroAuditoria & {
  /** o nome de quem fez; null quando quem lê não pode ver o nome, ou quando foi o sistema */
  quem: string | null
  /** o nome da pessoa a quem o registro se refere, pelo id dela */
  nomes: Record<string, string>
}

const POR_PARTE = 30

/**
 * Os registros seguintes ao último já lido (`antesDe`, o número dele; null: do mais novo). Pelo número, e não pela
 * posição: o registro que entra no meio do "Carregar mais" não empurra os outros.
 */
export async function listarAuditoria(tabela: string, antesDe: number | null): Promise<Resultado<Parte<RegistroLido>>> {
  let consulta = cliente()
    .from('auditoria')
    .select('id, tabela, registro_id, operacao, dados_antes, dados_depois, usuario_id, ocorrido_em')
    .order('id', { ascending: false })
    .limit(POR_PARTE + 1) // um a mais, para saber se há mais
  if (antesDe !== null) consulta = consulta.lt('id', antesDe)
  if (tabela) consulta = consulta.eq('tabela', tabela)

  const { data, error } = await consulta.returns<RegistroAuditoria[]>()
  if (error) return falha(error)

  const registros = data.slice(0, POR_PARTE)
  const unicos = (lista: unknown[]) => [...new Set(lista.filter((v): v is string => typeof v === 'string'))]
  const usuarios = unicos(registros.map((r) => r.usuario_id))
  const idsPessoas = unicos(registros.map((r) => (r.dados_depois ?? r.dados_antes)?.pessoa_id))

  const [quemFez, aQuem] = await Promise.all([
    usuarios.length ? cliente().from('pessoas').select('usuario_id, nome').in('usuario_id', usuarios) : null,
    idsPessoas.length ? cliente().from('pessoas').select('id, nome').in('id', idsPessoas) : null,
  ])
  const quem = new Map((quemFez?.data ?? []).map((p) => [p.usuario_id as string, p.nome as string]))
  const nomes = Object.fromEntries((aQuem?.data ?? []).map((p) => [p.id as string, p.nome as string]))

  return ok({
    itens: registros.map((r) => ({ ...r, quem: (r.usuario_id && quem.get(r.usuario_id)) || null, nomes })),
    temMais: data.length > POR_PARTE,
  })
}
