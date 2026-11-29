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
