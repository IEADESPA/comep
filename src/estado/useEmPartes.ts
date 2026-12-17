import { useEffect, useState } from 'react'
import type { Resultado } from '../dados/cliente'

/** `aviso`: o que a pessoa precisa saber da lista toda (por exemplo, que a busca não trouxe tudo) */
export type Parte<T> = { itens: T[]; temMais: boolean; aviso?: string | null }

export type EmPartes<T> = {
  itens: T[]
  /** há mais itens depois do último da tela */
  temMais: boolean
  carregando: boolean
  /** a última busca falhou: `carregarMais` pede a mesma parte de novo */
  erro: string | null
  aviso: string | null
  carregarMais: () => void
}

/**
 * Uma lista que vem em partes, com o "Carregar mais". `buscar` recebe o último item já lido (null na primeira parte) e
 * traz os seguintes: a parte que falhou é pedida de novo, sem pular nada, e o que entra no banco no meio do caminho não
 * repete linha. A lista com outro filtro é outra lista: a tela a remonta com `key`, como as telas com :id na rota.
 */
export function useEmPartes<T>(buscar: (ultimo: T | null) => Promise<Resultado<Parte<T>>>): EmPartes<T> {
  const [itens, setItens] = useState<T[]>([])
  const [temMais, setTemMais] = useState(false)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [pedido, setPedido] = useState(0)

  useEffect(() => {
    let ativo = true
    buscar(itens.at(-1) ?? null).then((r) => {
      if (!ativo) return
      setCarregando(false)
      setErro(r.erro)
      if (r.erro !== null) return
      setItens((antes) => [...antes, ...r.dados.itens])
      setTemMais(r.dados.temMais)
      setAviso(r.dados.aviso ?? null)
    })
    return () => {
      ativo = false
    }
    // `buscar` é recriada a cada desenho, e `itens` muda com a própria resposta: a busca só sai a cada pedido.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedido])

  function carregarMais() {
    if (carregando) return
    setCarregando(true)
    setPedido((p) => p + 1)
  }
  return { itens, temMais, carregando, erro, aviso, carregarMais }
}
