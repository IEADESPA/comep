import type { ReactNode } from 'react'
import { Icone, type Area, type NomeIcone } from '../../componentes/Icone'
import { formatarData } from '../../utilitarios/formatos'

// As peças do pedido em 3 passos e do "Meu pedido" (rodada 38, 13.9 e 13.10, aprovadas em 27/11/2026): a etapa
// ("Passo 2 de 3", a barra e o título), a faixa da fundação, a faixa de aviso e a nota com ícone.

/** "Passo 2 de 3 · uns 5 minutos", a barra dos 3 passos e o título da etapa. */
export function EtapaDoPedido({ numero, titulo }: { numero: 1 | 2 | 3; titulo: string }) {
  return (
    <div className="etapa-pedido">
      <div className="etapa-pedido-topo">
        <span>Passo {numero} de 3</span>
        <span>uns 5 minutos</span>
      </div>
      <div className="etapa-pedido-barra" aria-hidden="true">
        {[1, 2, 3].map((i) => (
          <span key={i} className={i <= numero ? 'etapa-feita' : undefined} />
        ))}
      </div>
      <h1>{titulo}</h1>
    </div>
  )
}

/** Uma faixa com a cor do assunto e o ícone (o aviso que pede atenção). */
export function FaixaDeAviso({ area, icone, children }: { area: Area; icone: NomeIcone; children: ReactNode }) {
  return (
    <p className={`faixa-aviso area-${area}`}>
      <Icone nome={icone} tamanho={18} traco={2.4} />
      <span>{children}</span>
    </p>
  )
}

/** "Até 10/12/2026: quem se cadastra entra como associado anterior ao sistema..." (a carga inicial aberta). */
export function FaixaDaFundacao({ ate }: { ate: string }) {
  return (
    <FaixaDeAviso area="financas" icone="check">
      <strong>Até {formatarData(ate)}:</strong> quem se cadastra entra como <strong>associado anterior ao sistema</strong>{' '}
      (Estatuto, Art. 7º, a), sem esperar a assembleia. A secretaria confere e aprova aqui mesmo.
    </FaixaDeAviso>
  )
}

/** Uma nota curta, em cinza, com o ícone. */
export function NotaComIcone({ icone, children, className }: { icone: NomeIcone; children: ReactNode; className?: string }) {
  return (
    <p className={className ? `pedido-nota-com-icone ${className}` : 'pedido-nota-com-icone'}>
      <Icone nome={icone} tamanho={17} />
      <span>{children}</span>
    </p>
  )
}
