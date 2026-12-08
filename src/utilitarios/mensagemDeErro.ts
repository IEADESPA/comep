// A mensagem que a tela mostra quando o pedido ao banco falha. Fica fora do src/dados/cliente.ts (que a reexporta) para
// ser testada sem o Supabase: npm test (testes/unidade/tempoLimite.test.ts).

import { tempoEsgotadoEm } from './tempoLimite.ts'

export type ErroDoBanco = { code?: string; message?: string } | null

export const SEM_CONEXAO = 'Sem conexão com o servidor. Verifique a internet e tente de novo.'
export const NAO_FOI_POSSIVEL = 'Não foi possível concluir agora. Tente de novo em instantes.'
/**
 * A gravação que estourou o tempo limite: o banco pode ter gravado, e só a resposta se perdeu. Mandar de novo sem
 * conferir pode lançar duas vezes (o caixa, o estoque, o número da resolução).
 */
export const GRAVACAO_SEM_RESPOSTA = 'Não tivemos resposta a tempo. Pode ter sido gravado: confira na lista antes de mandar de novo.'

/**
 * Traduz o erro do banco para uma mensagem em português.
 * As regras do próprio banco (código P0001) já trazem a mensagem escrita para o usuário.
 */
export function mensagemDeErro(erro: ErroDoBanco, duplicado = 'Já existe um cadastro com esses dados.'): string {
  const codigo = erro?.code ?? ''
  const texto = erro?.message ?? ''
  if (codigo === 'P0001' && texto) return texto
  if (codigo === '23505') return duplicado
  if (codigo === '23514') return 'Algum dado está fora do formato esperado. Confira e tente de novo.'
  // As funções do banco explicam a recusa em português; a recusa genérica do Postgres, não
  if (codigo === '42501') return texto && !/permission denied/i.test(texto) ? texto : 'Você não tem permissão para fazer isso.'
  if (codigo === '22007' || codigo === '22008') return 'Data inválida.'
  // o tempo limite (src/utilitarios/tempoLimite.ts): a gravação pode ter chegado ao banco; a leitura, é só tentar de novo
  const tempo = tempoEsgotadoEm(texto)
  if (tempo === 'gravacao') return GRAVACAO_SEM_RESPOSTA
  if (tempo === 'leitura') return NAO_FOI_POSSIVEL
  // o pedido cancelado sem a marca (o Safari antigo não leva o motivo do cancelamento): no aplicativo, só o tempo limite
  // cancela pedidos, e sem saber se era gravação, fica o aviso que protege da segunda vez
  if (/^AbortError\b/.test(texto)) return GRAVACAO_SEM_RESPOSTA
  if (/fetch|network/i.test(texto)) return SEM_CONEXAO
  return NAO_FOI_POSSIVEL
}
