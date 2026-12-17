import { formatarData } from './formatos.ts'

// Os textos da tela "Liberar a cobrança automática" (issue #135; a 10.12 revista, rodada 42, aprovada pelo presidente em
// 09/12/2026). O banco diz o que vale (public.situacao_da_liberacao: os valores, a trava, o que nasce se liberar hoje,
// quem liberou); aqui, só como a tela conta isso. Sem componentes, para o teste de unidade.

export type CategoriaDaLiberacao = 'presidente_igreja' | 'nao_presidente' | 'jubilado'

/** Um valor que a cobrança vai usar (o mesmo conjunto que a trava da liberação confere). */
export type ValorDaLiberacao = {
  id: string
  categoria: CategoriaDaLiberacao
  tipo: 'mensal' | 'anual' | 'inscricao'
  valor: number
  vigente_desde: string
  aprovado_em_assembleia: string | null
  ata: string | null
  /** 'AGO' ou 'AGE' (o encontro do dia da assembleia), ou nula. */
  assembleia: string | null
  lancado_por: string | null
  lancado_em: string
  /** Entra em vigor depois do início do exercício (um reajuste já lançado). */
  depois: boolean
  sem_assembleia: boolean
}

/** A situação da liberação (public.situacao_da_liberacao). As datas, AAAA-MM-DD. */
export type SituacaoDaLiberacao = {
  hoje: string
  exercicio: number
  dia_vencimento: number
  liberada_em: string | null
  liberada_primeira_competencia: string | null
  liberada_as: string | null
  liberada_por: string | null
  liberada_por_papel: string | null
  geradas_na_liberacao: number | null
  pode_liberar: boolean
  /**
   * As categorias que pagam e estão sem a mensalidade em vigor quando a cobrança começa: seguram a liberação (issue #144).
   * `comeca_em`: desde quando vale a já lançada para depois, se houver. As duas saídas dela (issue #175): lançar a que vale
   * desde `lancar_desde`, ou esperar até `liberar_em`. O banco de antes não as manda.
   */
  categorias_sem_mensalidade?: { categoria: CategoriaDaLiberacao; comeca_em: string | null; lancar_desde: string; liberar_em: string | null }[]
  ativos: number
  jubilados: number
  /** Quem paga, mas tem o valor do seu plano em R$ 0,00 (issue #172): não recebe cobrança. O banco de antes não manda. */
  isentos?: number
  exercicio_dos_valores: number
  valores: ValorDaLiberacao[]
  nasce: {
    exercicio: number
    primeira_competencia: string | null
    mensalidades: number
    primeiro_vencimento: string | null
    meses_do_anual: number
    vencimento_anual: string | null
    /**
     * O anual que nasce, por categoria: `mes_a_mes` diz que os meses têm valores diferentes (um valor novo já lançado). O
     * `vencimento` de cada um é outro quando a anuidade só deixa de ser R$ 0,00 no meio do exercício (issue #172); o banco
     * de antes não o manda, e vale o `vencimento_anual`.
     */
    anual: { categoria: CategoriaDaLiberacao; inteiro: number; valor: number; mes_a_mes: boolean; vencimento?: string }[]
  }
}

/** Um pedaço de texto; o `forte` sai em negrito. */
export type Trecho = string | { forte: string }

export type EstadoDoPasso = 'feito' | 'agora' | 'depois'
export type Passo = { titulo: string; detalhe: string; estado: EstadoDoPasso }

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

/** Os nomes das categorias como o desenho aprovado os escreve. */
export const NOME_NA_LIBERACAO: Record<CategoriaDaLiberacao, string> = {
  presidente_igreja: 'Presidente da igreja',
  nao_presidente: 'Os demais ministros',
  jubilado: 'Jubilado',
}

const reais = (valor: number) => Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/** "2027-04-01" → "abril" (com o ano: "abril de 2027"). */
export function nomeDoMes(iso: string, comAno = false): string {
  const [ano, mes] = iso.split('-').map(Number)
  return comAno ? `${MESES[mes - 1]} de ${ano}` : MESES[mes - 1]
}

/** "2027-04-01" mais n meses, no 1º dia. */
export function somarMeses(iso: string, n: number): string {
  const [ano, mes] = iso.split('-').map(Number)
  const total = ano * 12 + (mes - 1) + n
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`
}

/** "10/04" (o dia e o mês). */
const diaEMes = (iso: string) => formatarData(iso).slice(0, 5)

const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

/** "abril", "abril e maio", "de abril a junho". */
function mesesEmTexto(primeiro: string, quantos: number): string {
  if (quantos === 1) return nomeDoMes(primeiro)
  if (quantos === 2) return `${nomeDoMes(primeiro)} e ${nomeDoMes(somarMeses(primeiro, 1))}`
  return `de ${nomeDoMes(primeiro)} a ${nomeDoMes(somarMeses(primeiro, quantos - 1))}`
}

/** Quantos meses do exercício ficam antes de `competencia` (os que não nascem). */
function mesesAntes(exercicio: number, competencia: string): number {
  const [ano, mes] = competencia.split('-').map(Number)
  return (ano - exercicio) * 12 + mes - 4
}

/** O dia de vencimento de uma competência. */
const vencimentoDe = (competencia: string, dia: number) => `${competencia.slice(0, 8)}${String(dia).padStart(2, '0')}`

// ---------------------------------------------------------------------
// Antes da liberação
// ---------------------------------------------------------------------

/** Os passos da faixa "A cobrança automática espera a liberação" (com os valores prontos: "Falta liberar"). */
export function passosDaEspera(s: SituacaoDaLiberacao, quem: 'tesouraria' | 'presidencia' | 'so-ver'): Passo[] {
  const pronto = s.pode_liberar
  const liberar =
    quem === 'so-ver' ? 'a tesouraria ou a presidência, uma vez só' : quem === 'tesouraria' ? 'você ou a presidência, uma vez só' : 'você ou a tesouraria, uma vez só'
  return [
    { titulo: 'A assembleia decide os valores', detalhe: 'AGO ou AGE, na data que a diretoria marcar', estado: pronto ? 'feito' : 'agora' },
    { titulo: 'A tesouraria lança os valores', detalhe: 'em Valores e planos, com a data da assembleia e a ata', estado: pronto ? 'feito' : 'depois' },
    { titulo: 'Liberar aqui', detalhe: liberar, estado: pronto ? 'agora' : 'depois' },
    // a liberação gera na hora (a pergunta 3, 09/12/2026), não na madrugada seguinte
    { titulo: 'Na hora, ao liberar', detalhe: 'o sistema gera só os meses que ainda não venceram', estado: 'depois' },
  ]
}

/**
 * A outra saída, esperar. Só resolve se toda categoria que falta já tem a mensalidade lançada para depois; o dia é um só, o da
 * que demora mais. Nula sem essa saída.
 */
function ouEspere(s: SituacaoDaLiberacao): string | null {
  const faltam = s.categorias_sem_mensalidade ?? []
  const dias = faltam.flatMap((c) => c.liberar_em ?? []).sort()
  return dias.length > 0 && dias.length === faltam.length ? `ou espere para liberar a partir de ${formatarData(dias.at(-1))}` : null
}

/** "Por que ainda não libera" (quem opera). */
export function porQueNaoLibera(s: SituacaoDaLiberacao): Trecho[] {
  const exercicio = nomeDoExercicio(s.exercicio_dos_valores)
  if (s.valores.length === 0) {
    return [
      `Ainda não há valor de mensalidade e de anuidade lançado para ${exercicio}. Lance os valores em `,
      { forte: 'Valores e planos' },
      ', com a data da assembleia que os aprovou e a ata.',
    ]
  }
  const semMensalidade = s.categorias_sem_mensalidade ?? []
  if (semMensalidade.length > 0) {
    const espera = ouEspere(s)
    return [
      'Para liberar, toda categoria que paga precisa da mensalidade já em vigor. Falta ',
      ...semMensalidade.flatMap((c, i): Trecho[] => [i === 0 ? 'a de ' : ' e a de ', { forte: NOME_NA_LIBERACAO[c.categoria] }]),
      '. Lance em ',
      { forte: 'Valores e planos' },
      `, com a data da assembleia e a ata${espera ? `, ${espera}` : ''}.${s.valores.some((v) => v.sem_assembleia) ? ' Há valores já lançados sem a assembleia: lance também a data e a ata.' : ''}`,
    ]
  }
  return [
    `Os valores de ${exercicio} ainda `,
    { forte: 'não têm a assembleia' },
    ' que os aprovou. Lance a data e a ata em ',
    { forte: 'Valores e planos' },
    '; se a assembleia manteve os valores, é só informar as duas.',
  ]
}

/** Nenhuma mensalidade nasce porque todas são de R$ 0,00 (issue #172), e não porque o exercício acaba. Nulo fora disso. */
function semMensalidadePeloValor(s: SituacaoDaLiberacao): Trecho[] | null {
  const mensais = s.valores.filter((v) => v.tipo === 'mensal')
  if (s.nasce.mensalidades > 0 || mensais.length === 0 || mensais.some((v) => Number(v.valor) !== 0)) return null
  return ['Nenhuma mensalidade nasce: as lançadas são de ', { forte: 'R$ 0,00' }, ' (isentas).']
}

/** "O que vai nascer", antes da liberação: liberada até o vencimento do primeiro mês, e depois dele. */
export function oQueVaiNascer(s: SituacaoDaLiberacao): Trecho[][] {
  const n = s.nasce
  const isentas = semMensalidadePeloValor(s)
  if (isentas) {
    const anual = textoDoAnual(s, true)
    return anual ? [isentas, anual] : [isentas]
  }
  if (n.mensalidades === 0 || !n.primeira_competencia || !n.primeiro_vencimento) {
    return [
      [
        `Liberada hoje, nada nasce em ${nomeDoExercicio(n.exercicio)}: as cobranças de ${nomeDoExercicio(n.exercicio + 1)} nascem em `,
        { forte: `01/04/${n.exercicio + 1}` },
        ', pela rotina.',
      ],
    ]
  }
  const ate = n.primeira_competencia
  const linhas: Trecho[][] = [
    [
      'Liberada ',
      { forte: `até ${formatarData(n.primeiro_vencimento)}` },
      `: ${n.mensalidades === 1 ? nomeDoMes(ate) : `${nomeDoMes(ate)} a março`}, `,
      { forte: `${n.mensalidades} ${n.mensalidades === 1 ? 'mensalidade' : 'mensalidades'}` },
      `, ${n.mensalidades === 1 ? 'que vence' : 'a 1ª vence'} em ${diaEMes(n.primeiro_vencimento)}.`,
    ],
  ]
  if (n.mensalidades > 1) {
    const resto = n.mensalidades - 1
    linhas.push([
      'Liberada ',
      { forte: `depois de ${diaEMes(n.primeiro_vencimento)}` },
      `: ${nomeDoMes(ate)} não nasce, porque já teria vencido. São `,
      { forte: `${resto} ${resto === 1 ? 'mensalidade' : 'mensalidades'}` },
      resto === 1 ? ', março.' : `, de ${nomeDoMes(somarMeses(ate, 1))} a março.`,
    ])
  }
  return linhas
}

/** Os 12 meses do exercício na confirmação: os que não nascem (riscados), o 1º e os outros. */
export function mesesDoExercicio(s: SituacaoDaLiberacao): { sigla: string; rotulo: string; estado: 'nao-nasce' | 'primeira' | 'nasce' }[] {
  const n = s.nasce
  const ultima = n.primeira_competencia ? somarMeses(n.primeira_competencia, n.mensalidades - 1) : null
  return Array.from({ length: 12 }, (_, i) => {
    const competencia = somarMeses(`${n.exercicio}-04-01`, i)
    const sigla = nomeDoMes(competencia).slice(0, 3).toUpperCase()
    const nasce = n.primeira_competencia !== null && ultima !== null && competencia >= n.primeira_competencia && competencia <= ultima
    if (!nasce) return { sigla, rotulo: 'não nasce', estado: 'nao-nasce' }
    if (competencia === n.primeira_competencia) return { sigla, rotulo: '1ª', estado: 'primeira' }
    return { sigla, rotulo: competencia.slice(0, 4), estado: 'nasce' }
  })
}

/** "11 mensalidades, de maio de 2027 a março de 2028; a 1ª vence em 10/05/2027. Abril não nasce: o dia 10/04 já passou." */
export function textoDasMensalidades(s: SituacaoDaLiberacao): Trecho[] {
  const n = s.nasce
  const isentas = semMensalidadePeloValor(s)
  if (isentas) return isentas
  if (n.mensalidades === 0 || !n.primeira_competencia || !n.primeiro_vencimento) {
    return [`Nada nasce em ${nomeDoExercicio(n.exercicio)}: as cobranças de ${nomeDoExercicio(n.exercicio + 1)} nascem em 01/04/${n.exercicio + 1}, pela rotina.`]
  }
  const ultima = somarMeses(n.primeira_competencia, n.mensalidades - 1)
  const trechos: Trecho[] =
    n.mensalidades === 1
      ? [{ forte: '1 mensalidade' }, `, ${nomeDoMes(ultima, true)}; vence em `, { forte: formatarData(n.primeiro_vencimento) }, '.']
      : [
          { forte: `${n.mensalidades} mensalidades` },
          `, de ${nomeDoMes(n.primeira_competencia, true)} a ${nomeDoMes(ultima, true)}; a 1ª vence em `,
          { forte: formatarData(n.primeiro_vencimento) },
          '.',
        ]
  const pulados = mesesAntes(n.exercicio, n.primeira_competencia)
  if (pulados > 0) {
    const ultimoPulado = somarMeses(n.primeira_competencia, -1)
    const verbo = pulados === 1 ? 'não nasce' : 'não nascem'
    const vencimento = vencimentoDe(ultimoPulado, s.dia_vencimento)
    const porque = vencimento < s.hoje ? `o dia ${diaEMes(vencimento)} já passou` : 'nenhuma categoria tem mensalidade a cobrar até lá'
    trechos.push(` ${maiuscula(mesesEmTexto(`${n.exercicio}-04-01`, pulados))} ${verbo}: ${porque}.`)
  }
  return trechos
}

/**
 * O plano anual na confirmação (R1: proporcional aos meses que nascem). Com um valor novo já lançado no meio do
 * exercício, cada mês vale o anual em vigor nele, e o texto diz isso em vez de "N/12 do valor". Nulo sem valor anual.
 */
export function textoDoAnual(s: SituacaoDaLiberacao, curto: boolean): Trecho[] | null {
  const n = s.nasce
  if (n.anual.length === 0 || !n.vencimento_anual) return null
  // o primeiro dos meses que o anual cobre, que vão até março
  const primeiro = nomeDoMes(somarMeses(`${n.exercicio + 1}-03-01`, 1 - n.meses_do_anual))
  const dias = [...new Set(n.anual.map((a) => a.vencimento ?? n.vencimento_anual))].map((d) => formatarData(d))
  const vence = dias.length === 1 ? dias[0] : `${dias.join(' ou ')}, conforme a categoria`
  const valores = n.anual.map((a) => reais(a.valor)).join(' e ')
  if (n.anual.some((a) => a.mes_a_mes)) {
    return curto
      ? [{ forte: 'Plano anual:' }, ` cada mês pelo valor em vigor nele, vence em ${vence}.`]
      : [{ forte: 'Plano anual:' }, ` cobre de ${primeiro} a março, cada mês pelo valor em vigor nele (${valores}), e vence em ${vence}.`]
  }
  if (n.meses_do_anual === 12) {
    return curto
      ? [{ forte: 'Plano anual:' }, ` o valor inteiro, vence em ${vence}.`]
      : [{ forte: 'Plano anual:' }, ` o valor inteiro (${valores}), vence em ${vence}.`]
  }
  return curto
    ? [{ forte: 'Plano anual:' }, ` ${n.meses_do_anual}/12 do valor, vence em ${vence}.`]
    : [{ forte: 'Plano anual:' }, ` cobre de ${primeiro} a março, ${n.meses_do_anual}/12 do valor (${valores}), e vence em ${vence}.`]
}

/** Quem recebe a cobrança: os ativos, menos os jubilados e os isentos pelo valor. */
export function textoDosAssociados(s: SituacaoDaLiberacao, curto: boolean): Trecho[] {
  const isentos = s.isentos ?? 0
  const recebem = s.ativos - s.jubilados - isentos
  const fora = [
    s.jubilados === 0 ? null : s.jubilados === 1 ? 'o jubilado' : `os ${s.jubilados} jubilados`,
    isentos === 0 ? null : isentos === 1 ? 'o isento (R$ 0,00)' : `os ${isentos} isentos (R$ 0,00)`,
  ].filter(Boolean)
  const naoRecebem = fora.length > 0 ? `; ${fora.join(' e ')}, não` : ''
  if (curto) return [{ forte: `${recebem} ${recebem === 1 ? 'associado' : 'associados'}` }, ` ${recebem === 1 ? 'recebe' : 'recebem'}${naoRecebem}. Gera na hora.`]
  return [
    { forte: `${s.ativos} ${s.ativos === 1 ? 'associado ativo' : 'associados ativos'}` },
    `: ${recebem} ${recebem === 1 ? 'recebe' : 'recebem'} a cobrança${naoRecebem}. Gera na hora, ao liberar.`,
  ]
}

// ---------------------------------------------------------------------
// Os valores e a assembleia que os aprovou
// ---------------------------------------------------------------------

/** As linhas da tabela "Os valores em vigor": por mês e por ano, de cada categoria (o jubilado não paga). */
export function linhasDosValores(valores: ValorDaLiberacao[]): { categoria: CategoriaDaLiberacao; mes: number | null; ano: number | null }[] {
  const doInicio = valores.filter((v) => !v.depois)
  const de = (categoria: CategoriaDaLiberacao, tipo: 'mensal' | 'anual') => doInicio.find((v) => v.categoria === categoria && v.tipo === tipo)?.valor ?? null
  return (['presidente_igreja', 'nao_presidente', 'jubilado'] as const).map((categoria) =>
    categoria === 'jubilado' ? { categoria, mes: null, ano: null } : { categoria, mes: de(categoria, 'mensal'), ano: de(categoria, 'anual') },
  )
}

/** "ata nº 02/2027" (o número) ou "ata Livro 3, fl. 12" (outra referência). */
export const textoDaAta = (ata: string) => (/^\d/.test(ata) ? `ata nº ${ata}` : `ata ${ata}`)

/** "Aprovados na AGO de 24/04/2027 (ata nº 02/2027) · lançados por Carlos Souza em 26/04/2027.", por assembleia. */
export function linhasDaAssembleia(valores: ValorDaLiberacao[], diaDeInstante: (instante: string) => string): Trecho[][] {
  const grupos = new Map<string, ValorDaLiberacao[]>()
  for (const v of valores) {
    if (v.sem_assembleia || !v.aprovado_em_assembleia) continue
    const chave = [v.aprovado_em_assembleia, v.ata, v.assembleia, v.lancado_por, diaDeInstante(v.lancado_em)].join('|')
    grupos.set(chave, [...(grupos.get(chave) ?? []), v])
  }
  return [...grupos.values()].map((grupo) => {
    const v = grupo[0]
    const varios = grupo.length > 1
    const assembleia = `${v.assembleia ?? 'assembleia'} de ${formatarData(v.aprovado_em_assembleia)}`
    const lancados = `${varios ? 'lançados' : 'lançado'}${v.lancado_por ? ` por ${v.lancado_por}` : ''} em ${diaDeInstante(v.lancado_em)}`
    return [`${varios ? 'Aprovados' : 'Aprovado'} na `, { forte: assembleia }, ` (${textoDaAta(v.ata ?? '')}) · ${lancados}.`]
  })
}

/** O aviso dos valores sem a assembleia (nulo quando todos a têm). */
export function avisoSemAssembleia(valores: ValorDaLiberacao[]): string | null {
  const sem = valores.filter((v) => v.sem_assembleia).length
  if (sem === 0) return null
  // a liberação é uma vez só: antes dela, os valores sem a assembleia são os lançados na transição
  if (sem === valores.length) return 'Sem a assembleia que os aprovou: são os valores lançados na transição.'
  return `Falta a assembleia em ${sem} dos ${valores.length} valores: lance a data e a ata em Valores e planos.`
}

/** O que falta para liberar, na lista dos valores: a mensalidade em vigor de cada categoria, o dia de esperar (uma vez) e a assembleia. */
export function avisosDosValores(s: SituacaoDaLiberacao): string[] {
  const semMensalidade = (s.categorias_sem_mensalidade ?? []).map(
    (c) =>
      `${NOME_NA_LIBERACAO[c.categoria]}: ${c.comeca_em ? `a mensalidade só começa em ${formatarData(c.comeca_em)}` : 'sem a mensalidade'}. Lance a que vale desde ${formatarData(c.lancar_desde)} em Valores e planos, com a data da assembleia e a ata.`,
  )
  const espera = ouEspere(s)
  const semAssembleia = avisoSemAssembleia(s.valores)
  return [...semMensalidade, ...(espera ? [`${maiuscula(espera)}.`] : []), ...(semAssembleia ? [semAssembleia] : [])]
}

/** Os valores já lançados que entram em vigor depois do início do exercício (a trava também os confere). */
export function valoresDeDepois(valores: ValorDaLiberacao[]): string[] {
  return valores
    .filter((v) => v.depois)
    .map(
      (v) =>
        `${NOME_NA_LIBERACAO[v.categoria]}, ${v.tipo === 'mensal' ? 'por mês' : 'por ano'}: ${reais(v.valor)} desde ${formatarData(v.vigente_desde)}${v.sem_assembleia ? ' (sem a assembleia)' : ''}`,
    )
}

// ---------------------------------------------------------------------
// Depois da liberação
// ---------------------------------------------------------------------

const NOME_DO_PAPEL: Record<string, string> = { tesouraria: 'tesouraria', 'presidência': 'presidência' }

/** "em 26/04/2027, às 10h12, por Carlos Souza (tesouraria)": quem e quando (a hora vem da auditoria). */
export function quemLiberou(s: SituacaoDaLiberacao, horaDeInstante: (instante: string) => string): Trecho[] {
  if (!s.liberada_em) return []
  const trechos: Trecho[] = [`em ${formatarData(s.liberada_em)}${s.liberada_as ? `, às ${horaDeInstante(s.liberada_as)}` : ''}`]
  if (s.liberada_por) {
    trechos.push(', por ', { forte: s.liberada_por })
    if (s.liberada_por_papel) trechos.push(` (${NOME_DO_PAPEL[s.liberada_por_papel] ?? s.liberada_por_papel})`)
  }
  trechos.push(' · na auditoria')
  return trechos
}

/** "Desde a liberação": liberada, o que nasceu na hora, a rotina de todo dia e o 1º vencimento. */
export function passosDesdeALiberacao(s: SituacaoDaLiberacao): Passo[] {
  if (!s.liberada_em) return []
  const dia = formatarData(s.liberada_em)
  const passos: Passo[] = [
    {
      titulo: `${dia} · liberada`,
      detalhe: s.liberada_por ? `${s.liberada_por}${s.liberada_por_papel ? `, ${NOME_DO_PAPEL[s.liberada_por_papel] ?? s.liberada_por_papel}` : ''}` : 'na auditoria',
      estado: 'feito',
    },
  ]
  const primeira = s.liberada_primeira_competencia
  if (s.geradas_na_liberacao !== null && primeira) {
    const exercicio = Number(s.liberada_em.slice(0, 4)) - (Number(s.liberada_em.slice(5, 7)) < 4 ? 1 : 0)
    const pulados = mesesAntes(exercicio, primeira)
    const ultimoPulado = vencimentoDe(somarMeses(primeira, -1), s.dia_vencimento)
    const detalhe =
      pulados <= 0
        ? 'nenhuma nasceu vencida'
        : pulados <= 2
          ? `${mesesEmTexto(`${exercicio}-04-01`, pulados)} não ${pulados === 1 ? 'nasceu' : 'nasceram'}: o dia ${diaEMes(ultimoPulado)} já tinha passado`
          : `${mesesEmTexto(`${exercicio}-04-01`, pulados)}, nada nasceu: o dia ${diaEMes(ultimoPulado)} já tinha passado`
    passos.push({
      titulo: `${dia}, na hora · ${s.geradas_na_liberacao} ${s.geradas_na_liberacao === 1 ? 'cobrança' : 'cobranças'}`,
      detalhe,
      estado: 'feito',
    })
  }
  const rotina: Passo = { titulo: 'Todo dia, às 3 h', detalhe: 'o sistema gera o que faltar, como para quem se associar depois', estado: 'agora' }
  if (primeira) {
    const vencimento = vencimentoDe(primeira, s.dia_vencimento)
    const venceu = vencimento < s.hoje
    const primeiroVencimento: Passo = {
      titulo: `${formatarData(vencimento)} · 1º vencimento`,
      detalhe: `${nomeDoMes(primeira)} e o plano anual`,
      estado: venceu ? 'feito' : 'depois',
    }
    // na ordem do tempo: o 1º vencimento que já passou vem antes da rotina de todo dia
    return venceu ? [...passos, primeiroVencimento, rotina] : [...passos, rotina, primeiroVencimento]
  }
  return [...passos, rotina]
}

/** "2027/2028". */
export function nomeDoExercicio(exercicio: number): string {
  return `${exercicio}/${exercicio + 1}`
}
