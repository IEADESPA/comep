import { createContext, useContext } from 'react'
import type { Sessao } from '../dados/autenticacao'
import type { ResultadoConta } from '../dados/perfis'

export type EstadoSessao =
  | { situacao: 'carregando' }
  | { situacao: 'deslogado' }
  // conta = null enquanto o cadastro e os perfis ainda estão sendo buscados
  | { situacao: 'logado'; sessao: Sessao; conta: ResultadoConta | null }

export type ValorSessao = {
  estado: EstadoSessao
  sair: () => Promise<void>
  /** a pessoa tocou em "Sair" e a sessão ainda não terminou (o botão diz "Saindo…") */
  saindo: boolean
  /**
   * Busca o cadastro de novo sem apagar o da tela. Se a busca falhar, a tela vira o erro com o "Tentar de novo"; com
   * `manterNaFalha`, fica como estava (depois de salvar, o erro esconderia o "salvo"; #181).
   */
  recarregarConta: (opcoes?: { manterNaFalha?: boolean }) => void
}

export const ContextoSessao = createContext<ValorSessao | null>(null)

export function useSessao(): ValorSessao {
  const valor = useContext(ContextoSessao)
  if (!valor) throw new Error('useSessao precisa estar dentro de <ProvedorSessao>.')
  return valor
}
