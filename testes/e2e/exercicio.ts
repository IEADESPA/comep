// O exercício do COMEP (de abril a março) e as cobranças de quem é cadastrado hoje, para os testes que criam um
// associado fictício e geram as cobranças dele (financeiro.spec.ts e recibo.spec.ts).
//
// A pergunta 4 do presidente (09/12/2026): quem é cadastrado depois da liberação da cobrança (no comep-teste, ela vem
// desde 2000) paga só a partir do cadastro, sem nada vencido. A primeira mensalidade é a que vence DEPOIS do dia do
// cadastro (o vencimento é o dia 10, como no comep-teste), porque a rotina só gera na madrugada seguinte. De 10 a 31 de
// março, o recém-cadastrado não tem mensalidade nenhuma no exercício (a de março nasceria vencida): os testes que precisam
// dela ficam de fora.

/** Hoje em Parauapebas: [ano, mês, dia]. */
function hojeEmBelem(): [number, number, number] {
  const [ano, mes, dia] = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Belem' }).split('-').map(Number)
  return [ano, mes, dia]
}

/** O ano em que começa o exercício de hoje (de abril a março). */
function anoDoExercicio(): number {
  const [ano, mes] = hojeEmBelem()
  return mes >= 4 ? ano : ano - 1
}

/** O exercício de hoje, como a tela escreve ("2026/2027"). */
export function exercicioAtual(): string {
  const ano = anoDoExercicio()
  return `${ano}/${ano + 1}`
}

/** Quantas mensalidades do exercício de hoje nascem para quem é cadastrado hoje (de 10 a 31 de março, nenhuma). */
export function mensalidadesDeQuemEntraHoje(): number {
  const [ano, mes, dia] = hojeEmBelem()
  const amanha = new Date(Date.UTC(ano, mes - 1, dia + 1))
  // os meses contados desde o ano zero (janeiro = 0): o primeiro que vence a partir de amanhã, e o março que fecha o exercício
  const primeiro = amanha.getUTCFullYear() * 12 + amanha.getUTCMonth() + (amanha.getUTCDate() <= 10 ? 0 : 1)
  const marco = (anoDoExercicio() + 1) * 12 + 2
  return Math.max(0, marco - primeiro + 1)
}

/** O anual de quem escolhe com essas mensalidades: proporcional aos meses (R$ 200,00 no ano, o valor do comep-teste). */
export function anuidadeDeQuemEntraHoje(): string {
  const valor = Math.round((200 * mensalidadesDeQuemEntraHoje() * 100) / 12) / 100
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/** O motivo de pular, de 10 a 31 de março, o teste que precisa de uma mensalidade de quem é cadastrado hoje. */
export const SEM_MENSALIDADE_NO_FIM_DE_MARCO =
  'De 10 a 31 de março, quem é cadastrado hoje não tem mensalidade no exercício (a pergunta 4): nada a gerar nem a pagar.'
