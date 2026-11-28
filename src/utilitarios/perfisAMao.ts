// Administração › Perfis de acesso (rodada 38, perfis-2, 32.1, aprovada em 27/11/2026): as contas da tela, sem banco.
// No lançamento todo perfil da diretoria e do Conselho Fiscal é dado à mão, sem prazo (pergunta 10: a presidência
// revê a lista em 31/01/2027). O "Administrador técnico" não se dá pela tela (pergunta 11).
import type { Perfil } from '../dados/perfis'
import { contemTexto, formatarDataDeInstante } from './formatos.ts'

/** Uma linha da lista: um perfil dado à mão que está valendo. */
export type LinhaPerfil = {
  id: string
  perfil: Perfil
  /** quando foi dado (instante) */
  criado_em: string
  /** o nome de quem deu; null = na instalação, pelo dono do banco */
  quemDeu: string | null
  pessoa: { id: string; nome: string; associadoAtivo: boolean }
}

/** Quem pode receber um perfil pela tela: associado ativo que já tem acesso ao sistema. */
export type Candidato = { id: string; nome: string; email: string | null; numeroRegistro: number | null }

/** O dia da revisão da lista (pergunta 10 da rodada 38). */
export const REVISAO_DA_LISTA = '31/01/2027'

/** Os 4 perfis que a tela dá, com o que cada um libera (o desenho aprovado). */
export const PERFIS_DA_TELA: readonly { perfil: Perfil; nome: string; libera: string }[] = [
  { perfil: 'presidencia', nome: 'Presidência', libera: 'tudo, inclusive dar e tirar perfis' },
  { perfil: 'secretaria', nome: 'Secretaria', libera: 'ministros, pedidos, igrejas e configurações' },
  { perfil: 'tesouraria', nome: 'Tesouraria', libera: 'o Financeiro, o caixa e os recibos' },
  { perfil: 'conselho_fiscal', nome: 'Conselho Fiscal', libera: 'confere as contas de cada mês' },
]

/** Os perfis que aparecem na lista: os da tela e o Administrador técnico (dado pela IEADESPA, no banco). */
export const PERFIS_NA_LISTA: readonly Perfil[] = ['presidencia', 'secretaria', 'tesouraria', 'conselho_fiscal', 'admin_tecnico']

/** Se a linha tem o "Tirar". O Administrador técnico, só a IEADESPA dá e tira, pelo banco (decisão de 28/11/2026). */
export function tiraPelaTela(perfil: Perfil): boolean {
  return perfil !== 'admin_tecnico'
}

const NOME: Record<string, string> = {
  presidencia: 'Presidência',
  secretaria: 'Secretaria',
  tesouraria: 'Tesouraria',
  conselho_fiscal: 'Conselho Fiscal',
  admin_tecnico: 'Administrador técnico',
}

/** Por perfil (na ordem da tela) e, dentro dele, por data; o nome desempata. */
export function ordenarPerfis(linhas: readonly LinhaPerfil[]): LinhaPerfil[] {
  const posicao = (p: Perfil) => {
    const i = PERFIS_NA_LISTA.indexOf(p)
    return i < 0 ? PERFIS_NA_LISTA.length : i
  }
  return [...linhas].sort(
    (a, b) =>
      posicao(a.perfil) - posicao(b.perfil) ||
      a.criado_em.localeCompare(b.criado_em) ||
      a.pessoa.nome.localeCompare(b.pessoa.nome, 'pt-BR'),
  )
}

/** A busca da lista: pelo nome da pessoa ou pelo nome do perfil. Sem nada escrito, todas (nunca corta). */
export function filtrarPerfis(linhas: readonly LinhaPerfil[], termo: string): LinhaPerfil[] {
  if (!termo.trim()) return [...linhas]
  return linhas.filter((l) => contemTexto(l.pessoa.nome, termo) || contemTexto(NOME[l.perfil] ?? l.perfil, termo))
}

/** "Pr. Paulo Pereira, 01/12/2026" ou "na instalação, 01/12/2026" (o dia de Parauapebas). */
export function quemDeuTexto(l: Pick<LinhaPerfil, 'quemDeu' | 'criado_em'>): string {
  return `${l.quemDeu ?? 'na instalação'}, ${formatarDataDeInstante(l.criado_em)}`
}

/** O mesmo, para o leitor de tela, numa frase só: "Dado por Pr. Paulo Pereira, 01/12/2026" ou "Dado na instalação, ...". */
export function quemDeuLido(l: Pick<LinhaPerfil, 'quemDeu' | 'criado_em'>): string {
  return `${l.quemDeu ? 'Dado por' : 'Dado'} ${quemDeuTexto(l)}`
}

/**
 * O "Para quem": só depois de escrever alguma coisa, pelo nome ou pelo e-mail, até `maximo` pessoas, com o total
 * para a tela dizer "Mostrando 6 de 9".
 */
export function buscarCandidatos(
  candidatos: readonly Candidato[],
  termo: string,
  maximo: number,
): { mostrados: Candidato[]; total: number } {
  if (!termo.trim()) return { mostrados: [], total: 0 }
  const achados = candidatos.filter((c) => contemTexto(c.nome, termo) || contemTexto(c.email, termo))
  return { mostrados: achados.slice(0, maximo), total: achados.length }
}

/** "o acesso da secretaria", "o acesso do Conselho Fiscal"… (a confirmação de tirar). */
export function acessoQuePerde(perfil: Perfil): string {
  switch (perfil) {
    case 'presidencia':
      return 'o acesso da presidência'
    case 'secretaria':
      return 'o acesso da secretaria'
    case 'tesouraria':
      return 'o acesso da tesouraria'
    case 'conselho_fiscal':
      return 'o acesso do Conselho Fiscal'
    case 'admin_tecnico':
      return 'o acesso de administrador técnico'
    default:
      return 'esse acesso'
  }
}

/** O primeiro nome, sem o título ("Ir. Lucas Moraes" → "Lucas"). */
export function nomeCurto(nome: string): string {
  const partes = nome.trim().split(/\s+/)
  const semTitulo = partes.filter((p) => !/^(pr|pra|ir|ev|pb|dc|miss|bp|rev)\.?$/i.test(p))
  return semTitulo[0] ?? partes[0] ?? nome
}
