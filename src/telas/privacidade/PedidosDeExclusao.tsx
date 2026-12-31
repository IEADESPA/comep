import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { BotaoConfirmarNaLinha, Mensagem, MostrarCarga } from '../../componentes/Basicos'
import { Icone, type NomeIcone } from '../../componentes/Icone'
import { CampoMotivo, Janela } from '../../componentes/Janela'
import { Chip } from '../../componentes/Telas'
import {
  confirmarVolta,
  desfazerDesligamento,
  etapasDaExclusao,
  NINGUEM_RESPONDE_O_PROPRIO_PEDIDO,
  responderPedidoTitular,
  type PedidoDeExclusao,
} from '../../dados/privacidade'
import { useCarregar } from '../../estado/useCarregar'
import { atrasado, avisoDaLista, chipDoPedido, etapasDoPedido, linhasDoPedido, NOME_DO_TIPO } from '../../utilitarios/exclusaoAPedido'
import { formatarData, formatarDataDeInstante } from '../../utilitarios/formatos'
import { PassosEmTrilho } from '../pedido/PassosDoPedido'
import { Linhas } from './PecasDaExclusao'

// Administração › Termo de uso de dados › Pedidos de exclusão (23.9, #97, aprovada em 22/12/2026): em que pé está cada pedido, responder,
// parar a exclusão e as etapas. A situação, as datas e quem pode parar vêm do banco (interno.pedidos_de_exclusao).

type Concluir = (r: { erro: string | null }, sucesso: string) => boolean

export function PedidosDeExclusao({ pedidos, eu, concluir }: { pedidos: PedidoDeExclusao[]; eu: string | undefined; concluir: Concluir }) {
  const aviso = avisoDaLista(pedidos)
  return (
    <>
      <section className="bloco" aria-labelledby="titulo-pedidos-titulares">
        <h2 id="titulo-pedidos-titulares">Pedidos de exclusão</h2>
        {pedidos.length === 0 ? (
          <p className="vazio">Nenhum pedido.</p>
        ) : (
          <ul className="lista-linhas" aria-label="Pedidos de exclusão">
            {pedidos.map((p) => (
              <Pedido key={p.id} p={p} meu={p.pessoa_id === eu} concluir={concluir} />
            ))}
          </ul>
        )}
      </section>
      {aviso && (
        <p className="faixa-icone area-eventos">
          <Icone nome="relogio" tamanho={18} traco={2.4} />
          <span>
            <strong>{aviso[0]}</strong> {aviso[1]}
          </span>
        </p>
      )}
    </>
  )
}

function Pedido({ p, meu, concluir }: { p: PedidoDeExclusao; meu: boolean; concluir: Concluir }) {
  const [respondendo, setRespondendo] = useState(false)
  const [parando, setParando] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [primeira, segunda] = linhasDoPedido(p)
  async function confirmar() {
    setEnviando(true)
    concluir(await confirmarVolta(p.pessoa_id), `Volta confirmada: ${p.nome} fica, e os lembretes param.`)
    setEnviando(false)
  }
  // ninguém responde o próprio pedido (#205): o banco recusa, e aqui fica o porquê no lugar da resposta (#215)
  const responde = p.etapa === 'pendente' && !meu
  return (
    <li className={respondendo && responde ? 'linha-exclusao linha-retirada-respondendo' : 'linha-exclusao'} aria-label={`Pedido de ${p.nome}`}>
      <div className="linha-corpo">
        <strong>{p.nome}</strong>
        <span className="so-computador">{primeira}</span>
        <span className={atrasado(p) ? 'texto-perigo' : 'linha-exclusao-falta'}>{segunda}</span>
        {p.etapa === 'pendente' && meu && <span className="detalhe">{NINGUEM_RESPONDE_O_PROPRIO_PEDIDO[p.tipo]}</span>}
        {responde && respondendo && <Responder p={p} concluir={concluir} />}
      </div>
      <Chip area={chipDoPedido(p).area}>{chipDoPedido(p).texto}</Chip>
      {!(p.etapa === 'pendente' && meu) && (
        <span className="linha-exclusao-acao">
          {responde ? (
            <button type="button" className={respondendo ? 'botao botao-secundario' : 'botao'} aria-expanded={respondendo} onClick={() => setRespondendo((r) => !r)}>
              {respondendo ? 'Fechar' : 'Responder'}
            </button>
          ) : p.pode_parar ? (
            <button type="button" className="botao botao-secundario" onClick={() => setParando(true)}>
              {p.etapa === 'voltando' ? 'Desfazer a saída' : 'Parar a exclusão'}
            </button>
          ) : p.pode_confirmar ? (
            // pergunta antes: confirmada uma linha, a lista reordena, e o segundo clique cairia na de outra pessoa
            <BotaoConfirmarNaLinha texto="Confirmado com a pessoa" confirmar="Confirmar — a pessoa fica" desabilitado={enviando} aoConfirmar={() => void confirmar()} />
          ) : (
            <Link to={`/configuracoes/termo/${p.id}`} className="botao botao-secundario">
              Ver as etapas
            </Link>
          )}
        </span>
      )}
      {parando && <PararAExclusao p={p} aoFechar={() => setParando(false)} concluir={concluir} />}
    </li>
  )
}

/** A janela "Parar a exclusão" (23.9): a pessoa se arrependeu e telefonou, ou já tocou em "Mudei de ideia" e espera a secretaria. */
function PararAExclusao({ p, aoFechar, concluir }: { p: PedidoDeExclusao; aoFechar: () => void; concluir: Concluir }) {
  const [comoPediu, setComoPediu] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const voltando = p.etapa === 'voltando'
  const verbo = voltando ? 'Desfazer a saída' : 'Parar a exclusão'

  async function parar(e: FormEvent) {
    e.preventDefault()
    if (comoPediu.trim().length < 3) return setErro('Escreva como a pessoa pediu.')
    setEnviando(true)
    const r = await desfazerDesligamento(p.pessoa_id, comoPediu)
    setEnviando(false)
    if (r.erro !== null) return setErro(r.erro)
    aoFechar()
    concluir(r, p.tem_desligamento ? `Exclusão parada: ${p.nome} voltou ao COMEP, com o mesmo número (${p.numero}).` : 'Exclusão parada: nada é apagado.')
  }

  const linhas: [NomeIcone, string][] = [['check', `Nada é apagado${p.sai_em ? ` em ${formatarData(p.sai_em)}` : ''}.`]]
  if (p.tem_desligamento) {
    linhas.push(
      ['ministros', `O desligamento é desfeito na hora, sem assembleia, com o mesmo número (${p.numero}).`],
      ['cadeado', 'Os perfis de acesso, os cargos e as comissões de antes não voltam sozinhos.'],
    )
  }
  if (p.tem_pedido) linhas.push(['pedido', 'O pedido de associação volta ao ponto em que estava.'])

  return (
    <Janela tituloId="titulo-parar-exclusao" classe="janela-tirar janela-exclusao" aoFechar={aoFechar}>
      <form className="perfis-form" noValidate onSubmit={(e) => void parar(e)}>
        <h2 id="titulo-parar-exclusao">
          {verbo} de {p.nome}?
        </h2>
        <p>
          {voltando
            ? `A pessoa tocou em "Mudei de ideia" em ${formatarDataDeInstante(p.desistiu_em)}, dentro do prazo.`
            : `Só a pedido da pessoa, e até ${formatarData(p.voltar_ate)}. Ela também pode fazer isso sozinha, entrando no sistema.`}
        </p>
        <Linhas linhas={linhas} />
        <CampoMotivo valor={comoPediu} mudar={setComoPediu} rotulo="Como ela pediu" erroId={erro ? 'erro-parar-exclusao' : undefined} />
        <Mensagem erro={erro} id="erro-parar-exclusao" />
        <div className="perfis-botoes">
          <button type="button" className="botao botao-secundario" onClick={aoFechar}>
            Voltar
          </button>
          <button type="submit" className="botao" disabled={enviando}>
            {verbo}
          </button>
        </div>
      </form>
    </Janela>
  )
}

/** A resposta ao pedido: o que a pessoa escreveu e o que fazer. */
function Responder({ p, concluir }: { p: PedidoDeExclusao; concluir: Concluir }) {
  const [resposta, setResposta] = useState('')
  const [enviando, setEnviando] = useState(false)
  const retirada = p.tipo === 'retirada'
  async function responder(atendido: boolean, texto: string) {
    setEnviando(true)
    const aviso = !retirada
      ? 'Resposta guardada: a pessoa vê em Meu perfil › Privacidade.'
      : atendido
        ? 'Pedido atendido: o desligamento a pedido (Art. 8º, I) ficou registrado, quando a pessoa era associada, e os perfis de acesso saíram, menos o de Administrador técnico, que só a IEADESPA tira. Por 30 dias, dá para voltar atrás.'
        : 'Pedido fechado: a pessoa desistiu e continua no COMEP. Ela vê a resposta em Meu perfil › Privacidade.'
    concluir(await responderPedidoTitular(p.id, atendido, texto), aviso)
    setEnviando(false)
  }
  return (
    <>
      <span>{p.texto ? `O que a pessoa escreveu: ${p.texto}` : 'Sem motivo.'}</span>
      {retirada ? (
        <ResponderRetirada p={p} enviando={enviando} responder={responder} />
      ) : (
        <span className="form-linha">
          <label>
            Resposta *
            <input value={resposta} onChange={(e) => setResposta(e.target.value)} placeholder="O que foi feito, ou por que a lei manda guardar" />
          </label>
          <button type="button" className="botao" disabled={enviando || resposta.trim().length < 3} onClick={() => void responder(true, resposta)}>
            Atendido
          </button>
          <button type="button" className="botao botao-secundario" disabled={enviando || resposta.trim().length < 3} onClick={() => void responder(false, resposta)}>
            Não dá para atender
          </button>
        </span>
      )}
    </>
  )
}

/**
 * A resposta à retirada do consentimento (portão de 28/11/2026): primeiro a escolha (atender ou "a pessoa desistiu");
 * só depois a resposta e o botão daquela escolha. Atender desliga, tira os perfis e fecha o pedido: a
 * tela mostra o que vai acontecer e pede a confirmação na própria linha, com o botão de perigo.
 */
function ResponderRetirada({
  p,
  enviando,
  responder,
}: {
  p: PedidoDeExclusao
  enviando: boolean
  responder: (atendido: boolean, texto: string) => Promise<void>
}) {
  const [escolha, setEscolha] = useState<'atender' | 'desistiu' | null>(null)
  const [resposta, setResposta] = useState('')
  const curta = resposta.trim().length < 3
  return (
    <div className="retirada-responder">
      <fieldset className="opcoes-radio">
        <legend>O que fazer com o pedido</legend>
        <label className="caixa-marcar">
          <input type="radio" name={`retirada-${p.id}`} checked={escolha === 'atender'} onChange={() => setEscolha('atender')} />
          <span>
            <strong>Atender: registrar o desligamento</strong> (a pessoa sai do COMEP)
          </span>
        </label>
        <label className="caixa-marcar">
          <input type="radio" name={`retirada-${p.id}`} checked={escolha === 'desistiu'} onChange={() => setEscolha('desistiu')} />
          <span>
            <strong>A pessoa desistiu</strong> (ela continua no COMEP)
          </span>
        </label>
      </fieldset>
      {escolha === 'atender' && (
        <div className="confirmar-caixa retirada-sem-volta">
          <p>
            <strong>Ao confirmar:</strong>
          </p>
          <ul>
            <li>{p.nome} sai do COMEP: se é associado, fica registrado o desligamento a pedido (Estatuto, Art. 8º, I), com a data de hoje;</li>
            <li>os perfis de acesso saem, menos o de Administrador técnico, se houver (só a IEADESPA o tira);</li>
            <li>o sistema fecha para a pessoa, menos a página dos dados dela;</li>
            <li>por 30 dias, ela pode mudar de ideia, e a secretaria desfaz o desligamento; depois, a volta é só pela assembleia.</li>
          </ul>
        </div>
      )}
      {escolha === 'desistiu' && <p className="retirada-desistiu">O pedido fecha como “Desistiu”: a pessoa continua no COMEP, com os perfis de acesso.</p>}
      {escolha !== null && (
        <span className="form-linha">
          <label>
            Resposta *
            <input value={resposta} onChange={(e) => setResposta(e.target.value)} placeholder="O que foi combinado com a pessoa" />
          </label>
          {escolha === 'atender' ? (
            <button type="button" className="botao botao-perigo-cheio" disabled={enviando || curta} onClick={() => void responder(true, resposta)}>
              Confirmar o desligamento
            </button>
          ) : (
            <button type="button" className="botao botao-secundario" disabled={enviando || curta} onClick={() => void responder(false, resposta)}>
              Fechar o pedido: a pessoa desistiu
            </button>
          )}
        </span>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------
// /configuracoes/termo/:pedidoId — as etapas de um pedido (23.9)
// ---------------------------------------------------------------------

export function EtapasDaExclusaoPagina() {
  const { pedidoId = '' } = useParams()
  return <Etapas key={pedidoId} pedidoId={pedidoId} />
}

function Etapas({ pedidoId }: { pedidoId: string }) {
  const [carga, recarregar] = useCarregar(() => etapasDaExclusao(pedidoId))
  return (
    <div className="tela-nova">
      <p className="trilha so-computador">
        <Link to="/configuracoes/termo">← Pedidos de exclusão</Link>
      </p>
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {(e) => (
          <>
            <div className="cabecalho-nova">
              <div className="titulo-com-voltar">
                <Link to="/configuracoes/termo" className="voltar-celular so-celular" aria-label="Voltar para os pedidos de exclusão">
                  <Icone nome="voltar" tamanho={24} traco={2.4} />
                </Link>
                <h1>{e.nome}</h1>
              </div>
              <p className="sub-tela so-computador">
                {e.numero && `nº ${e.numero} · `}
                {e.do_pedido ? 'só o pedido de associação' : NOME_DO_TIPO[e.tipo].toLowerCase()}
              </p>
            </div>
            <div className="retirar-colunas etapas-colunas">
              <section className="bloco" aria-labelledby="titulo-etapas">
                <h2 id="titulo-etapas">As etapas</h2>
                <PassosEmTrilho rotulo="As etapas da exclusão" passos={etapasDoPedido(e)} />
              </section>
              <div className="retirar-coluna">
                {!e.do_pedido && (
                  <section className="bloco" aria-labelledby="titulo-para-sempre">
                    <h2 id="titulo-para-sempre">O que fica para sempre</h2>
                    <Linhas
                      linhas={[
                        ['ministros', `O nome${e.numero ? ` e o número ${e.numero}` : ''}.`],
                        ['texto', 'As atas em que o nome aparece.'],
                      ]}
                    />
                  </section>
                )}
                {(e.etapa === 'nos_30_dias' || e.etapa === 'passou' || e.etapa === 'apagado') && !e.falta && (
                  <section className="bloco" aria-labelledby="titulo-ninguem-faz">
                    <h2 id="titulo-ninguem-faz">Ninguém precisa fazer nada</h2>
                    <Linhas
                      linhas={[
                        [
                          'relogio',
                          e.limpeza_ligada || e.etapa === 'apagado'
                            ? 'As etapas andam sozinhas, cada uma no seu dia.'
                            : 'A data em que os dados saem aparece aqui quando for marcada.',
                        ],
                        ['alerta', 'Se uma etapa falhar, a secretaria, a presidência e a equipe técnica recebem o aviso no sino.'],
                      ]}
                    />
                  </section>
                )}
              </div>
            </div>
          </>
        )}
      </MostrarCarga>
    </div>
  )
}
