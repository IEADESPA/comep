// A auditoria: o que cada um criou, mudou e arquivou (Administração › Auditoria; a presidência e o administrador técnico).
import type { Parte } from '../estado/useEmPartes'
import { cliente, falha, ok, type Resultado } from './cliente'
import { AREAS, ligacaoDe } from './nomesDaAuditoria'
import { hojeIso, semAcento } from '../utilitarios/formatos'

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
  /** o nome do que o registro cita (a pessoa, a igreja, o evento…), pelo id */
  nomes: Record<string, string>
}

export type FiltroDaAuditoria = {
  /** a pessoa ou o assunto; vazio: tudo */
  texto: string
  /** o começo do período (o dia, AAAA-MM-DD, no fuso de Parauapebas); null: desde sempre */
  desde: string | null
}

export type PeriodoDaAuditoria = 'hoje' | 'semana' | 'mes'

/** O dia em que o período começa (AAAA-MM-DD): hoje, o domingo desta semana ou o dia 1º deste mês. */
export function comecoDoPeriodo(periodo: PeriodoDaAuditoria, hoje: string = hojeIso()): string {
  if (periodo === 'mes') return `${hoje.slice(0, 8)}01`
  const dia = new Date(`${hoje}T12:00:00Z`)
  if (periodo === 'semana') dia.setUTCDate(dia.getUTCDate() - dia.getUTCDay())
  return dia.toISOString().slice(0, 10)
}

const POR_PARTE = 30
const MAIS_PESSOAS = 50

/** O que dá o nome de cada ligação (a tabela de LIGACOES, em nomesDaAuditoria.ts) */
const COMO_NOMEAR: Record<string, string> = {
  encontros: 'id, nome:titulo',
  eventos: 'id, nome:titulo',
  votacoes: 'id, nome:titulo',
  associados: 'id, pessoa:pessoas(nome)',
  pedidos_associacao: 'id, pessoa:pessoas!pedidos_associacao_pessoa_id_fkey(nome)',
}

/** As áreas do assunto escrito: "perfil", "Financeiro", "mensalidades". A palavra vale do começo ("ana" não acha "semana"). */
export function areasDoAssunto(texto: string): string[] {
  const busca = ` ${semAcento(texto.trim())}`
  return Object.entries(AREAS)
    .filter(([, a]) => {
      const coisa = (typeof a.coisa === 'string' ? a.coisa : a.coisa({})).replace(/\{[^}]*\}/g, '')
      return [a.onde, a.nome, coisa].some((t) => semAcento(` ${t}`).includes(busca))
    })
    .map(([tabela]) => tabela)
}

/** O texto como a busca do banco o acha sem ligar para acento nem maiúscula: "jose" acha "José". */
export function padraoSemAcento(texto: string): string {
  const LETRAS: Record<string, string> = { a: 'aáàâãä', e: 'eéèêë', i: 'iíìîï', o: 'oóòôõö', u: 'uúùûü', c: 'cç', n: 'nñ', "'": "'’", '’': "'’" }
  return [...semAcento(texto.trim())].map((l) => (LETRAS[l] ? `[${LETRAS[l]}${LETRAS[l].toUpperCase()}]` : l.replace(/[\\^$.*+?()[\]{}|]/, '\\$&'))).join('')
}

/**
 * O filtro da busca, no jeito do PostgREST: o que a pessoa fez, o que foi feito com ela, a área, ou o nome e o título do
 * registro. Null quando não há o que buscar.
 */
async function filtroDaBusca(texto: string): Promise<Resultado<string | null>> {
  if (!texto.trim()) return ok(null)
  const padrao = padraoSemAcento(texto)
  const { data: pessoas, error } = await cliente().from('pessoas').select('id, usuario_id').regexIMatch('nome', padrao).limit(MAIS_PESSOAS + 1)
  if (error) return falha(error)
  if (pessoas.length > MAIS_PESSOAS) return { dados: null, erro: 'Muita gente tem isso no nome. Escreva mais um pouco.' }

  const entre = (coluna: string, valores: string[]) => (valores.length > 0 ? [`${coluna}.in.(${valores.join(',')})`] : [])
  const ids = pessoas.map((p) => p.id as string)
  const citado = `"${padrao.replace(/["\\]/g, '\\$&')}"`
  return ok(
    [
      ...entre('tabela', areasDoAssunto(texto)),
      ...entre('usuario_id', pessoas.flatMap((p) => (p.usuario_id ? [p.usuario_id as string] : []))),
      ...entre('registro_id', ids),
      ...entre('dados_depois->>pessoa_id', ids),
      ...['nome', 'titulo', 'descricao'].map((c) => `dados_depois->>${c}.imatch.${citado}`),
    ].join(','),
  )
}

/** O nome de tudo o que estes registros citam. O que a conta não pode ver fica sem nome. */
async function nomesDosRegistros(registros: RegistroAuditoria[]): Promise<Resultado<Record<string, string>>> {
  const citados = new Map<string, Set<string>>()
  for (const r of registros) {
    for (const [coluna, valor] of [...Object.entries(r.dados_antes ?? {}), ...Object.entries(r.dados_depois ?? {})]) {
      const tabela = ligacaoDe(r.tabela, coluna)
      if (tabela && typeof valor === 'string') citados.set(tabela, (citados.get(tabela) ?? new Set()).add(valor))
    }
  }
  const respostas = await Promise.all(
    [...citados].map(([tabela, ids]) =>
      cliente()
        .from(tabela)
        .select(COMO_NOMEAR[tabela] ?? 'id, nome')
        .in('id', [...ids])
        .returns<{ id: string; nome?: string; pessoa?: { nome: string } | null }[]>(),
    ),
  )
  const errada = respostas.find((r) => r.error)
  if (errada?.error) return falha(errada.error)
  return ok(Object.fromEntries(respostas.flatMap((r) => r.data ?? []).flatMap((l) => ((l.nome ?? l.pessoa?.nome) ? [[l.id, (l.nome ?? l.pessoa?.nome)!]] : []))))
}

/**
 * A lista da auditoria, em partes: a função que traz os registros seguintes ao último já lido (null: do mais novo). Pelo
 * número do registro, e não pela posição: o que entra no meio do "Carregar mais" não empurra os outros. As pessoas e as áreas
 * do texto são achadas uma vez só.
 */
export function listarAuditoria({ texto, desde }: FiltroDaAuditoria): (ultimo: { id: number } | null) => Promise<Resultado<Parte<RegistroLido>>> {
  let busca: Resultado<string | null> | null = null
  return async (ultimo) => {
    if (busca === null || busca.erro !== null) busca = await filtroDaBusca(texto)
    if (busca.erro !== null) return busca

    let consulta = cliente()
      .from('auditoria')
      .select('id, tabela, registro_id, operacao, dados_antes, dados_depois, usuario_id, ocorrido_em')
      .order('id', { ascending: false })
      .limit(POR_PARTE + 1) // um a mais, para saber se há mais
    if (desde !== null) consulta = consulta.gte('ocorrido_em', `${desde}T00:00:00-03:00`)
    if (busca.dados !== null) consulta = consulta.or(busca.dados)
    if (ultimo !== null) consulta = consulta.lt('id', ultimo.id)

    const { data, error } = await consulta.returns<RegistroAuditoria[]>()
    if (error) return falha(error)

    const registros = data.slice(0, POR_PARTE)
    const usuarios = [...new Set(registros.flatMap((r) => r.usuario_id ?? []))]
    const [quemFez, nomes] = await Promise.all([
      usuarios.length ? cliente().from('pessoas').select('usuario_id, nome').in('usuario_id', usuarios) : null,
      nomesDosRegistros(registros),
    ])
    if (quemFez?.error) return falha(quemFez.error)
    if (nomes.erro !== null) return nomes
    const quem = new Map((quemFez?.data ?? []).map((p) => [p.usuario_id as string, p.nome as string]))

    return ok({
      itens: registros.map((r) => ({ ...r, quem: (r.usuario_id && quem.get(r.usuario_id)) || null, nomes: nomes.dados })),
      temMais: data.length > POR_PARTE,
    })
  }
}
