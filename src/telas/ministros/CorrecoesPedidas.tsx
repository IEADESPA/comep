import { CabecalhoFuncao } from '../../componentes/MenuDoModulo'
import { CorrecoesPendentes } from '../portal/PedidosCorrecao'
import { TrocasPendentes } from './TrocasPendentes'

/**
 * /ministros/correcoes — Ministros e inscrições › Correções pedidas: o que os ministros e os pastores presidentes
 * pediram para corrigir no cadastro dos ministros, e as trocas de igreja pedidas pelo perfil. O pedido com o documento
 * anexo abre em /ministros/correcoes/:id (rodada 35). O nome e o CNPJ da igreja ficam em Igrejas › Para conferir
 * (rodada 33).
 */
export function CorrecoesPedidas() {
  return (
    <div className="tela-nova">
      <CabecalhoFuncao
        modulo="Ministros e inscrições"
        titulo="Correções pedidas"
        sub="Os ministros pedem pelo perfil, e o presidente da igreja, pela Minha igreja. O pedido com documento se confere com ele aberto ao lado. Aceita, a correção entra sozinha no cadastro."
      />
      <CorrecoesPendentes />
      <TrocasPendentes />
    </div>
  )
}
