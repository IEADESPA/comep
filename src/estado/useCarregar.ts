import { useCallback, useEffect, useState } from 'react'
import type { Resultado } from '../dados/cliente'
import { proximaCarga, type Carga, type OpcoesDaCarga } from '../utilitarios/carga'

export type { Carga, OpcoesDaCarga } from '../utilitarios/carga'

/**
 * Busca dados ao abrir a tela. `recarregar()` busca de novo mantendo os dados atuais na tela
 * até chegar a resposta (sem piscar "Carregando…" depois de cada ação). Com `manterNaFalhaDaRecarga`,
 * a recarga que falha também mantém os dados (e o que foi digitado), com o erro num aviso.
 * `ajustar()` põe na tela o que acabou de ser gravado: vale até a recarga chegar, e fica se ela falhar.
 */
export function useCarregar<T>(
  buscar: () => Promise<Resultado<T>>,
  opcoes: OpcoesDaCarga = {},
): [Carga<T>, () => void, (mudar: (dados: T) => T) => void] {
  const [carga, setCarga] = useState<Carga<T>>({ situacao: 'carregando' })
  const [versao, setVersao] = useState(0)

  useEffect(() => {
    let ativo = true
    buscar().then((r) => {
      if (!ativo) return
      setCarga((antes) => proximaCarga(antes, r, opcoes))
    })
    return () => {
      ativo = false
    }
    // `buscar` e `opcoes` são recriadas a cada render; a busca só se repete quando uma das `versao` muda.
    // Telas com parâmetro na rota (ex.: :id) são remontadas com key={id}.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [versao, opcoes.versao])

  const recarregar = useCallback(() => setVersao((v) => v + 1), [])
  const ajustar = useCallback((mudar: (dados: T) => T) => setCarga((c) => (c.situacao === 'ok' ? { ...c, dados: mudar(c.dados) } : c)), [])
  return [carga, recarregar, ajustar]
}
