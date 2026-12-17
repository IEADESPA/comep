import { formatarData } from './formatos.ts'
import { nomeDoMes, somarMeses, textoDaAta, type CategoriaDaLiberacao, type Trecho } from './liberacaoDaCobranca.ts'

// Os textos do reajuste das cobranças em aberto (issue #136; a 10.13 da rodada 42, aprovada pelo presidente em
// 09/12/2026, R3 a R5 nas recomendadas). O banco diz o que vale (public.situacao_dos_reajustes, previa_do_reajuste e
// meus_reajustes: os valores novos, o que ainda está no valor antigo, a prévia e os reajustes feitos); aqui, só como a
// tela conta isso. Sem componentes, para o teste de unidade.

export type TipoReajustado = 'mensal' | 'anual'

/** Um valor novo do exercício (os valores lançados com a mesma vigência). */
export type GrupoDoReajuste = {
  vigente_desde: string
  /** O primeiro mês que o valor governa (o da vigência, ou o seguinte se ela não cai no dia 1). */
  primeiro_mes: string
  /** O mês em que o aviso começa a contar: o do primeiro reajuste deste valor, ou o primeiro mês. */
  a_partir_de: string
  aprovado_em_assembleia: string | null
  ata: string | null
  /** 'AGO' ou 'AGE' (o encontro do dia da assembleia), ou nula. */
  assembleia: string | null
  sem_assembleia: boolean
  lancado_por: string | null
  lancado_em: string
  /** O valor em vigor hoje (o de vigência mais recente até hoje). */
  valor_de_hoje: boolean
  valores: { categoria: CategoriaDaLiberacao; tipo: TipoReajustado; valor: number }[]
  /** As cobranças em aberto ainda no valor antigo (sem as com comprovante a conferir). */
  pendentes: number
  a_conferir: number
  associados: number
  linhas: { categoria: CategoriaDaLiberacao; tipo: TipoReajustado; cobrancas: number }[]
}

export type ReajusteFeito = {
  id: string
  feito_em: string
  feito_por: string | null
  papel: string | null
  vigente_desde: string
  a_partir_de: string
  aprovado_em_assembleia: string
  ata: string
  assembleia: string | null
  cobrancas: number
  associados: number
  avisados: number
  diferenca: number
}

export type CobrancaReajustada = { nome: string; tipo: TipoReajustado; competencia: string; valor_antes: number; valor_depois: number }

/** A situação dos reajustes do exercício (public.situacao_dos_reajustes). As datas, AAAA-MM-DD. */
export type SituacaoDosReajustes = {
  hoje: string
  exercicio: number
  grupos: GrupoDoReajuste[]
  reajustes: ReajusteFeito[]
  /** As cobranças do reajuste mais recente (os mensais pelo mês e pelo nome; o anual no fim). */
  reajustadas: CobrancaReajustada[]
}

export type LinhaDaPrevia = {
  categoria: CategoriaDaLiberacao | null
  tipo: TipoReajustado
  valor_antes: number | null
  valor_depois: number | null
  cobrancas: number
  diferenca: number
}

/** A prévia do reajuste (public.previa_do_reajuste): nada muda. */
export type PreviaDoReajuste = {
  vigente_desde: string
  a_partir_de: string
  exercicio: number
  linhas: LinhaDaPrevia[]
  anuais: { valor_antes: number; valor_depois: number; meses_antigos: number; meses_novos: number }[]
  cobrancas: number
  associados: number
  diferenca: number
  ficam_de_fora: { anuais_pagos: number; mensais_pagas: number; a_conferir: number }
}

/** As cobranças reajustadas de quem está no sistema (public.meus_reajustes). */
export type MeusReajustes = {
  /** O valor de antes do último reajuste, por cobrança. */
  cobrancas: Record<string, number>
  ultimo: {
    tipo: TipoReajustado
    valor: number
    a_partir_de: string
    aprovado_em_assembleia: string
    assembleia: string | null
    aviso: string | null
    avisado_em: string | null
  } | null
}

const reais = (valor: number) => Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** Os nomes das categorias como o desenho do reajuste os escreve. */
export const NOME_NO_REAJUSTE: Record<CategoriaDaLiberacao, string> = {
  presidente_igreja: 'Presidente da igreja',
  nao_presidente: 'Os demais',
  jubilado: 'Jubilado',
}

/** "AGE de 28/09/2027" (ou "assembleia de 28/09/2027", sem o encontro no dia). */
export function nomeDaAssembleia(data: string, assembleia: string | null, curto = false): string {
  return `${assembleia ?? 'assembleia'} de ${curto ? formatarData(data).slice(0, 5) : formatarData(data)}`
}

/** "+ R$ 910,00" (a diferença, com o sinal). */
export function diferencaEmReais(valor: number): string {
  return `${valor < 0 ? '−' : '+'} ${reais(Math.abs(valor))}`
}

/** O valor novo do aviso: o primeiro (pela vigência) que ainda tem cobranças em aberto no valor antigo. */
export function grupoDoAviso(s: SituacaoDosReajustes): GrupoDoReajuste | null {
  return s.grupos.find((g) => g.pendentes > 0) ?? null
}

/** O valor novo que o reajuste oferece primeiro: o do endereço, se ainda tem o que reajustar, ou o do aviso. */
export function grupoEscolhido(s: SituacaoDosReajustes, doEndereco: string | null): GrupoDoReajuste | null {
  const pedido = s.grupos.find((g) => g.vigente_desde === doEndereco && podeReajustar(g))
  return pedido ?? s.grupos.find(podeReajustar) ?? null
}

/** O valor novo que pode ser escolhido: com a assembleia e com cobranças no valor antigo. */
export function podeReajustar(g: GrupoDoReajuste): boolean {
  return !g.sem_assembleia && g.pendentes > 0
}

/** As opções de "1. O valor novo": o mais novo primeiro (como no desenho); no celular, só os que dá para escolher. */
export function opcoesDoValorNovo(grupos: GrupoDoReajuste[], soAsQuePodem: boolean): GrupoDoReajuste[] {
  return grupos.filter((g) => !soAsQuePodem || podeReajustar(g)).sort((a, b) => b.vigente_desde.localeCompare(a.vigente_desde))
}

/** "as mensalidades e a anuidade" (o que o valor novo mudou). */
function oQueMudou(g: GrupoDoReajuste): string {
  const mensal = g.valores.some((v) => v.tipo === 'mensal')
  const anual = g.valores.some((v) => v.tipo === 'anual')
  return mensal && anual ? 'as mensalidades e a anuidade' : mensal ? 'as mensalidades' : 'a anuidade'
}

/** O título do aviso: "Há um valor novo desde 01/10/2027". */
export function tituloDoAviso(g: GrupoDoReajuste): string {
  return `Há um valor novo desde ${formatarData(g.vigente_desde)}`
}

/**
 * "A AGE de 28/09/2027 mudou as mensalidades e a anuidade. **173 cobranças em aberto**, de outubro em diante, ainda
 * estão no valor antigo." Para quem só vê, com "Quem reajusta: a tesouraria ou a presidência.".
 */
export function textoDoAviso(g: GrupoDoReajuste, soVer: boolean): Trecho[] {
  const quem = g.aprovado_em_assembleia
    ? `A ${nomeDaAssembleia(g.aprovado_em_assembleia, g.assembleia)} mudou ${oQueMudou(g)}. `
    : `O valor lançado em Valores e planos muda ${oQueMudou(g)}. `
  const uma = g.pendentes === 1
  const trechos: Trecho[] = [
    quem,
    { forte: `${plural(g.pendentes, 'cobrança em aberto', 'cobranças em aberto')}` },
    `, de ${nomeDoMes(g.a_partir_de)} em diante, ainda ${uma ? 'está' : 'estão'} no valor antigo.`,
  ]
  if (g.sem_assembleia) trechos.push(' Falta a assembleia que aprovou o valor (a data e a ata), em Valores e planos.')
  if (soVer) trechos.push(' Quem reajusta: a tesouraria ou a presidência.')
  return trechos
}

/** As linhas de "No valor antigo, de outubro em diante": o mensal por categoria, o anual numa linha, os a conferir. */
export function linhasDoAviso(g: GrupoDoReajuste): { rotulo: string; quantas: number; fora?: boolean }[] {
  const mensais = g.linhas
    .filter((l) => l.tipo === 'mensal')
    .map((l) => ({ rotulo: `${NOME_NO_REAJUSTE[l.categoria]} · mensal`, quantas: l.cobrancas }))
  const anuais = g.linhas.filter((l) => l.tipo === 'anual').reduce((soma, l) => soma + l.cobrancas, 0)
  return [
    ...mensais,
    ...(anuais > 0 ? [{ rotulo: 'Plano anual em aberto', quantas: anuais }] : []),
    ...(g.a_conferir > 0 ? [{ rotulo: 'Com comprovante a conferir (ficam de fora)', quantas: g.a_conferir, fora: true }] : []),
  ]
}

/** O título do cartão: "No valor antigo, de outubro em diante". */
export function tituloDasLinhasDoAviso(g: GrupoDoReajuste): string {
  return `No valor antigo, de ${nomeDoMes(g.a_partir_de)} em diante`
}

/** "Como funciona", com o fim do exercício (o anual pago fica no valor até 31/03). */
export function comoFunciona(exercicio: number): Trecho[][] {
  return [
    ['As cobranças ', { forte: 'em aberto' }, ' dos meses da vigência em diante passam ao valor novo.'],
    ['O que já foi ', { forte: 'pago' }, ` não muda; o plano anual pago fica no valor até 31/03/${exercicio + 1}.`],
    ['O que o sistema gerar daqui em diante já nasce no valor novo.'],
  ]
}

/** Os valores de um grupo: "presidente da igreja R$ 35,00 por mês e R$ 385,00 por ano; os demais R$ 25,00 e R$ 275,00". */
export function valoresDoGrupo(g: GrupoDoReajuste): string {
  const categorias = [...new Set(g.valores.map((v) => v.categoria))]
  return categorias
    .map((categoria, i) => {
      const mensal = g.valores.find((v) => v.categoria === categoria && v.tipo === 'mensal')
      const anual = g.valores.find((v) => v.categoria === categoria && v.tipo === 'anual')
      const nome = NOME_NO_REAJUSTE[categoria].toLowerCase()
      const comRotulo = i === 0 || !mensal || !anual
      const partes = [
        mensal && `${reais(mensal.valor)}${comRotulo ? ' por mês' : ''}`,
        anual && `${reais(anual.valor)}${comRotulo ? ' por ano' : ''}`,
      ].filter(Boolean)
      return `${nome} ${partes.join(' e ')}`
    })
    .join('; ')
}

/** A opção do valor novo: o título e o detalhe (no celular, mais curtos). */
export function opcaoDoGrupo(g: GrupoDoReajuste, curto: boolean, diaDeInstante: (instante: string) => string): { titulo: string; detalhe: string } {
  const assembleia = g.aprovado_em_assembleia ? nomeDaAssembleia(g.aprovado_em_assembleia, g.assembleia) : 'Valor lançado'
  const desde = `vale desde ${formatarData(g.vigente_desde)}`
  if (g.sem_assembleia) {
    return {
      titulo: curto ? `Valor de ${formatarData(g.vigente_desde)}` : `Valor lançado · ${desde}`,
      detalhe: 'sem a assembleia (a data e a ata): informe em Valores e planos antes de reajustar',
    }
  }
  if (g.pendentes === 0) {
    return {
      titulo: curto ? assembleia : `${assembleia} · ${desde}`,
      detalhe: g.valor_de_hoje ? 'é o valor de hoje: já está nas cobranças' : 'já está nas cobranças',
    }
  }
  const ata = g.ata ? textoDaAta(g.ata) : null
  if (curto) return { titulo: assembleia, detalhe: [desde, ata].filter(Boolean).join(' · ') }
  const lancado = `lançado${g.lancado_por ? ` por ${g.lancado_por}` : ''} em ${diaDeInstante(g.lancado_em)}`
  return { titulo: `${assembleia} · ${desde}`, detalhe: [ata, lancado, valoresDoGrupo(g)].filter(Boolean).join(' · ') }
}

/**
 * O primeiro mês em que o reajuste pode começar no exercício: o do valor ou, se ele vem de antes do exercício (lançado
 * depois de o exercício nascer, o I4 do portão), abril.
 */
export function comecoNoExercicio(g: GrupoDoReajuste, exercicio: number): string {
  const abril = `${exercicio}-04-01`
  return g.primeiro_mes > abril ? g.primeiro_mes : abril
}

/** Os meses que o reajuste pode começar: do primeiro mês do valor no exercício até março ("outubro de 2027 (a vigência)"). */
export function mesesParaComecar(g: GrupoDoReajuste, exercicio: number, curto: boolean): { valor: string; rotulo: string }[] {
  const fim = `${exercicio + 1}-03-01`
  const meses: { valor: string; rotulo: string }[] = []
  for (let mes = comecoNoExercicio(g, exercicio); mes <= fim; mes = somarMeses(mes, 1)) {
    meses.push({ valor: mes, rotulo: `${nomeDoMes(mes, true)}${!curto && mes === g.primeiro_mes ? ' (a vigência)' : ''}` })
  }
  return meses
}

/** "Não pode ser antes de outubro: até setembro valia o valor antigo. Pode ser depois, se a assembleia decidir assim." */
export function notaDoComeco(g: GrupoDoReajuste, exercicio: number): string {
  if (comecoNoExercicio(g, exercicio) !== g.primeiro_mes) {
    return `O valor vale desde ${nomeDoMes(g.primeiro_mes, true)}: neste exercício, o reajuste começa em abril. Pode ser depois, se a assembleia decidir assim.`
  }
  return `Não pode ser antes de ${nomeDoMes(g.primeiro_mes)}: até ${nomeDoMes(somarMeses(g.primeiro_mes, -1))} valia o valor antigo. Pode ser depois, se a assembleia decidir assim.`
}

export type LinhaParaMostrar = {
  rotulo: string
  categoria: CategoriaDaLiberacao | null
  cobrancas: number
  de: number | null
  para: number | null
  diferenca: number
}

/** As linhas da prévia: o mensal de cada categoria, de quanto para quanto; o anual numa linha, "proporcional". */
export function linhasDaPrevia(p: PreviaDoReajuste): LinhaParaMostrar[] {
  return p.linhas.map((l) => ({
    rotulo: l.tipo === 'anual' || !l.categoria ? 'Plano anual em aberto' : `${NOME_NO_REAJUSTE[l.categoria]} · mensal`,
    categoria: l.tipo === 'anual' ? null : l.categoria,
    cobrancas: l.cobrancas,
    de: l.valor_antes,
    para: l.valor_depois,
    diferenca: Number(l.diferenca),
  }))
}

/** Os meses do anual, se todos os anuais têm os mesmos (5 no antigo e 6 no novo); nulo se variam. */
function mesesDoAnual(p: PreviaDoReajuste): { antigos: number; novos: number } | null {
  const [primeiro] = p.anuais
  if (!primeiro || p.anuais.some((a) => a.meses_antigos !== primeiro.meses_antigos || a.meses_novos !== primeiro.meses_novos)) return null
  return { antigos: primeiro.meses_antigos, novos: primeiro.meses_novos }
}

/**
 * A nota do anual (R3). Na prévia: "* O plano anual em aberto fica proporcional: 5 meses no valor antigo e 6 no novo
 * (R$ 302,50 → R$ 330,00; R$ 201,67 → R$ 229,17)." Na confirmação: "* 5 meses no valor antigo e 6 no novo: R$ 302,50 →
 * R$ 330,00 e R$ 201,67 → R$ 229,17." Nula sem anual.
 */
export function notaDoAnual(p: PreviaDoReajuste, onde: 'previa' | 'confirmacao'): string | null {
  if (p.anuais.length === 0) return null
  const meses = mesesDoAnual(p)
  const quanto = meses
    ? `${plural(meses.antigos, 'mês', 'meses')} no valor antigo e ${meses.novos} no novo`
    : 'o valor antigo nos meses antes do reajuste e o novo depois'
  const pares = p.anuais.map((a) => `${reais(a.valor_antes)} → ${reais(a.valor_depois)}`)
  if (onde === 'confirmacao') {
    const lista = pares.length > 1 ? `${pares.slice(0, -1).join(', ')} e ${pares.at(-1)}` : pares[0]
    return `* ${meses ? quanto.charAt(0).toUpperCase() + quanto.slice(1) : 'Proporcional'}: ${lista}.`
  }
  return `* O plano anual em aberto fica proporcional: ${quanto} (${pares.join('; ')}).`
}

/** No celular, ao lado de "proporcional": "(5 meses antigos, 6 novos)". */
export function mesesDoAnualCurto(p: PreviaDoReajuste): string | null {
  const meses = mesesDoAnual(p)
  return meses ? `(${plural(meses.antigos, 'mês antigo', 'meses antigos')}, ${plural(meses.novos, 'novo', 'novos')})` : null
}

export type QuemFicaDeFora = { cor: 'verde' | 'ambar' | 'cinza'; forte: string; resto: string }

/** "Ficam de fora": o anual pago, as já pagas, as com comprovante a conferir e os meses antes do reajuste. */
export function ficamDeFora(p: PreviaDoReajuste, curto: boolean): QuemFicaDeFora[] {
  const f = p.ficam_de_fora
  const lista: QuemFicaDeFora[] = []
  const fim = `31/03/${p.exercicio + 1}`
  if (f.anuais_pagos > 0) {
    lista.push({
      cor: 'verde',
      forte: curto ? plural(f.anuais_pagos, 'anual pago', 'anuais pagos') : plural(f.anuais_pagos, 'plano anual pago', 'planos anuais pagos'),
      resto: curto ? `${f.anuais_pagos === 1 ? 'mantém' : 'mantêm'} até ${fim}` : `${f.anuais_pagos === 1 ? 'mantém' : 'mantêm'} o valor até ${fim}`,
    })
  }
  if (f.mensais_pagas > 0) {
    lista.push({
      cor: 'verde',
      forte: curto ? `${f.mensais_pagas} já ${f.mensais_pagas === 1 ? 'paga' : 'pagas'}` : `${plural(f.mensais_pagas, 'mensalidade já paga', 'mensalidades já pagas')}`,
      resto: curto ? 'pagas adiantado' : `de ${nomeDoMes(p.a_partir_de)} em diante, pagas adiantado`,
    })
  }
  if (f.a_conferir > 0) {
    lista.push({
      cor: 'ambar',
      forte: curto ? `${f.a_conferir} a conferir` : `${f.a_conferir} com comprovante a conferir`,
      resto: curto ? 'se recusadas, voltam ao reajuste' : 'a tesouraria confere antes; se recusar, voltam para o reajuste',
    })
  }
  const inicio = `${p.exercicio}-04-01`
  if (p.a_partir_de > inicio) {
    const ultimo = somarMeses(p.a_partir_de, -1)
    const meses = ultimo === inicio ? nomeDoMes(inicio) : `${nomeDoMes(inicio)} a ${nomeDoMes(ultimo)}`
    const daVigencia = p.a_partir_de === primeiroMes(p.vigente_desde)
    lista.push({
      cor: 'cinza',
      forte: meses,
      resto: daVigencia ? (curto ? 'antes da vigência' : 'antes da vigência: não mudam') : curto ? 'antes do reajuste' : 'antes do mês escolhido: não mudam',
    })
  }
  return lista
}

/** O primeiro mês que um valor governa (a mesma conta do banco: o da vigência, ou o seguinte fora do dia 1). */
export function primeiroMes(vigenteDesde: string): string {
  const doMes = `${vigenteDesde.slice(0, 8)}01`
  return vigenteDesde === doMes ? doMes : somarMeses(doMes, 1)
}

/** O subtítulo da confirmação: "AGE de 28/09/2027 · ata nº 05/2027 · de outubro de 2027 a março de 2028". */
export function subtituloDaConfirmacao(g: GrupoDoReajuste, aPartirDe: string, exercicio: number): Trecho[] {
  const assembleia = g.aprovado_em_assembleia ? nomeDaAssembleia(g.aprovado_em_assembleia, g.assembleia) : 'Valor lançado'
  const periodo = `${nomeDoMes(aPartirDe, true)} a março de ${exercicio + 1}`
  return [[assembleia, g.ata ? textoDaAta(g.ata) : null].filter(Boolean).join(' · ') + ' · de ', { forte: periodo }]
}

/** O que acontece ao reajustar (os avisos no sino, não se desfaz, quem fica de fora). */
export function efeitosDoReajuste(p: PreviaDoReajuste): Trecho[][] {
  const aConferir = p.ficam_de_fora.a_conferir
  // o reajuste para R$ 0,00 (issue #172): quem é isento não fica com cobrança em aberto
  const isenta = p.linhas.some((l) => l.valor_depois !== null && Number(l.valor_depois) === 0) || p.anuais.some((a) => Number(a.valor_depois) === 0)
  return [
    [{ forte: plural(p.associados, 'associado', 'associados') }, ` ${p.associados === 1 ? 'recebe' : 'recebem'} um aviso no sino com o valor novo, desde quando e a assembleia.`],
    [{ forte: 'Não se desfaz por aqui.' }, ' O valor antigo fica no histórico de cada cobrança, e o reajuste fica na auditoria com o seu nome.'],
    [
      (aConferir > 0
        ? `Os pagos e ${aConferir === 1 ? 'o comprovante a conferir' : `os ${aConferir} comprovantes a conferir`} não mudam.`
        : 'Os pagos não mudam.') + (isenta
          ? ' As que passam a R$ 0,00 são canceladas: quem é isento não fica com nada em aberto. Se o R$ 0,00 foi engano, arquive o valor em Valores e planos: na geração seguinte elas voltam, também as vencidas. Quem trocar de plano antes disso só as recupera se voltar ao plano de antes.'
          : ''),
    ],
  ]
}

/** "Conferi: é o valor aprovado na AGE de 28/09/2027." */
export function textoDoConferi(g: GrupoDoReajuste): string {
  return g.aprovado_em_assembleia ? `Conferi: é o valor aprovado na ${nomeDaAssembleia(g.aprovado_em_assembleia, g.assembleia)}.` : 'Conferi: é o valor aprovado.'
}

/** "Reajustar 173 cobranças". */
export function textoDoBotao(n: number): string {
  return `Reajustar ${plural(n, 'cobrança', 'cobranças')}`
}

// ---------------------------------------------------------------------
// Depois do reajuste
// ---------------------------------------------------------------------

/** O título da faixa verde: "173 cobranças reajustadas". */
export function tituloDoFeito(r: ReajusteFeito): string {
  return `${plural(r.cobrancas, 'cobrança reajustada', 'cobranças reajustadas')}`
}

/** "em 30/09/2027, às 15h40, por **Carlos Souza** (tesouraria) · AGE de 28/09/2027 · 32 associados avisados · na auditoria". */
export function textoDoFeito(r: ReajusteFeito, diaDeInstante: (i: string) => string, horaDeInstante: (i: string) => string): Trecho[] {
  return [
    `em ${diaDeInstante(r.feito_em)}, às ${horaDeInstante(r.feito_em)}`,
    ...(r.feito_por ? [', por ', { forte: r.feito_por }, r.papel ? ` (${r.papel})` : ''] : []),
    ` · ${nomeDaAssembleia(r.aprovado_em_assembleia, r.assembleia)} · ${plural(r.avisados, 'associado avisado', 'associados avisados')} · na auditoria`,
  ]
}

/** "Quem fez: Carlos Souza (tesouraria). Fica também em Administração › Auditoria." */
export function quemFez(reajustes: ReajusteFeito[]): string {
  const nomes = [...new Set(reajustes.filter((r) => r.feito_por).map((r) => `${r.feito_por}${r.papel ? ` (${r.papel})` : ''}`))]
  return `${nomes.length > 0 ? `Quem fez: ${nomes.join(', ')}. ` : ''}Fica também em Administração › Auditoria.`
}

/**
 * "Algumas cobranças reajustadas": um exemplo de cada mudança (o tipo, o valor de antes e o de depois), na ordem do
 * banco (os mensais primeiro), até `quantas`; faltando mudanças, completa com as seguintes da lista.
 */
export function algumasReajustadas(lista: CobrancaReajustada[], quantas = 3): CobrancaReajustada[] {
  const mudanca = (c: CobrancaReajustada) => `${c.tipo}:${c.valor_antes}:${c.valor_depois}`
  const vistas = new Set<string>()
  const primeiras = lista.filter((c) => !vistas.has(mudanca(c)) && vistas.add(mudanca(c)))
  const resto = lista.filter((c) => !primeiras.includes(c))
  return [...primeiras, ...resto].slice(0, quantas)
}

/** "outubro/2027" (o mensal) ou "plano anual". */
export function mesDaReajustada(c: CobrancaReajustada): string {
  return c.tipo === 'anual' ? 'plano anual' : `${nomeDoMes(c.competencia)}/${c.competencia.slice(0, 4)}`
}

/** "As 2 com comprovante a conferir. Se a tesouraria recusar o comprovante, ..." (nulo sem nenhuma). */
export function textoDoQueFicou(aConferir: number): { titulo: string; texto: string } | null {
  if (aConferir === 0) return null
  return {
    titulo: `Ainda no valor antigo: ${aConferir}`,
    texto: `${aConferir === 1 ? 'A com comprovante a conferir' : `As ${aConferir} com comprovante a conferir`}. Se a tesouraria recusar o comprovante, a cobrança volta a ficar em aberto e o aviso amarelo aparece de novo, só com ela.`,
  }
}

// ---------------------------------------------------------------------
// O associado (Minhas mensalidades)
// ---------------------------------------------------------------------

/** A faixa: "**A AGE de 28/09/2027 reajustou a mensalidade** para R$ 25,00 a partir de outubro. O que você já pagou não muda." */
export function faixaDoAssociado(u: NonNullable<MeusReajustes['ultimo']>): Trecho[] {
  const quem = `A ${nomeDaAssembleia(u.aprovado_em_assembleia, u.assembleia)} reajustou ${u.tipo === 'anual' ? 'o plano anual' : 'a mensalidade'}`
  const resto =
    u.tipo === 'anual'
      ? ` em aberto para ${reais(u.valor)}, com o valor novo a partir de ${nomeDoMes(u.a_partir_de)}. O que você já pagou não muda.`
      : ` para ${reais(u.valor)} a partir de ${nomeDoMes(u.a_partir_de)}. O que você já pagou não muda.`
  return [{ forte: quem }, resto]
}

/**
 * O último reajuste, para o associado. O de R$ 0,00 só aparece enquanto esse valor está lançado: arquivado o engano, as
 * cobranças voltam na geração seguinte e a faixa diria que não há o que pagar (issue #172). Os valores são os da categoria
 * da pessoa, do tipo do reajuste.
 */
export function reajusteQueVale(
  ultimo: MeusReajustes['ultimo'],
  valores: readonly { vigente_desde: string; valor: number }[],
): MeusReajustes['ultimo'] {
  if (!ultimo || Number(ultimo.valor) !== 0) return ultimo
  const daMaisNova = [...valores].sort((a, b) => b.vigente_desde.localeCompare(a.vigente_desde))
  return Number(daMaisNova.find((v) => v.vigente_desde <= ultimo.a_partir_de)?.valor) === 0 ? ultimo : null
}

/** "era R$ 20,00" na cobrança em aberto reajustada (nulo nas outras). */
export function eraDaCobranca(m: MeusReajustes | null, cobrancaId: string): string | null {
  const antes = m?.cobrancas[cobrancaId]
  return antes === undefined ? null : `era ${reais(antes)}`
}
