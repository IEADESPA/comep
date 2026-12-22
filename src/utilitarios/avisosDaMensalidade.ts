type InformeDecidido = { situacao: string; motivo_recusa: string | null; criado_em: string }

/** O texto que o banco grava na cobrança quando a tesouraria estorna o pagamento (interno.lancamento_cancelado_devolve_origem). */
const ESTORNO_NA_COBRANCA = 'Pagamento estornado:'
/** E o que ele grava no comprovante confirmado que o estorno cancelou. */
const ESTORNO_NO_INFORME = 'Pagamento estornado pela tesouraria'

/**
 * Os avisos da linha de uma mensalidade em aberto, em "Minhas mensalidades":
 * - o estorno da tesouraria, com o motivo (S4-07, 29/11/2026), também quando o pagamento foi registrado direto, sem
 *   comprovante;
 * - o último comprovante recusado, a não ser que seja de antes do pagamento que a tesouraria estornou.
 */
export function avisosDaMensalidade(c: { observacao: string | null; informes: InformeDecidido[] }): string[] {
  const avisos: string[] = []
  if (c.observacao?.startsWith(ESTORNO_NA_COBRANCA)) {
    const motivo = c.observacao.slice(ESTORNO_NA_COBRANCA.length).trim()
    avisos.push(motivo ? `${ESTORNO_NO_INFORME}: ${motivo}` : ESTORNO_NO_INFORME)
  }
  const recentes = [...c.informes].sort((a, b) => b.criado_em.localeCompare(a.criado_em))
  const recusado = recentes.find((i) => i.situacao === 'recusado')
  const estornado = recentes.find((i) => i.situacao === 'cancelado' && i.motivo_recusa?.startsWith(ESTORNO_NO_INFORME))
  if (recusado && (!estornado || recusado.criado_em > estornado.criado_em)) {
    avisos.push(`Pagamento informado recusado pela tesouraria: ${recusado.motivo_recusa ?? ''}`)
  }
  return avisos
}

/** As origens cujo cancelamento no Caixa (o estorno) avisa quem pagou, no sino, com o motivo (S4-07). */
const ORIGENS_QUE_AVISAM_QUEM_PAGOU: readonly string[] = ['contribuicao', 'taxa_inscricao']

/**
 * O aviso do campo "Motivo" ao cancelar um lançamento no Caixa (M-6 do portão, 29/11/2026): o motivo do estorno da
 * contribuição vai inteiro para o associado, e o do modelo exclusivo, para a igreja que pagou (o recibo cancelado, #141).
 * Nulo quando o motivo fica só na tesouraria.
 */
export function avisoDoMotivo(origem: string | null | undefined): string | null {
  if (origem === 'modelo_exclusivo') {
    return 'Este motivo vai para quem preside a igreja que pagou e a tesouraria dela, no sino e no recibo: escreva só o que eles podem ler, sem dado de outra pessoa.'
  }
  return origem && ORIGENS_QUE_AVISAM_QUEM_PAGOU.includes(origem)
    ? 'Este motivo vai para o associado que pagou, no sino e em "Minhas mensalidades": escreva só o que ele pode ler, sem dado de outra pessoa.'
    : null
}
