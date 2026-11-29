// A trilha do alto (computador): "Início › o módulo › a função". A tela que fica abaixo de uma função, sem estar no
// menu (ex.: Configurações › Dados do COMEP, configuracoes-2), põe o seu nome no fim com useNaTrilha.
import { createContext, useContext, useEffect } from 'react'

/** O Layout entrega quem muda o fim da trilha; fora dele, não faz nada. */
export const DefinirFimDaTrilha = createContext<(titulo: string | null) => void>(() => {})

/** Põe `titulo` no fim da trilha enquanto a tela estiver aberta. */
export function useNaTrilha(titulo: string): void {
  const definir = useContext(DefinirFimDaTrilha)
  useEffect(() => {
    definir(titulo)
    return () => definir(null)
  }, [definir, titulo])
}
