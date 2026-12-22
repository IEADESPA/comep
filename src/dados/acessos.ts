// Perfis de acesso (tela da presidência) e auditoria.
import type { Candidato, LinhaPerfil, PrazosDosPerfis } from '../utilitarios/perfisAMao'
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

/** A data de cada perfil dado à mão que está valendo, o fim do mandato e a data máxima (só a presidência). */
export async function prazosDosPerfis(): Promise<Resultado<PrazosDosPerfis>> {
  const { data, error } = await cliente().rpc('prazos_dos_perfis')
  return error ? falha(error) : ok(data as PrazosDosPerfis)
}

/**
 * Os perfis dados à mão que estão valendo (os da diretoria, do Conselho Fiscal e o de administrador técnico), com
 * quem deu e quando. Os perfis automáticos (Ministro e Presidente de igreja) ficam de fora: eles vêm do cadastro e
 * encheriam a lista com todos os associados (S9-05). Vem tudo, de mil em mil, sem corte. O que venceu não aparece: quem diz
 * é o banco, com a data de cada um.
 */
export async function listarPerfisDadosAMao(): Promise<Resultado<{ linhas: LinhaPerfil[]; prazos: PrazosDosPerfis }>> {
  const prazos = await prazosDosPerfis()
  if (prazos.erro !== null) return prazos
  const prazoDe = new Map(prazos.dados.perfis.map((p) => [p.id, p]))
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
  const valendo = r.dados.filter((l) => l.perfil === 'admin_tecnico' || prazoDe.has(l.id))

  // quem deu: o login de quem criou a linha; sem ele, foi o dono do banco (na instalação)
  const logins = [...new Set(valendo.map((l) => l.criado_por).filter((u): u is string => Boolean(u)))]
  const nomes = new Map<string, string>()
  if (logins.length) {
    const quem = await cliente().from('pessoas').select('usuario_id, nome').in('usuario_id', logins)
    if (quem.error) return falha(quem.error)
    for (const p of quem.data ?? []) nomes.set(p.usuario_id as string, p.nome as string)
  }

  return ok({
    prazos: prazos.dados,
    linhas: valendo.map((l) => ({
      id: l.id,
      perfil: l.perfil,
      criado_em: l.criado_em,
      quemDeu: l.criado_por ? (nomes.get(l.criado_por) ?? 'outra pessoa') : null,
      pessoa: {
        id: l.pessoas.id,
        nome: l.pessoas.nome,
        associadoAtivo: l.pessoas.associados.some((a) => a.situacao === 'ativo'),
      },
      prazo: prazoDe.get(l.id) ?? null,
    })),
  })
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

/** Dá o perfil até a data (só a presidência; o motivo fica na auditoria; a pessoa é avisada no sino). */
export async function darPerfil(pessoaId: string, perfil: Perfil, motivo: string, ate: string): Promise<Resultado<string>> {
  const { data, error } = await cliente().rpc('dar_perfil', { p_pessoa_id: pessoaId, p_perfil: perfil, p_motivo: motivo, p_ate: ate })
  return error ? falha(error, 'Esta pessoa já tem esse perfil.') : ok(data as string)
}

/** Muda até quando vai o perfil (só a presidência, e nunca o próprio; o motivo fica na auditoria; a pessoa é avisada). */
export async function mudarDataDoPerfil(perfilAcessoId: string, ate: string, motivo: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('mudar_data_do_perfil', { p_perfil_id: perfilAcessoId, p_ate: ate, p_motivo: motivo })
  return error ? falha(error) : ok(null)
}

/** Tira o perfil (só a presidência; o motivo fica na auditoria). */
export async function tirarPerfil(perfilAcessoId: string, motivo: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('tirar_perfil', { p_perfil_id: perfilAcessoId, p_motivo: motivo })
  return error ? falha(error) : ok(null)
}
