import type { Resultado } from '../dados/cliente'
import { GRAVACAO_SEM_RESPOSTA, NAO_FOI_POSSIVEL } from './mensagemDeErro.ts'

/** O que a tela mostra de uma busca: carregando, o erro (com "Tentar de novo") ou os dados. */
export type Carga<T> =
  | { situacao: 'carregando' }
  | { situacao: 'erro'; erro: string }
  // `erroDaRecarga`: a recarga falhou e a tela ficou com os dados de antes (só com `manterNaFalhaDaRecarga`)
  | { situacao: 'ok'; dados: T; erroDaRecarga?: string }

export type OpcoesDaCarga = {
  /**
   * Quando a recarga (depois de uma ação) falha, a tela fica com os dados de antes, e o erro aparece num aviso em
   * cima, em vez de trocar a tela inteira pelo "Tentar de novo". Serve às telas com formulário: o que foi digitado
   * não se perde (a ficha do ministro, reconferência do título suspenso, R-1, 28/11/2026).
   */
  manterNaFalhaDaRecarga?: boolean
  /** Quando este número muda, a busca se repete: os blocos que usam a mesma leitura recarregam juntos (o Início, #231). */
  versao?: number
}

/**
 * O erro de uma leitura, para a tela: o aviso de "pode ter sido gravado" não vale aqui (a função do banco que lê, mas fica
 * fora da lista das leituras, src/utilitarios/funcoesDeLeitura.ts, sai do tempo limite como gravação).
 */
export const erroDaLeitura = (erro: string) => (erro === GRAVACAO_SEM_RESPOSTA ? NAO_FOI_POSSIVEL : erro)

/** A carga seguinte, quando chega a resposta da busca. */
export function proximaCarga<T>(antes: Carga<T>, resposta: Resultado<T>, opcoes: OpcoesDaCarga = {}): Carga<T> {
  if (resposta.erro === null) return { situacao: 'ok', dados: resposta.dados }
  const erro = erroDaLeitura(resposta.erro)
  if (opcoes.manterNaFalhaDaRecarga && antes.situacao === 'ok') {
    return { situacao: 'ok', dados: antes.dados, erroDaRecarga: erro }
  }
  return { situacao: 'erro', erro }
}
