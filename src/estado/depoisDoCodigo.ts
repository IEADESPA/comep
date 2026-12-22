// Do campo do código ("Tenho um código") para o Início: a resposta vai com a navegação, porque entre um e outro a pessoa pode
// ter de aceitar o termo com o cadastro novo.
import { useLocation } from 'react-router'
import type { ContaLigada } from '../dados/ligacoes'

/** O que vai com a navegação: a resposta do código e o cadastro que a conta abria antes. */
export type DepoisDoCodigo = { ligada: ContaLigada; era: string }

/**
 * O Início logo depois do código certo: 'esperando' enquanto a sessão ainda é a do cadastro antigo; com a ficha aberta, a
 * resposta; null no resto (também para outra pessoa que entre no mesmo endereço).
 */
export function useDepoisDoCodigo(pessoaId: string): ContaLigada | 'esperando' | null {
  const depois = useLocation().state as Partial<DepoisDoCodigo> | null
  if (!depois?.ligada) return null
  if (depois.ligada.pessoa_id === pessoaId) return depois.ligada
  return depois.era === pessoaId ? 'esperando' : null
}
