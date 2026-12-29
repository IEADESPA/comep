import { cliente, ehBancoNaoPreparado } from './cliente'
import type { MinhaExclusao } from './privacidade'

// Mesma lista do tipo "perfil_acesso" no banco (supabase/migrations).
export const PERFIS = [
  'ministro',
  'presidente_igreja',
  'secretaria',
  'tesouraria',
  'presidencia',
  'admin_tecnico',
  'conselho_fiscal',
] as const

/**
 * `secretario_igreja` é calculado, não se concede: o secretário da diretoria da igreja a quem quem preside deu o acesso
 * (rodada 36). Abre para ele Minha igreja, só com a aba Ministros. Vem de `minhas_igrejas_para_editar`.
 * `tesouraria_igreja` também é calculado: o ministro a quem quem preside deu o acesso "Recibos" (rodada 43, R1). Abre
 * para ele Minha igreja, só com a aba Recibos. Vem de `minhas_igrejas_dos_recibos`.
 */
export type Perfil = (typeof PERFIS)[number] | 'secretario_igreja' | 'tesouraria_igreja'

export const NOME_DO_PERFIL: Record<Perfil, string> = {
  ministro: 'Ministro',
  presidente_igreja: 'Presidente de igreja',
  secretario_igreja: 'Secretário de igreja, com acesso',
  tesouraria_igreja: 'Tesouraria de igreja, com acesso',
  secretaria: 'Secretaria',
  tesouraria: 'Tesouraria',
  presidencia: 'Presidência',
  admin_tecnico: 'Administrador técnico',
  conselho_fiscal: 'Conselho Fiscal',
}

export type MinhaConta = {
  pessoaId: string
  nome: string
  perfis: Perfil[]
  /** as igrejas em que a pessoa é parte no pagamento: outra pessoa registra e desfaz (#173). Vem de `igrejas_em_que_sou_parte` */
  igrejasEmQueSouParte: string[]
  /** saiu do COMEP e espera a exclusão dos dados: o sistema abre só a página dela (o banco recusa o resto) */
  saiu?: MinhaExclusao | null
}

export type ResultadoConta =
  | { tipo: 'ok'; conta: MinhaConta }
  | { tipo: 'sem_cadastro' }
  | { tipo: 'banco_nao_preparado' }
  | { tipo: 'erro'; mensagem: string }

type LinhaPessoa = {
  id: string
  nome: string
  perfis_acesso: { perfil: Perfil }[]
}

const CADASTRO_NAO_CHEGOU = 'Não foi possível carregar o seu cadastro. Tente de novo em instantes.'

/** O banco antigo, ainda sem a função (PGRST202, no PostgREST; 42883, no Postgres). */
function ehFuncaoQueFalta(codigo: string | undefined): boolean {
  return codigo === 'PGRST202' || codigo === '42883'
}

/** Busca o cadastro e os perfis de quem está logado. O banco (RLS) só devolve o que a pessoa pode ver. */
export async function buscarMinhaConta(usuarioId: string): Promise<ResultadoConta> {
  const { data, error } = await cliente()
    .from('pessoas')
    .select('id, nome, perfis_acesso(perfil)')
    .eq('usuario_id', usuarioId)
    .is('arquivado_em', null)
    .is('perfis_acesso.arquivado_em', null)
    .maybeSingle<LinhaPessoa>()

  if (error) {
    if (ehBancoNaoPreparado(error.code)) return { tipo: 'banco_nao_preparado' }
    return { tipo: 'erro', mensagem: CADASTRO_NAO_CHEGOU }
  }
  if (!data) return { tipo: 'sem_cadastro' }

  // Os que valem hoje, dados à mão (na data) e do cargo (mandato em vigor), quem diz é o banco (#102); se ele ainda não tiver
  // a função, ficam os dados à mão.
  // O secretário da igreja com o acesso de quem preside (rodada 36) ganha o perfil calculado `secretario_igreja`; quem
  // tem o acesso "Recibos" (rodada 43), o `tesouraria_igreja`.
  const [osQueValem, editar, recibos, parte] = await Promise.all([
    cliente().rpc('meus_perfis'),
    cliente().rpc('minhas_igrejas_para_editar'),
    cliente().rpc('minhas_igrejas_dos_recibos'),
    cliente().rpc('igrejas_em_que_sou_parte'),
  ])
  // Outro erro (sem internet, ou o servidor não respondeu a tempo): a conta fica em erro, com o "Tentar de novo". Com os
  // perfis a menos, o menu encolheria e o módulo aberto mostraria "Sem acesso" de engano (portão do tempo limite, I-2).
  if ([osQueValem.error, editar.error, recibos.error, parte.error].some((e) => e && !ehFuncaoQueFalta(e.code))) return { tipo: 'erro', mensagem: CADASTRO_NAO_CHEGOU }
  const valem = osQueValem.error ? data.perfis_acesso.map((p) => p.perfil) : ((osQueValem.data as string[] | null) ?? [])
  const perfis = new Set<Perfil>(PERFIS.filter((p) => valem.includes(p)))
  // quem preside igreja suspensa há mais de 30 dias não tem o perfil no banco, mas continua a ver a "Minha igreja" e os recibos
  if (data.perfis_acesso.some((p) => p.perfil === 'presidente_igreja')) perfis.add('presidente_igreja')
  if (!editar.error && ((editar.data as { papel: string }[] | null) ?? []).some((i) => i.papel === 'secretario')) perfis.add('secretario_igreja')
  if (!recibos.error && ((recibos.data as { papel: string }[] | null) ?? []).some((i) => i.papel === 'recibos')) perfis.add('tesouraria_igreja')

  // Só quem está sem perfil nenhum pode estar na página única dos 30 dias (23.8); aos outros, nem se pergunta
  let saiu: MinhaExclusao | null = null
  if (perfis.size === 0) {
    const { data: exclusao, error: naoVeio } = await cliente().rpc('minha_exclusao')
    if (naoVeio && !ehFuncaoQueFalta(naoVeio.code)) return { tipo: 'erro', mensagem: CADASTRO_NAO_CHEGOU }
    if ((exclusao as MinhaExclusao | null)?.so_esta_pagina) saiu = exclusao as MinhaExclusao
  }

  return {
    tipo: 'ok',
    conta: {
      pessoaId: data.id,
      nome: data.nome,
      perfis: [...perfis],
      igrejasEmQueSouParte: parte.error ? [] : ((parte.data as string[] | null) ?? []),
      saiu,
    },
  }
}
