// Os planos do exercício em Financeiro › Contribuições › Valores e planos (D-16, 25/11/2026).
// O plano escolhido fica guardado no banco mesmo quando a pessoa deixa de ser associada (arquivada, desligada) ou passa
// a jubilado. A conta da tela é a mesma das cobranças (PROJETO.md 4.4; gerar_cobrancas): só quem paga hoje, isto é, o
// associado ativo e não jubilado. Quem não escolheu paga por mês. Assim o ano inteiro e o mês somam quem paga, o mesmo
// número da Situação dos ministros.

export type PlanoGuardado = { pessoa_id: string; tipo: 'mensal' | 'anual' }
export type QuemPaga = { pessoa_id: string; jubilado: boolean }

/**
 * A isenção pelo valor do plano da pessoa (R$ 0,00, issue #172): qual dos dois valores a isenta, ou nulo se ela paga. Como
 * nas cobranças, quem escolheu o ano e não tem valor anual em vigor é cobrado por mês.
 */
export function isencaoDoPlano(
  plano: 'mensal' | 'anual',
  mensal: number | undefined,
  anual: number | undefined,
): 'mensalidade' | 'anuidade' | null {
  const porAno = plano === 'anual' && anual !== undefined
  if (Number(porAno ? anual : mensal) !== 0) return null
  return porAno ? 'anuidade' : 'mensalidade'
}

/** Quem é isento hoje pelo valor do seu plano (R$ 0,00, issue #172). O jubilado é isento pela marca da ficha. */
export function isentosPeloValor(
  pessoas: readonly { pessoa_id: string; categoria_contribuicao: string }[],
  planos: readonly PlanoGuardado[],
  vigentes: readonly { categoria: string; tipo: string; valor: number }[],
): Set<string> {
  const planoDe = new Map(planos.map((p) => [p.pessoa_id, p.tipo]))
  const valor = (categoria: string, tipo: string) => vigentes.find((v) => v.categoria === categoria && v.tipo === tipo)?.valor
  return new Set(
    pessoas
      .filter((p) => isencaoDoPlano(planoDe.get(p.pessoa_id) ?? 'mensal', valor(p.categoria_contribuicao, 'mensal'), valor(p.categoria_contribuicao, 'anual')))
      .map((p) => p.pessoa_id),
  )
}

/**
 * Das mensalidades em aberto, as que continuam depois da troca para o anual (issue #172): as vencidas dos meses em que a
 * anuidade é de R$ 0,00. A mesma conta do banco (interno.escolher_plano), com as anuidades da categoria da pessoa.
 */
export function vencidasQueFicam<C extends { competencia: string; vencimento: string }>(
  mensalidades: readonly C[],
  anuidades: readonly { vigente_desde: string; valor: number }[],
  hoje: string,
): C[] {
  const daMaisNova = [...anuidades].sort((a, b) => b.vigente_desde.localeCompare(a.vigente_desde))
  return mensalidades.filter((c) => c.vencimento < hoje && Number(daMaisNova.find((v) => v.vigente_desde <= c.competencia)?.valor) === 0)
}

/** O que a troca de plano faz, à vista antes de confirmar (issue #182): a mesma conta do banco (interno.escolher_plano). */
export function explicacaoDaTroca(plano: 'mensal' | 'anual', isencao: 'mensalidade' | 'anuidade' | null, proporcional: boolean): string {
  if (isencao) return `No plano ${plano}, ficam isentos os meses por vencer em que a ${isencao} é de R$ 0,00.`
  if (plano === 'mensal') return 'No plano mensal, a anuidade em aberto dá lugar às mensalidades do exercício, também as que já venceram.'
  return proporcional
    ? 'No plano anual, as mensalidades em aberto deste mês até março viram uma anuidade proporcional.'
    : 'No plano anual, as mensalidades em aberto viram uma anuidade só. A do exercício inteiro vence na data da AGO de abril.'
}

/** O aviso depois da troca de plano. O isento (issue #172) pode ainda ter os meses em que o valor deixa de ser zero. */
export function avisoDaTroca(plano: 'mensal' | 'anual', isencao: 'mensalidade' | 'anuidade' | null, proporcional: boolean): string {
  if (isencao) return `Plano ${plano} escolhido: ficam isentos os meses por vencer em que a ${isencao} é de R$ 0,00.`
  if (plano === 'mensal') return 'Plano mensal escolhido.'
  return proporcional
    ? 'Plano anual escolhido: as mensalidades deste mês até março viraram uma anuidade proporcional.'
    : 'Plano anual escolhido: uma anuidade, que vence na data da AGO de abril.'
}

/** Dos associados ativos, quantos pagam, quantos escolheram o ano inteiro e quantos pagam por mês. */
export function contarPlanos(
  planos: readonly PlanoGuardado[],
  associados: readonly QuemPaga[],
): { anual: number; mensal: number; pagantes: number } {
  const escolheramOAno = new Set(planos.filter((p) => p.tipo === 'anual').map((p) => p.pessoa_id))
  const pagantes = associados.filter((a) => !a.jubilado)
  const anual = pagantes.filter((a) => escolheramOAno.has(a.pessoa_id)).length
  return { anual, mensal: pagantes.length - anual, pagantes: pagantes.length }
}
