import { Icone } from '../../componentes/Icone'
import { passosDoPedido, type PassoDoPedido, type PedidoDosPassos } from '../../utilitarios/passosDoPedido'

// Os passos do pedido de associação (rodada 38: `meu-pedido-3`, `associar-ao-vivo` e `inscricoes-ao-vivo`, aprovadas
// em 27/11/2026): um embaixo do outro, ligados por um traço (verde até onde já foi feito). Os textos (com a carga
// inicial aberta, o pedido termina na secretaria) estão em src/utilitarios/passosDoPedido.ts.

/** Os passos, um embaixo do outro, ligados por um traço. */
export function PassosEmTrilho({ passos, rotulo = 'Os passos do pedido' }: { passos: readonly PassoDoPedido[]; rotulo?: string }) {
  return (
    <ol className="passos-trilho" aria-label={rotulo}>
      {passos.map((p, i) => (
        <li key={`${i} ${p.titulo}`} className={`passo-${p.estado}`} aria-current={p.estado === 'agora' ? 'step' : undefined}>
          <span className="passo-trilho-bola" aria-hidden="true">
            {p.estado === 'feito' ? <Icone nome="check" tamanho={14} traco={3} /> : i + 1}
          </span>
          <span className="passo-trilho-texto">
            <strong>{p.titulo}</strong>
            <span>{p.detalhe}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}

/** Os passos do pedido de quem pediu (o Início, o Meu pedido e o enviado). */
export function PassosDoPedido({ pedido, cargaAberta }: { pedido: PedidoDosPassos | null; cargaAberta: boolean }) {
  return <PassosEmTrilho passos={passosDoPedido(pedido, cargaAberta)} />
}
