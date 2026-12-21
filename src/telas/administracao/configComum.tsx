// O alto de cada página das Configurações abaixo do início em cartões (configuracoes-2, 32.2, rodada 38).
import { Link } from 'react-router'
import { Icone } from '../../componentes/Icone'
import { useNaTrilha } from '../../estado/trilha'

/**
 * O alto de uma página das Configurações. No computador, "Administração › Configurações" em cima e o nome, e o nome
 * também no fim da trilha do alto. No celular, a seta volta ao início das Configurações (o alto do celular continua o do
 * sistema, com o seletor das funções: a divergência aceita em 28/11/2026 nas telas da rodada 38). O `complemento` vem depois
 * do nome, só no computador ("Pagamentos: os dados para pagar").
 */
export function CabecalhoConfig({ titulo, complemento }: { titulo: string; complemento?: string }) {
  useNaTrilha(titulo)
  return (
    <div className="cabecalho-funcao config-cabecalho">
      <div className="cabecalho-funcao-texto">
        <span className="cabecalho-funcao-modulo so-computador">Administração › Configurações</span>
        <div className="titulo-com-voltar">
          <Link to="/configuracoes" className="voltar-celular so-celular" aria-label="Voltar para Configurações">
            <Icone nome="voltar" tamanho={24} traco={2.4} />
          </Link>
          <h1>
            {titulo}
            {complemento && <span className="so-computador">{complemento}</span>}
          </h1>
        </div>
      </div>
    </div>
  )
}
