// Depois de "Registrar pagamento recebido" (Financeiro › Contribuições › Situação dos ministros): o banco já deu o
// recibo (rodada 39, tela 10.11); a tesouraria vai para os pagamentos e recibos do ministro, com a faixa "Pagamento
// registrado: saiu o recibo nº …" e o "Imprimir o recibo".
import type { NavigateFunction } from 'react-router'
import { reciboDaCobranca } from '../../dados/recibos'

export async function abrirOReciboQueSaiu(navegar: NavigateFunction, pessoaId: string, cobrancaId: string) {
  const recibo = await reciboDaCobranca(cobrancaId)
  const reciboNovo = recibo.erro === null ? (recibo.dados?.id ?? null) : null
  navegar(`/financeiro/contribuicoes/ministros/${pessoaId}`, { state: reciboNovo ? { reciboNovo } : null })
}
