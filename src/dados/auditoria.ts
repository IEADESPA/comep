// A auditoria: o que cada um criou, mudou e arquivou (Administração › Auditoria; a presidência e o administrador técnico).
import type { Parte } from '../estado/useEmPartes'
import { cliente, falha, ok, type Resultado } from './cliente'
import { AREAS, areasSemDadoDePessoa, CAMPOS, CODIGOS, ehDadoDePessoa, LIGACOES, ligacaoDe, NOMES_ESCRITOS, SO_NAS_AREAS, type Linha } from './nomesDaAuditoria'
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
  /** quem lê o cadastro das pessoas; quem não lê vê que o dado delas existe, e não o valor */
  vePessoas: boolean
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
/** de quantas pessoas, ou igrejas, com o mesmo pedaço de nome a busca ainda vai atrás */
const MAIS_NOMES = 50
/** quantos campos o assunto escrito ainda escolhe: "prazo" e "motivo" estão em 14; "data", em 67 */
const MAIS_CAMPOS = 30
/** as letras que a busca aceita: cada vogal ocupa dezenas de caracteres no endereço do pedido */
export const MAIOR_BUSCA = 60
/** o tamanho de cada filtro, já como vai no endereço, que ao todo não deve passar de 8.000 caracteres (o limite do cliente do Supabase) */
const MAIOR_FILTRO = 7000

/** O que dá o nome de cada ligação (a tabela de LIGACOES, em nomesDaAuditoria.ts) */
const COMO_NOMEAR: Record<string, string> = {
  encontros: 'id, nome:titulo',
  eventos: 'id, nome:titulo',
  votacoes: 'id, nome:titulo',
  associados: 'id, pessoa:pessoas(nome)',
  pedidos_associacao: 'id, pessoa:pessoas!pedidos_associacao_pessoa_id_fkey(nome)',
}

/** A condição num campo do registro, no depois e no antes; com `areas`, só nelas */
const nosDoisLados = (coluna: string, condicao: string, areas?: string[]): string[] =>
  ['dados_depois', 'dados_antes'].map((lado) => (areas ? `and(tabela.in.(${areas.join(',')}),${lado}->>${coluna}.${condicao})` : `${lado}->>${coluna}.${condicao}`))

/** Os registros de que depende o nome da coisa: "a despesa" ou "a entrada", "a anuidade" ou "a mensalidade" */
const LINHAS: Linha[] = [{}, ...['saida', 'anual', 'inscricao', 'projeto', 'recado'].map((tipo) => ({ tipo })), { evento_id: 'x' }]

/** As áreas do assunto escrito: "perfil", "Financeiro", "mensalidades". A palavra vale do começo ("ana" não acha "semana"). */
export function areasDoAssunto(texto: string): string[] {
  const busca = ` ${semAcento(texto.trim())}`
  return Object.entries(AREAS)
    .filter(([, { onde, nome, coisa }]) => {
      const coisas = typeof coisa === 'string' ? [coisa] : LINHAS.map(coisa)
      return [onde, nome, ...coisas.map((c) => c.replace(/\{[^}]*\}/g, ''))].some((t) => semAcento(` ${t}`).includes(busca))
    })
    .map(([tabela]) => tabela)
}

/**
 * Os registros que têm o dado escrito ("telefone", "prazo do pedido de assembleia") ou o código dele ("perfil secretaria"),
 * no jeito do PostgREST. Aqui a palavra vale inteira: o nome "Ana" não acha "a data da análise".
 */
function dadosDoAssunto(texto: string): string[] {
  const palavrasDe = (t: string) => semAcento(t).split(/[^a-z0-9]+/).filter(Boolean)
  const busca = palavrasDe(texto)
  if (!busca.some((p) => p.length > 2)) return []
  const tem = (t: string) => busca.every((p) => palavrasDe(t).includes(p))
  // a chave é a coluna ou 'tabela.coluna', como em CAMPOS e CODIGOS
  const nosDois = (chave: string, condicao: string) => {
    const [coluna, tabela] = chave.split('.').reverse()
    return nosDoisLados(coluna, condicao, tabela ? [tabela] : undefined)
  }
  const campos = Object.entries(CAMPOS).filter(([, nome]) => tem(nome.replace('a marca de ', '')))
  return [
    // a palavra que está em quase todo registro ("data") não é assunto
    ...(campos.length <= MAIS_CAMPOS ? campos : []).flatMap(([chave, nome]) => nosDois(chave, nome.startsWith('a marca de ') ? 'eq.true' : 'not.is.null')),
    ...Object.entries(CODIGOS).flatMap(([chave, nomes]) => {
      const campo = CAMPOS[chave] ?? CAMPOS[chave.split('.').at(-1)!]
      const codigos = tem(campo) ? [] : Object.keys(nomes).filter((codigo) => tem(`${campo} ${nomes[codigo]}`))
      return codigos.length > 0 ? nosDois(chave, `in.(${codigos.join(',')})`) : []
    }),
  ]
}

/** O texto como a busca do banco o acha sem ligar para acento nem maiúscula: "jose" acha "José". */
export function padraoSemAcento(texto: string): string {
  const LETRAS: Record<string, string> = { a: 'aà-äÀ-Ä', e: 'eè-ëÈ-Ë', i: 'iì-ïÌ-Ï', o: 'oò-öÒ-Ö', u: 'uù-üÙ-Ü', c: 'cçÇ', n: 'nñÑ', "'": "'’", '’': "'’" }
  return [...semAcento(texto.trim())].map((l) => (LETRAS[l] ? `[${LETRAS[l]}]` : l.replace(/[\\^$.*+?()[\]{}|]/, '\\$&'))).join('')
}

/** As condições em quantos filtros for preciso para cada um caber no endereço: cada filtro é um pedido, e as respostas se juntam. */
function emFiltros(condicoes: string[]): string[] {
  const filtros: string[][] = []
  let tamanho = Infinity
  for (const condicao of condicoes) {
    const desta = new URLSearchParams({ '': `${condicao},` }).toString().length
    if (tamanho + desta > MAIOR_FILTRO) {
      filtros.push([])
      tamanho = 0
    }
    filtros.at(-1)!.push(condicao)
    tamanho += desta
  }
  return filtros.map((f) => f.join(','))
}

/** `aviso`: o que ficou fora da busca, para a tela dizer */
type Busca = { filtros: string[]; aviso: string | null }

/**
 * A busca, no jeito do PostgREST: o que a pessoa fez; todo registro ligado a ela ou à igreja, pelas ligações que a tela mostra
 * (LIGACOES), no antes ou no depois; o assunto; e os nomes escritos no registro. Sem filtro quando não há o que buscar.
 */
async function montarBusca(texto: string, vePessoas: boolean): Promise<Resultado<Busca>> {
  if (!texto.trim()) return ok({ filtros: [], aviso: null })
  const padrao = padraoSemAcento(texto)
  const [pessoas, igrejas] = await Promise.all([
    cliente()
      .from('pessoas')
      .select('id, usuario_id, associados(id), pedidos_associacao!pedidos_associacao_pessoa_id_fkey(id)')
      .regexIMatch('nome', padrao)
      .limit(MAIS_NOMES + 1)
      .returns<{ id: string; usuario_id: string | null; associados: { id: string }[]; pedidos_associacao: { id: string }[] }[]>(),
    cliente().from('igrejas').select('id').regexIMatch('nome', padrao).limit(MAIS_NOMES + 1).returns<{ id: string }[]>(),
  ])
  if (pessoas.error) return falha(pessoas.error)
  if (igrejas.error) return falha(igrejas.error)

  const cabem = <T>(lista: T[]) => (lista.length > MAIS_NOMES ? [] : lista)
  const daPessoa = cabem(pessoas.data)
  const numeros = (linhas: { id: string }[]) => linhas.map((l) => l.id)
  const ids: Record<string, string[]> = {
    pessoas: numeros(daPessoa),
    associados: numeros(daPessoa.flatMap((p) => p.associados)),
    pedidos_associacao: numeros(daPessoa.flatMap((p) => p.pedidos_associacao)),
    igrejas: numeros(cabem(igrejas.data)),
  }
  const entre = (coluna: string, valores: string[]) => (valores.length > 0 ? [`${coluna}.in.(${valores.join(',')})`] : [])
  const citado = `"${padrao.replace(/["\\]/g, '\\$&')}"`
  return ok({
    filtros: emFiltros([
      ...entre('tabela', areasDoAssunto(texto)),
      ...entre('usuario_id', daPessoa.flatMap((p) => p.usuario_id ?? [])),
      ...entre('registro_id', ids.pessoas),
      ...entre('registro_id', ids.igrejas),
      ...Object.entries(LIGACOES).flatMap(([chave, tabela]) => {
        const coluna = chave.split('.').at(-1)!
        return ids[tabela]?.length > 0 ? nosDoisLados(coluna, `in.(${ids[tabela].join(',')})`, SO_NAS_AREAS[coluna]) : []
      }),
      ...NOMES_ESCRITOS.flatMap((coluna) => {
        // o que fica protegido na tela também não se acha pela busca
        const areas = vePessoas ? SO_NAS_AREAS[coluna] : areasSemDadoDePessoa(coluna).filter((tabela) => SO_NAS_AREAS[coluna]?.includes(tabela) ?? true)
        return areas?.length === 0 ? [] : nosDoisLados(coluna, `imatch.${citado}`, areas)
      }),
      ...dadosDoAssunto(texto),
    ]),
    aviso:
      pessoas.data.length > MAIS_NOMES || igrejas.data.length > MAIS_NOMES
        ? `Muitos nomes têm “${texto}”: a lista não traz tudo. Para ver tudo de uma pessoa ou de uma igreja, escreva mais do nome.`
        : null,
  })
}

/** O registro para quem não lê o cadastro das pessoas: o dado delas leva a marca que o banco já põe no CPF, e a tela a mostra igual. */
function semDadosDePessoa(r: RegistroAuditoria): RegistroAuditoria {
  const esconder = (dados: RegistroAuditoria['dados_antes'], marca: (coluna: string) => string) =>
    dados && Object.fromEntries(Object.entries(dados).map(([coluna, valor]) => [coluna, ehDadoDePessoa(r.tabela, coluna, valor) ? marca(coluna) : valor]))
  return {
    ...r,
    dados_antes: esconder(r.dados_antes, () => '(protegido)'),
    dados_depois: esconder(r.dados_depois, (c) => (r.dados_antes && JSON.stringify(r.dados_antes[c]) !== JSON.stringify(r.dados_depois?.[c]) ? '(protegido — alterado)' : '(protegido)')),
  }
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
export function listarAuditoria({ texto, desde, vePessoas }: FiltroDaAuditoria): (ultimo: { id: number } | null) => Promise<Resultado<Parte<RegistroLido>>> {
  let busca: Resultado<Busca> | null = null
  return async (ultimo) => {
    if (busca === null || busca.erro !== null) busca = await montarBusca(texto, vePessoas)
    if (busca.erro !== null) return busca
    const { filtros, aviso } = busca.dados

    const pedir = (filtro: string | null) => {
      let consulta = cliente()
        .from('auditoria')
        .select('id, tabela, registro_id, operacao, dados_antes, dados_depois, usuario_id, ocorrido_em')
        .order('id', { ascending: false })
        .limit(POR_PARTE + 1) // um a mais, para saber se há mais
      if (desde !== null) consulta = consulta.gte('ocorrido_em', `${desde}T00:00:00-03:00`)
      if (filtro !== null) consulta = consulta.or(filtro)
      if (ultimo !== null) consulta = consulta.lt('id', ultimo.id)
      return consulta.returns<RegistroAuditoria[]>()
    }
    const respostas = await Promise.all((filtros.length > 0 ? filtros : [null]).map(pedir))
    const errada = respostas.find((r) => r.error)
    if (errada?.error) return falha(errada.error)
    // o mesmo registro pode vir em mais de uma resposta
    const achados = [...new Map(respostas.flatMap((r) => r.data ?? []).map((r) => [r.id, r])).values()].sort((a, b) => b.id - a.id)

    const registros = achados.slice(0, POR_PARTE)
    const usuarios = [...new Set(registros.flatMap((r) => r.usuario_id ?? []))]
    const [quemFez, nomes] = await Promise.all([
      usuarios.length ? cliente().from('pessoas').select('usuario_id, nome').in('usuario_id', usuarios) : null,
      nomesDosRegistros(registros),
    ])
    if (quemFez?.error) return falha(quemFez.error)
    if (nomes.erro !== null) return nomes
    const quem = new Map((quemFez?.data ?? []).map((p) => [p.usuario_id as string, p.nome as string]))

    return ok({
      itens: registros.map((r) => ({ ...(vePessoas ? r : semDadosDePessoa(r)), quem: (r.usuario_id && quem.get(r.usuario_id)) || null, nomes: nomes.dados })),
      temMais: achados.length > POR_PARTE,
      aviso,
    })
  }
}
