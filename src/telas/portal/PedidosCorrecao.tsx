// Pedidos de correção no cadastro. Desde a parte 4 das telas novas (18/11/2026) são ESTRUTURADOS: nada de texto livre,
// porque a pessoa digita errado. Quem pede escolhe o dado numa lista fechada, vê como está e diz como deve ficar; a
// secretaria (ou a presidência) aceita, e a correção entra sozinha no cadastro, ou recusa com o motivo.
import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { Mensagem, MostrarCarga } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import { Selo } from '../../componentes/Telas'
import { ok } from '../../dados/cliente'
import { anexosDosPedidos, correcoesDeQuemNaoPreside } from '../../dados/correcoes'
import {
  listarPedidosCorrecao,
  NOME_DA_SITUACAO_PEDIDO,
  NOME_DO_CAMPO,
  responderCorrecao,
  type PedidoCorrecao,
} from '../../dados/igrejas'
import { useCarregar } from '../../estado/useCarregar'
import { useUmaVez } from '../../estado/useUmaVez'
import { NAO_PRESIDE_MAIS, valorParaLer } from '../../utilitarios/correcao'
import { formatarDataDeInstante } from '../../utilitarios/formatos'

const CLASSE = { pendente: 'etiqueta etiqueta-conferencia', atendido: 'etiqueta etiqueta-ok', recusado: 'etiqueta etiqueta-atraso' }

/** De quem é o pedido: o nome do ministro ou, no pedido da igreja (D-10), o nome da igreja. */
function nomeDoPedido(p: PedidoCorrecao, nomes?: Map<string, string>): string {
  if (p.pessoa_id === null) return p.igreja?.nome ?? 'Igreja'
  return p.pessoa?.nome ?? nomes?.get(p.pessoa_id) ?? 'Ministro'
}

/** O que foi pedido, numa linha: "Título: Evangelista → Presbítero" (o pedido antigo mostra o texto). */
export function ResumoDaCorrecao({ p }: { p: PedidoCorrecao }) {
  if (!p.campo) return <q className="texto-justificativa">{p.texto}</q>
  return (
    <span className="resumo-correcao">
      <span>{NOME_DO_CAMPO[p.campo]}: </span>
      {/* S5-05: o pedido do e-mail não guarda o de hoje (quem preside não pode ler o e-mail do ministro) */}
      {p.campo === 'email' && !p.valor_atual ? (
        <span className="detalhe">{valorParaLer(p.campo, null)}</span>
      ) : (
        <s>{valorParaLer(p.campo, p.valor_atual)}</s>
      )}{' '}
      → <strong>{valorParaLer(p.campo, p.valor_pedido)}</strong>
    </span>
  )
}

/** O selo da resposta da secretaria. */
export function SeloDaCorrecao({ p }: { p: PedidoCorrecao }) {
  if (p.situacao === 'atendido') {
    return <Selo tipo="aprovado">Aceita{p.respondido_em ? ` em ${formatarDataDeInstante(p.respondido_em)}` : ''}</Selo>
  }
  if (p.situacao === 'recusado') return <Selo tipo="recusado">Recusada{p.resposta ? `: ${p.resposta}` : ''}</Selo>
  return <Selo tipo="analise">Esperando a secretaria</Selo>
}

/**
 * A lista dos pedidos, com a resposta da secretaria. `nomes` completa o nome de quem a RLS não deixa ler. Quem preside
 * vê aqui também os pedidos da igreja (o nome e o CNPJ, D-10).
 */
export function ListaDePedidos({ pedidos, nomes }: { pedidos: PedidoCorrecao[]; nomes?: Map<string, string> }) {
  if (pedidos.length === 0) return <p className="vazio">Nenhum pedido de correção.</p>
  return (
    <ul className="lista" aria-label="Pedidos de correção">
      {pedidos.map((p) => {
        const nome = nomeDoPedido(p, nomes)
        return (
          <li key={p.id} className="lista-item lista-item-estatico" aria-label={`Pedido de correção: ${nome}`}>
            <strong>{nome}</strong>
            <ResumoDaCorrecao p={p} />
            <span>
              <span className={CLASSE[p.situacao]}>{NOME_DA_SITUACAO_PEDIDO[p.situacao]}</span> pedido em {formatarDataDeInstante(p.criado_em)}
            </span>
            {p.resposta && <span>Resposta da secretaria: {p.resposta}</span>}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * Para a secretaria e a presidência: os pedidos dos MINISTROS esperando resposta (Ministros e inscrições › Correções
 * pedidas). Os da igreja (o nome e o CNPJ) ficam em Igrejas › Para conferir › Correções da igreja (rodada 33). O pedido
 * com o documento anexo se confere ao lado dele (rodada 35): o botão leva à página de conferir.
 */
export function CorrecoesPendentes() {
  const location = useLocation()
  const [carga, recarregar] = useCarregar(async () => {
    const [r, naoPresidem] = await Promise.all([listarPedidosCorrecao({ pendentes: true }), correcoesDeQuemNaoPreside()])
    if (r.erro !== null) return r
    const pedidos = r.dados.filter((p) => p.pessoa_id !== null)
    const anexos = await anexosDosPedidos(pedidos.map((p) => p.id))
    if (anexos.erro !== null) return anexos
    return ok({ pedidos, naoPresidem, comDocumento: new Set(anexos.dados.filter((a) => a.papel === 'prova').map((a) => a.pedido_id)) })
  })
  // a resposta dada na página de conferir volta para cá como mensagem
  const [retorno, setRetorno] = useState<{ sucesso?: string; erro?: string }>({
    sucesso: (location.state as { mensagem?: string } | null)?.mensagem,
  })
  const concluir = (r: { erro: string | null }, sucesso: string) => {
    setRetorno(r.erro !== null ? { erro: r.erro } : { sucesso })
    if (r.erro === null) recarregar()
  }
  return (
    <MostrarCarga carga={carga} recarregar={recarregar}>
      {({ pedidos, naoPresidem, comDocumento }) => (
        <section className="painel" aria-labelledby="titulo-correcoes">
          <h2 id="titulo-correcoes">Correções no cadastro ({pedidos.length})</h2>
          <p className="detalhe">Aceita, a correção entra sozinha no cadastro. Para recusar, diga o motivo.</p>
          <Mensagem sucesso={retorno.sucesso} erro={retorno.erro} />
          {pedidos.length === 0 ? (
            <p className="vazio">Nenhum pedido de correção esperando.</p>
          ) : (
            <ul className="lista-linhas bloco" aria-label="Pedidos de correção pendentes">
              {pedidos.map((p) => (
                <Pendente key={p.id} p={p} naoPreside={naoPresidem.has(p.id)} comDocumento={comDocumento.has(p.id)} aoConcluir={concluir} />
              ))}
            </ul>
          )}
        </section>
      )}
    </MostrarCarga>
  )
}

function Pendente({
  p,
  naoPreside,
  comDocumento,
  aoConcluir,
}: {
  p: PedidoCorrecao
  naoPreside: boolean
  comDocumento: boolean
  aoConcluir: (r: { erro: string | null }, s: string) => void
}) {
  const [recusando, setRecusando] = useState(false)
  const [resposta, setResposta] = useState('')
  const [enviando, umaVez] = useUmaVez()
  const nome = nomeDoPedido(p)
  const estruturado = p.campo !== null
  return (
    <li className="correcao-pendente" aria-label={`Correção: ${nome}`}>
      <span className="linha-corpo">
        <strong>
          <Link to={`/ministros/${p.pessoa_id}`}>{nome}</Link>
          {p.campo && ` · ${NOME_DO_CAMPO[p.campo]}`}
        </strong>
        <ResumoDaCorrecao p={p} />
        <span>
          Pedido por {p.autor?.nome ?? '—'} em {formatarDataDeInstante(p.criado_em)}
        </span>
        {naoPreside && (
          <span className="aviso-texto">
            {NAO_PRESIDE_MAIS.ministro}. {NAO_PRESIDE_MAIS.recuse}
          </span>
        )}
        {comDocumento && (
          <span className="correcao-com-documento">
            <Icone nome="clipe" tamanho={14} /> Com o documento anexo: confira antes de aceitar
          </span>
        )}
        {recusando && (
          <form
            className="form-linha form-compacto"
            aria-label={`Recusar a correção de ${nome}`}
            onSubmit={(e) => {
              e.preventDefault()
              void umaVez(async () => aoConcluir(await responderCorrecao(p.id, false, resposta), `Correção de ${nome}: recusada.`))
            }}
          >
            <label>
              Motivo *
              <input required maxLength={1000} value={resposta} onChange={(e) => setResposta(e.target.value)} />
            </label>
            <button type="submit" className="botao botao-perigo-cheio" disabled={enviando}>
              Recusar a correção
            </button>
            <button type="button" className="botao-texto" onClick={() => setRecusando(false)}>
              Cancelar
            </button>
          </form>
        )}
      </span>
      {!recusando && (
        <span className="acoes-item">
          <button type="button" className="botao botao-secundario" disabled={enviando} onClick={() => setRecusando(true)}>
            Recusar
          </button>
          {comDocumento ? (
            // o documento se confere aberto ao lado, com os itens marcados (rodada 35): aqui não se aceita direto
            <Link to={`/ministros/correcoes/${p.id}`} className="botao">
              Conferir
            </Link>
          ) : (
            <button
              type="button"
              className="botao"
              disabled={enviando}
              onClick={() =>
                void umaVez(async () =>
                  aoConcluir(
                    await responderCorrecao(p.id, true, ''),
                    estruturado ? `Correção de ${nome}: aceita e já no cadastro.` : `Correção de ${nome}: atendida.`,
                  ),
                )
              }
            >
              {estruturado ? 'Aceitar' : 'Atendido'}
            </button>
          )}
        </span>
      )}
    </li>
  )
}
