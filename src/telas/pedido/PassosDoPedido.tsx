import { Icone } from '../../componentes/Icone'
import { passosDoPedido, type PedidoDosPassos } from '../../utilitarios/passosDoPedido'

// Os três passos do pedido de associação, no Início de quem ainda não tem perfil, no "Meu pedido" e na análise. Os
// textos (com a carga inicial aberta, o pedido termina na secretaria) estão em src/utilitarios/passosDoPedido.ts.

/** Os passos em linha (notebook) ou um embaixo do outro. */
export function PassosDoPedido({
  pedido,
  cargaAberta,
  emLinha = false,
}: {
  pedido: PedidoDosPassos | null
  cargaAberta: boolean
  emLinha?: boolean
}) {
  return (
    <ol className={emLinha ? 'passos passos-linha' : 'passos'}>
      {passosDoPedido(pedido, cargaAberta).map((p, i) => (
        <li key={p.titulo} className={`passo passo-${p.estado}`}>
          <span className="passo-bola" aria-hidden="true">
            {p.estado === 'feito' ? <Icone nome="check" tamanho={18} traco={3} /> : i + 1}
          </span>
          <span className="passo-texto">
            <strong>{p.titulo}</strong>
            <span>{p.detalhe}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}
