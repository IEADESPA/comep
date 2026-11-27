// Perfis de acesso (tela da presidência) e auditoria.
import type { Candidato, LinhaPerfil } from '../utilitarios/perfisAMao'
import { PERFIS_NA_LISTA } from '../utilitarios/perfisAMao'
import { cliente, falha, ok, todasAsLinhas, type Resultado } from './cliente'
import type { Perfil } from './perfis'

// ---------- Perfis de acesso (rodada 38, perfis-2) ----------

type LinhaDoBanco = {
  id: string
  perfil: Perfil
  criado_em: string
  criado_por: string | null
  pessoas: { id: string; nome: string; associados: { situacao: string }[] }
}

/**
 * Os perfis dados à mão que estão valendo (os da diretoria, do Conselho Fiscal e o de administrador técnico), com
 * quem deu e quando. Os perfis automáticos (Ministro e Presidente de igreja) ficam de fora: eles vêm do cadastro e
 * encheriam a lista com todos os associados (S9-05). Vem tudo, de mil em mil, sem corte.
 */
export async function listarPerfisDadosAMao(): Promise<Resultado<LinhaPerfil[]>> {
  const r = await todasAsLinhas((de, ate) =>
    cliente()
      .from('perfis_acesso')
      .select('id, perfil, criado_em, criado_por, pessoas!inner(id, nome, associados(situacao))')
      .is('arquivado_em', null)
      .in('perfil', [...PERFIS_NA_LISTA])
      .is('pessoas.arquivado_em', null)
      .is('pessoas.associados.arquivado_em', null)
      .order('criado_em')
      .order('id')
      .range(de, ate)
      .returns<LinhaDoBanco[]>(),
  )
  if (r.erro !== null) return r

  // quem deu: o login de quem criou a linha; sem ele, foi o dono do banco (na instalação)
  const logins = [...new Set(r.dados.map((l) => l.criado_por).filter((u): u is string => Boolean(u)))]
  const nomes = new Map<string, string>()
  if (logins.length) {
    const quem = await cliente().from('pessoas').select('usuario_id, nome').in('usuario_id', logins)
    if (quem.error) return falha(quem.error)
    for (const p of quem.data ?? []) nomes.set(p.usuario_id as string, p.nome as string)
  }

  return ok(
    r.dados.map((l) => ({
      id: l.id,
      perfil: l.perfil,
      criado_em: l.criado_em,
      quemDeu: l.criado_por ? (nomes.get(l.criado_por) ?? 'outra pessoa') : null,
      pessoa: {
        id: l.pessoas.id,
        nome: l.pessoas.nome,
        associadoAtivo: l.pessoas.associados.some((a) => a.situacao === 'ativo'),
      },
    })),
  )
}

type CandidatoDoBanco = { id: string; nome: string; email: string | null; associados: { numero_registro: number | null }[] }

/** Quem pode receber um perfil pela tela: associado ativo que já tem acesso ao sistema (login). Todos, sem corte. */
export async function listarQuemPodeReceber(): Promise<Resultado<Candidato[]>> {
  const r = await todasAsLinhas((de, ate) =>
    cliente()
      .from('pessoas')
      .select('id, nome, email, associados!inner(numero_registro)')
      .is('arquivado_em', null)
      .not('usuario_id', 'is', null)
      .eq('associados.situacao', 'ativo')
      .is('associados.arquivado_em', null)
      .order('nome')
      .order('id')
      .range(de, ate)
      .returns<CandidatoDoBanco[]>(),
  )
  if (r.erro !== null) return r
  return ok(r.dados.map((p) => ({ id: p.id, nome: p.nome, email: p.email, numeroRegistro: p.associados[0]?.numero_registro ?? null })))
}

/** Dá o perfil (só a presidência; o motivo fica na auditoria; a pessoa é avisada no sino). */
export async function darPerfil(pessoaId: string, perfil: Perfil, motivo: string): Promise<Resultado<string>> {
  const { data, error } = await cliente().rpc('dar_perfil', { p_pessoa_id: pessoaId, p_perfil: perfil, p_motivo: motivo })
  return error ? falha(error, 'Esta pessoa já tem esse perfil.') : ok(data as string)
}

/** Tira o perfil (só a presidência; o motivo fica na auditoria). */
export async function tirarPerfil(perfilAcessoId: string, motivo: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('tirar_perfil', { p_perfil_id: perfilAcessoId, p_motivo: motivo })
  return error ? falha(error) : ok(null)
}

// ---------- Auditoria ----------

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

export type PaginaAuditoria = {
  registros: RegistroAuditoria[]
  /** Nome de quem fez cada alteração, pelo id do login */
  nomes: Record<string, string>
  /** Nome da pessoa a quem o registro se refere (títulos, vínculos, associados), pelo id da pessoa */
  pessoas: Record<string, string>
  temMais: boolean
}

const POR_PAGINA = 30

export async function listarAuditoria(tabela: string, pagina: number): Promise<Resultado<PaginaAuditoria>> {
  let consulta = cliente()
    .from('auditoria')
    .select('id, tabela, registro_id, operacao, dados_antes, dados_depois, usuario_id, ocorrido_em')
    .order('id', { ascending: false })
    .range(pagina * POR_PAGINA, pagina * POR_PAGINA + POR_PAGINA) // um a mais, para saber se há próxima página
  if (tabela) consulta = consulta.eq('tabela', tabela)

  const { data, error } = await consulta.returns<RegistroAuditoria[]>()
  if (error) return falha(error)

  const registros = data.slice(0, POR_PAGINA)
  const unicos = (lista: unknown[]) => [...new Set(lista.filter((v): v is string => typeof v === 'string'))]
  const usuarios = unicos(registros.map((r) => r.usuario_id))
  const idsPessoas = unicos(registros.map((r) => (r.dados_depois ?? r.dados_antes)?.pessoa_id))

  const [quemFez, aQuem] = await Promise.all([
    usuarios.length ? cliente().from('pessoas').select('usuario_id, nome').in('usuario_id', usuarios) : null,
    idsPessoas.length ? cliente().from('pessoas').select('id, nome').in('id', idsPessoas) : null,
  ])
  const nomes: Record<string, string> = {}
  for (const p of quemFez?.data ?? []) nomes[p.usuario_id as string] = p.nome as string
  const pessoas: Record<string, string> = {}
  for (const p of aQuem?.data ?? []) pessoas[p.id as string] = p.nome as string

  return ok({ registros, nomes, pessoas, temMais: data.length > POR_PAGINA })
}
