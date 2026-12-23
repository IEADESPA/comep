// Administração › Perfis de acesso (rodada 38, perfis-2, 32.1, aprovada em 27/11/2026; com data, tela 32.3, aprovada em
// 22/12/2026, issue #102): as contas da tela, sem banco. Todo perfil da diretoria e do Conselho Fiscal dado à mão tem data,
// e quem faz valer é o banco (interno.perfil_vale). O "Administrador técnico" não se dá pela tela (pergunta 11).
import type { Area } from '../componentes/Icone'
import type { Perfil } from '../dados/perfis'
import { contemTexto, formatarData, formatarDataDeInstante } from './formatos.ts'
import { diasEntre } from './regularizacao.ts'

/** A data de um perfil dado à mão, como o banco a vê (prazos_dos_perfis). */
export type PrazoDoPerfil = {
  id: string
  pessoa_id: string
  nome: string
  perfil: Perfil
  /** o último dia em que vale; null = ainda sem data */
  valido_ate: string | null
  /** chega a data, e o acesso continua: o último de Presidência, ou o cargo em vigor que dá o mesmo perfil */
  nao_sai: boolean
  /** a Presidência que passou da data e hoje não vale: volta a valer se ninguém presidir pelo cargo */
  guardada: boolean
  /** deixou o cargo, e a presidência ainda não decidiu */
  deixou: { cargo: string; em: string } | null
}

export type PrazosDosPerfis = {
  hoje: string
  /** o dia até quando a presidência marca a data de quem está sem */
  marcar_ate: string
  /** null = o fim do mandato da Diretoria não está registrado */
  fim_do_mandato: string | null
  data_maxima: string
  /** até quando vale quem ficar sem data, e se essa data é o fim do mandato */
  sem_data_ate: string
  sem_data_no_mandato: boolean
  perfis: PrazoDoPerfil[]
}

/** Uma linha da lista: um perfil dado à mão que está valendo, ou a Presidência guardada. */
export type LinhaPerfil = {
  id: string
  perfil: Perfil
  /** quando foi dado (instante) */
  criado_em: string
  /** o nome de quem deu; null = na instalação, pelo dono do banco */
  quemDeu: string | null
  pessoa: { id: string; nome: string; associadoAtivo: boolean }
  /** null = não tem data (o Administrador técnico) */
  prazo: PrazoDoPerfil | null
}

/** Quem pode receber um perfil pela tela: associado ativo que já tem acesso ao sistema. */
export type Candidato = { id: string; nome: string; email: string | null; numeroRegistro: number | null }

export const MOTIVO_CURTO = 'Escreva o motivo (de 3 a 500 letras): ele fica na auditoria.'

/** Quantos dias antes a pessoa e a presidência são avisadas (o banco avisa com a mesma conta). */
const DIAS_DO_AVISO = 7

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

/** "vence hoje", "vence amanhã", "vence em 5 dias"; null se ainda falta mais do que os dias do aviso. */
function venceEm(ate: string, hoje: string): string | null {
  const dias = diasEntre(hoje, ate)
  if (dias > DIAS_DO_AVISO) return null
  return dias <= 0 ? 'vence hoje' : dias === 1 ? 'vence amanhã' : `vence em ${dias} dias`
}

/** A coluna "Até quando": a data e, embaixo, o que ela pede, na cor do assunto. `minha`: ninguém muda a própria data. */
export function prazoDaLinha(l: Pick<LinhaPerfil, 'prazo'>, hoje: string, minha = false): { ate: string; aviso: string | null; area: Area | null } {
  const p = l.prazo
  if (!p) return { ate: 'sem prazo', aviso: null, area: null }
  if (p.guardada) return { ate: 'guardada', aviso: 'só vale se ninguém presidir', area: null }
  if (!p.valido_ate) return minha ? { ate: 'sem data', aviso: null, area: null } : { ate: 'sem data', aviso: 'marque a data', area: 'eventos' }
  const ate = `até ${formatarData(p.valido_ate)}`
  if (p.deixou) return { ate, aviso: 'deixou o cargo', area: 'pessoas' }
  const vence = venceEm(p.valido_ate, hoje)
  if (vence && p.nao_sai) return { ate, aviso: 'não sai sozinho', area: null }
  return { ate, aviso: vence, area: vence ? 'eventos' : null }
}

/** A faixa de quem ainda está sem data (a frase inteira e a curta, do celular); null se não há o que marcar. */
export function faixaSemData(prazos: PrazosDosPerfis, eu: string | null): { forte: string; texto: string; forteCurto: string; textoCurto: string } | null {
  const sem = prazos.perfis.filter((p) => !p.valido_ate && p.pessoa_id !== eu)
  if (sem.length === 0 || prazos.hoje > prazos.marcar_ate) return null
  const um = sem.length === 1
  const quem = sem.length > 2 ? '' : `: ${sem.map((p) => `${p.nome}, ${NOME[p.perfil]}`).join(', e ')}`
  const ate = formatarData(prazos.sem_data_ate)
  const marque = `Marque até ${formatarData(prazos.marcar_ate)}`
  return {
    forte: `${um ? '1 perfil ainda está' : `${sem.length} perfis ainda estão`} sem data${quem}.`,
    texto: `${marque}. Quem ficar sem data passa a valer até ${prazos.sem_data_no_mandato ? 'o fim do mandato, ' : ''}${ate}.`,
    forteCurto: `${um ? '1 perfil está' : `${sem.length} perfis estão`} sem data.`,
    textoCurto: `${marque}; depois, vale ${prazos.sem_data_no_mandato ? 'o fim do mandato, ' : 'até '}${ate}.`,
  }
}

/** O que está errado na data escolhida; null se ela serve (o banco confere de novo). */
export function problemaNaData(data: string, prazos: PrazosDosPerfis): string | null {
  if (!data) return 'Escolha a data.'
  return data < prazos.hoje || data > prazos.data_maxima ? `Escolha uma data de hoje até ${formatarData(prazos.data_maxima)}.` : null
}

export type AvisoDoPerfil = { id: string; deixou: boolean; forte: string; texto: string }

/** O "Precisa de você" da presidência: quem deixou o cargo e, depois, quem vence nos próximos dias. O próprio, não. */
export function avisosDosPerfis(prazos: Pick<PrazosDosPerfis, 'hoje' | 'perfis'>, eu: string): AvisoDoPerfil[] {
  const itens: AvisoDoPerfil[] = []
  for (const p of prazos.perfis) {
    if (p.pessoa_id === eu || !p.valido_ate || p.guardada) continue
    const ate = formatarData(p.valido_ate)
    const vence = venceEm(p.valido_ate, prazos.hoje)
    if (p.deixou) {
      const texto = `O perfil ${NOME[p.perfil]}, dado à mão, ${p.nao_sai ? 'não sai sozinho' : `sai sozinho em ${ate}`}.`
      itens.push({ id: p.id, deixou: true, forte: `${p.nome} deixou o cargo de ${p.deixou.cargo}.`, texto })
    } else if (vence && !p.nao_sai) {
      itens.push({ id: p.id, deixou: false, forte: `O perfil de ${p.nome} ${vence}.`, texto: `${NOME[p.perfil]}, até ${ate}. A pessoa também foi avisada.` })
    }
  }
  return itens.sort((a, b) => Number(b.deixou) - Number(a.deixou))
}

/** O primeiro nome, sem o título ("Ir. Lucas Moraes" → "Lucas"). */
export function nomeCurto(nome: string): string {
  const partes = nome.trim().split(/\s+/)
  const semTitulo = partes.filter((p) => !/^(pr|pra|ir|ev|pb|dc|miss|bp|rev)\.?$/i.test(p))
  return semTitulo[0] ?? partes[0] ?? nome
}
