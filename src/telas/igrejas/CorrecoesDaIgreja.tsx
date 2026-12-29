import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { Mensagem, MostrarCarga } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import { CabecalhoFuncao } from '../../componentes/MenuDoModulo'
import { Chip } from '../../componentes/Telas'
import { ok } from '../../dados/cliente'
import { correcoesDeQuemNaoPreside } from '../../dados/correcoes'
import { listarPedidosCorrecao, responderCorrecao, type PedidoCorrecao } from '../../dados/igrejas'
import { useCarregar } from '../../estado/useCarregar'
import { useUmaVez } from '../../estado/useUmaVez'
import { NAO_PRESIDE_MAIS, soAGrafia, valorParaLer } from '../../utilitarios/correcao'
import { cnpjValido, formatarDataDeInstante } from '../../utilitarios/formatos'

/**
 * /igrejas/conferir/correcoes — Igrejas › Para conferir › Correções da igreja (rodada 33, opção 2, aprovada em
 * 24/11/2026): o nome e o CNPJ que quem preside pediu para corrigir, em cartões, separados das correções dos ministros.
 * "Conferir" abre o pedido com o cartão CNPJ ao lado (rodada 35); "Recusar" pede o motivo, que vai para o sino.
 */
export function CorrecoesDaIgreja() {
  const location = useLocation()
  const [carga, recarregar] = useCarregar(async () => {
    const [r, naoPresidem] = await Promise.all([listarPedidosCorrecao({ pendentes: true }), correcoesDeQuemNaoPreside()])
    return r.erro !== null ? r : ok({ pedidos: r.dados.filter((p) => p.pessoa_id === null && p.campo !== null), naoPresidem })
  })
  const [retorno, setRetorno] = useState<{ sucesso?: string; erro?: string }>({
    sucesso: (location.state as { mensagem?: string } | null)?.mensagem,
  })
  const concluir = (r: { erro: string | null }, sucesso: string) => {
    setRetorno(r.erro !== null ? { erro: r.erro } : { sucesso })
    if (r.erro === null) recarregar()
  }
  return (
    <div className="tela-nova">
      <CabecalhoFuncao
        modulo="Igrejas › Para conferir"
        titulo="Correções da igreja"
        sub='Quem preside a igreja pede pelo "Pedir correção", em Minha igreja › Dados. Só o Nome e o CNPJ.'
      />
      <Mensagem sucesso={retorno.sucesso} erro={retorno.erro} />
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {({ pedidos, naoPresidem }) =>
          pedidos.length === 0 ? (
            <p className="vazio bloco">Nenhuma correção de igreja esperando a conferência.</p>
          ) : (
            <ul className="cartoes-correcao" aria-label="Correções da igreja">
              {pedidos.map((p) => (
                <CartaoDaCorrecao key={p.id} p={p} naoPreside={naoPresidem.has(p.id)} aoConcluir={concluir} />
              ))}
            </ul>
          )
        }
      </MostrarCarga>
      <p className="nota-rodape">
        As correções dos ministros continuam em <strong>Ministros e inscrições › Correções pedidas</strong>. Aqui ficam só as da igreja, ao
        lado das igrejas novas e dos documentos. Elas também aparecem no painel de Igrejas, em "Precisam de atenção".
      </p>
    </div>
  )
}

const O_DADO = { igreja_cnpj: 'CNPJ', igreja_nome: 'Nome' } as const

function CartaoDaCorrecao({
  p,
  naoPreside,
  aoConcluir,
}: {
  p: PedidoCorrecao
  naoPreside: boolean
  aoConcluir: (r: { erro: string | null }, s: string) => void
}) {
  const [recusando, setRecusando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [enviando, umaVez] = useUmaVez()
  const nome = p.igreja?.nome ?? 'Igreja'
  const dado = p.campo === 'igreja_cnpj' || p.campo === 'igreja_nome' ? O_DADO[p.campo] : 'Dado'
  // a nota do sistema no pedido do nome (rodada 35): 'Só a grafia: o acento de "Cristã".'
  const grafia = p.campo === 'igreja_nome' ? soAGrafia(p.valor_atual, p.valor_pedido) : null
  return (
    <li className="cartao-correcao" aria-label={`Correção da igreja: ${nome}`}>
      <div className="cartao-correcao-topo">
        <Chip area="eventos">
          <Icone nome="igreja" tamanho={14} />
          Igreja
        </Chip>
        <span className="detalhe">{formatarDataDeInstante(p.criado_em)}</span>
      </div>
      <strong className="cartao-correcao-nome">{nome}</strong>
      <span className="detalhe">
        {dado} · pedido por {p.autor?.nome ?? 'quem preside'}
        {!naoPreside && ', que preside a igreja'}
      </span>
      {naoPreside && (
        <p className="aviso-texto">
          {NAO_PRESIDE_MAIS.igreja}. {NAO_PRESIDE_MAIS.recuse}
        </p>
      )}
      <div className="como-esta como-esta-cartao">
        <span className="rotulo-caixa-alta">Como está</span>
        <s>{valorParaLer(p.campo, p.valor_atual)}</s>
      </div>
      <div className="como-fica como-fica-cartao">
        <span className="rotulo-caixa-alta">Como deve ficar</span>
        <strong>{valorParaLer(p.campo, p.valor_pedido)}</strong>
      </div>
      {p.campo === 'igreja_cnpj' && p.valor_pedido && cnpjValido(p.valor_pedido) && (
        <span className="checagem-linha">
          <Icone nome="check" tamanho={16} traco={2.6} /> Os dígitos do CNPJ conferem
        </span>
      )}
      {grafia && <span className="detalhe nota-do-sistema">{grafia}</span>}
      {recusando ? (
        <form
          className="recusar-correcao"
          aria-label={`Recusar a correção de ${nome}`}
          onSubmit={(e) => {
            e.preventDefault()
            void umaVez(async () =>
              aoConcluir(
                await responderCorrecao(p.id, false, motivo),
                `Correção de ${nome}: recusada. O motivo foi para o sino de quem pediu.`,
              ),
            )
          }}
        >
          <label>
            Por que recusar? *
            <input required minLength={3} maxLength={1000} autoFocus value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          </label>
          <div className="acoes">
            <button type="button" className="botao botao-secundario" onClick={() => setRecusando(false)}>
              Cancelar
            </button>
            <button type="submit" className="botao botao-perigo-cheio" disabled={enviando}>
              Recusar a correção
            </button>
          </div>
        </form>
      ) : (
        <div className="cartao-correcao-acoes">
          <button type="button" className="botao botao-secundario" onClick={() => setRecusando(true)}>
            Recusar
          </button>
          <Link to={`/igrejas/conferir/correcoes/${p.id}`} className="botao">
            Conferir
          </Link>
        </div>
      )}
    </li>
  )
}
