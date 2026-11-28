import { buscarFimDaCargaInicial } from '../dados/cargaInicial'
import { cargaInicialAberta } from '../utilitarios/cargaInicial'
import { hojeIso } from '../utilitarios/formatos'
import { useCarregar } from './useCarregar'

/**
 * A carga inicial está aberta hoje, e até quando? (a data das Configurações, no fuso de Parauapebas). Enquanto carrega,
 * ou sem a data, conta como fechada: a tela mostra o caminho do estatuto, e o banco confere de novo.
 */
export function useCargaInicial(): { aberta: boolean; ate: string | null } {
  const [carga] = useCarregar(buscarFimDaCargaInicial)
  const ate = carga.situacao === 'ok' ? carga.dados : null
  return { aberta: cargaInicialAberta(ate, hojeIso()), ate }
}
