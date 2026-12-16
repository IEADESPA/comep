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
