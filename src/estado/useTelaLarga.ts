import { useSyncExternalStore } from 'react'

// A tela do computador (900 px ou mais, a mesma divisa do estilos.css) ou a do celular. Para quando o desenho
// aprovado muda a FORMA da tela, e não só o tamanho: no computador uma janela sobre a lista, no celular uma tela
// própria (ex.: "Dar um perfil", rodada 38). Quando é só tamanho, basta o CSS.
const CONSULTA = '(min-width: 900px)'

function assinar(avisar: () => void): () => void {
  const lista = window.matchMedia?.(CONSULTA)
  if (!lista) return () => {}
  lista.addEventListener('change', avisar)
  return () => lista.removeEventListener('change', avisar)
}

const agora = () => window.matchMedia?.(CONSULTA).matches ?? true

export function useTelaLarga(): boolean {
  return useSyncExternalStore(assinar, agora, () => true)
}
