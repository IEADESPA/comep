import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Aviso, Mensagem, MostrarCarga } from '../../componentes/Basicos'
import { Icone, type NomeIcone } from '../../componentes/Icone'
import { CabecalhoFuncao } from '../../componentes/MenuDoModulo'
import { VisorDoDocumento } from '../../componentes/VisorDoDocumento'
import { ok } from '../../dados/cliente'
import {
  anexosDosPedidos,
  buscarPedidoCorrecao,
  conferenciaDaCorrecao,
  correcoesDeQuemNaoPreside,
  type AnexoDoPedido,
  type ConferenciaDoSistema,
} from '../../dados/correcoes'
import { responderCorrecao, type PedidoCorrecao } from '../../dados/igrejas'
import { useSessao } from '../../estado/contexto'
import { useCarregar } from '../../estado/useCarregar'
import { useUmaVez } from '../../estado/useUmaVez'
import { COM_O_DOCUMENTO, CONFIRA_NO_DOCUMENTO, NAO_PRESIDE_MAIS, NOME_DO_DOCUMENTO, oSistemaConferiu, valorParaLer } from '../../utilitarios/correcao'
import { formatarData, formatarDataDeInstante, formatarDiaEHora, hojeIso } from '../../utilitarios/formatos'

/**
 * Conferir a correção com o documento aberto ao lado (rodada 35, telas 3 e 4, aprovadas em 25/11/2026):
 *   * /ministros/correcoes/:id — o pedido do ministro (Ministros e inscrições › Correções pedidas);
 *   * /igrejas/conferir/correcoes/:id — o pedido da igreja (Igrejas › Para conferir › Correções da igreja).
 * À esquerda: o que muda, o que o sistema já conferiu, o que conferir no documento (obrigatório para aceitar; pergunta 2
 * do plano, respondida em 26/11) e o que acontece ao aceitar. À direita: o documento, só para conferir.
 */
export function ConferirCorrecao({ daIgreja }: { daIgreja: boolean }) {
  const { id = '' } = useParams()
  return <Conteudo key={id} id={id} daIgreja={daIgreja} />
}

type Campo = NonNullable<PedidoCorrecao['campo']>

const VOLTAR_DA_CORRECAO = { igreja: '/igrejas/conferir/correcoes', ministro: '/ministros/correcoes' } as const

function Conteudo({ id, daIgreja }: { id: string; daIgreja: boolean }) {
  const [carga, recarregar] = useCarregar(async () => {
    const [pedido, anexos, conferencia, naoPresidem] = await Promise.all([
      buscarPedidoCorrecao(id),
      anexosDosPedidos([id]),
      conferenciaDaCorrecao(id),
      correcoesDeQuemNaoPreside(),
    ])
    if (pedido.erro !== null) return pedido
    if (anexos.erro !== null) return anexos
    // o pedido respondido não tem mais o que conferir: o banco recusa, e a tela não mostra o quadro
    return ok({ pedido: pedido.dados, anexos: anexos.dados, conferencia: conferencia.erro === null ? conferencia.dados : null, naoPresidem })
  })
  const modulo = daIgreja ? 'Igrejas › Para conferir' : 'Ministros e inscrições › Correções pedidas'
  const voltar = daIgreja ? VOLTAR_DA_CORRECAO.igreja : VOLTAR_DA_CORRECAO.ministro
  return (
    <div className="tela-nova">
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {({ pedido, anexos, conferencia, naoPresidem }) =>
          // o pedido de outro tipo (do ministro no endereço da igreja e vice-versa) é tratado como o que não existe
          !pedido || !pedido.campo || (pedido.pessoa_id === null) !== daIgreja ? (
            <>
              <CabecalhoFuncao modulo={modulo} titulo="Conferir a correção" />
              <Aviso titulo="Pedido não encontrado">
                <p>
                  Ele pode ter sido respondido ou não existir. <Link to={voltar}>Voltar à lista</Link>
                </p>
              </Aviso>
            </>
          ) : (
            <Conferir
              pedido={pedido}
              campo={pedido.campo}
              anexos={anexos}
              conferencia={conferencia}
              naoPreside={naoPresidem.has(pedido.id)}
              daIgreja={daIgreja}
              modulo={modulo}
              voltar={voltar}
            />
          )
        }
      </MostrarCarga>
    </div>
  )
}

/** "do CPF", "do nome da mãe": o dado no fim do título ("Conferir a correção do CPF"). */
const DO_DADO: Record<Campo, string> = {
  nome: 'do nome',
  cpf: 'do CPF',
  nome_mae: 'do nome da mãe',
  nome_pai: 'do nome do pai',
  titulo: 'do título',
  telefone: 'do telefone',
  email: 'do e-mail',
  funcao: 'da função',
  igreja: 'da igreja',
  igreja_cnpj: 'do CNPJ',
  igreja_nome: 'do nome',
}

/** "O CPF novo entra no cadastro, na hora." */
const O_NOVO: Record<Campo, string> = {
  nome: 'O nome novo',
  cpf: 'O CPF novo',
  nome_mae: 'O nome da mãe, corrigido,',
  nome_pai: 'O nome do pai, corrigido,',
  titulo: 'O título novo',
  telefone: 'O telefone novo',
  email: 'O e-mail novo',
  funcao: 'A função nova',
  igreja: 'A igreja nova',
  igreja_cnpj: 'O CNPJ novo',
  igreja_nome: 'O nome novo',
}

function Conferir({
  pedido,
  campo,
  anexos,
  conferencia,
  naoPreside,
  daIgreja,
  modulo,
  voltar,
}: {
  pedido: PedidoCorrecao
  campo: Campo
  anexos: AnexoDoPedido[]
  conferencia: ConferenciaDoSistema | null
  /** quem pediu presidia a igreja e não a preside mais: o banco não aceita */
  naoPreside: boolean
  daIgreja: boolean
  modulo: string
  voltar: string
}) {
  const navigate = useNavigate()
  const { estado } = useSessao()
  const eu = estado.situacao === 'logado' && estado.conta?.tipo === 'ok' ? estado.conta.conta.nome : 'quem conferiu'
  const itens = CONFIRA_NO_DOCUMENTO[campo] ?? []
  const [marcados, setMarcados] = useState<boolean[]>(() => itens.map(() => false))
  const [recusando, setRecusando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, umaVez] = useUmaVez()
  const prova = anexos.find((a) => a.papel === 'prova') ?? null
  const ata = anexos.find((a) => a.papel === 'ata') ?? null
  const [aberto, setAberto] = useState<'prova' | 'ata'>('prova')
  const pendente = pedido.situacao === 'pendente'
  const nome = daIgreja ? (pedido.igreja?.nome ?? 'Igreja') : (pedido.pessoa?.nome ?? 'Ministro')
  const proprio = !daIgreja && pedido.pedido_por === pedido.pessoa_id
  const quemPediu = naoPreside
    ? `pedido por ${pedido.autor?.nome ?? 'quem presidia a igreja'}`
    : daIgreja
      ? `pedido por ${pedido.autor?.nome ?? 'quem preside'}, que preside a igreja`
      : proprio
        ? 'pedido por ele mesmo'
        : `pedido por ${pedido.autor?.nome ?? 'quem preside a igreja dele'}, que preside a igreja dele`

  async function aceitar() {
    if (marcados.some((m) => !m)) {
      setErro('Confira os itens do documento: marque cada um antes de aceitar.')
      return
    }
    setErro(null)
    const r = await responderCorrecao(pedido.id, true, '')
    if (r.erro !== null) setErro(r.erro)
    else navigate(voltar, { state: { mensagem: `Correção ${DO_DADO[campo]} de ${nome}: aceita e já no cadastro.` } })
  }

  async function recusar() {
    const r = await responderCorrecao(pedido.id, false, motivo)
    if (r.erro !== null) setErro(r.erro)
    else
      navigate(voltar, { state: { mensagem: `Correção ${DO_DADO[campo]} de ${nome}: recusada. O motivo foi para o sino de quem pediu.` } })
  }

  const aoAceitar: { icone: NomeIcone; texto: string }[] = [{ icone: 'check', texto: `${O_NOVO[campo]} entra no cadastro, na hora.` }]
  if (daIgreja) {
    aoAceitar.push({ icone: 'documento', texto: 'O cartão vai para a aba Documentos da igreja, no lugar do antigo.' })
    if (ata) aoAceitar.push({ icone: 'documento', texto: 'A ata que mudou o estatuto vai para Documentos, como outro documento.' })
    aoAceitar.push({ icone: 'sino', texto: 'Quem preside recebe a resposta no sino.' })
  } else {
    if (prova) {
      aoAceitar.push({
        icone: 'cadeado',
        texto: `O documento é apagado em 30 dias. Fica o registro: conferido ${COM_O_DOCUMENTO[prova.documento]}, em ${formatarData(hojeIso())}, por ${eu}.`,
      })
    }
    aoAceitar.push({ icone: 'sino', texto: proprio ? 'Ele recebe a resposta no sino.' : 'Ele e quem pediu recebem a resposta no sino.' })
  }

  const sistema = oSistemaConferiu(campo, conferencia ?? { anexo: prova !== null, digitos_ok: null, unico: null })

  const botoes = (curto: boolean) =>
    pendente && !recusando ? (
      <>
        <button type="button" className="botao botao-secundario" disabled={enviando} onClick={() => setRecusando(true)}>
          Recusar
        </button>
        <button type="button" className="botao" disabled={enviando} onClick={() => void umaVez(aceitar)}>
          {curto ? 'Aceitar' : 'Aceitar a correção'}
        </button>
      </>
    ) : undefined

  return (
    <>
      <div className="so-computador">
        <CabecalhoFuncao modulo={modulo} titulo={`Conferir a correção ${DO_DADO[campo]}`} acoes={botoes(false)} />
      </div>
      {/* celular: o título curto com a seta para a lista e os dois botões em cima (rodada 35, tela 4 no celular) */}
      <div className="so-celular conferir-topo-celular">
        <div className="titulo-com-voltar">
          <Link to={voltar} className="voltar-celular" aria-label="Voltar à lista">
            <Icone nome="voltar" tamanho={24} traco={2.4} />
          </Link>
          <h1>Conferir {DO_DADO[campo].replace(/^d/, '')}</h1>
        </div>
        {pendente && !recusando && <div className="conferir-botoes-celular">{botoes(true)}</div>}
      </div>
      <Mensagem erro={erro} />
      {recusando && (
        <form
          className="bloco recusar-correcao"
          aria-label={`Recusar a correção de ${nome}`}
          onSubmit={(e) => {
            e.preventDefault()
            void umaVez(recusar)
          }}
        >
          <label>
            Por que recusar? * <span className="detalhe">(vai no sino de quem pediu)</span>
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
      )}
      {naoPreside && (
        <Aviso titulo={daIgreja ? NAO_PRESIDE_MAIS.igreja : NAO_PRESIDE_MAIS.ministro}>
          <p>{NAO_PRESIDE_MAIS.recuse}</p>
        </Aviso>
      )}
      {!pendente && (
        <Aviso titulo={pedido.situacao === 'atendido' ? 'Esta correção já foi aceita' : 'Esta correção já foi recusada'}>
          <p>
            Respondida em {formatarDataDeInstante(pedido.respondido_em)}
            {pedido.resposta ? `: ${pedido.resposta}` : '.'} <Link to={voltar}>Voltar à lista</Link>
          </p>
        </Aviso>
      )}
      <div className="conferir-correcao">
        <section className="bloco conferir-pedido" aria-label="O pedido">
          <div className="conferir-quem">
            <span className={daIgreja ? 'conferir-icone conferir-icone-igreja' : 'conferir-icone'} aria-hidden="true">
              <Icone nome={daIgreja ? 'igreja' : 'perfil'} tamanho={22} />
            </span>
            <span className="conferir-quem-texto">
              <strong>{nome}</strong>
              <span className="detalhe">
                {quemPediu} · {formatarDiaEHora(pedido.criado_em)}
              </span>
            </span>
          </div>
          <p className="rotulo-caixa-alta">O que muda: {DO_DADO[campo].replace(/^d/, '')}</p>
          <ComoEstaComoFica campo={campo} antes={pedido.valor_atual} depois={pedido.valor_pedido} />
        </section>
        {/* o documento logo depois do pedido: no celular vem antes do "Confira no documento"; no computador fica na coluna da direita */}
        <div className="conferir-documento">
          {ata && prova && (
            <div className="abas-pequenas" role="group" aria-label="Qual documento abrir">
              <button type="button" aria-pressed={aberto === 'prova'} onClick={() => setAberto('prova')}>
                {NOME_DO_DOCUMENTO[prova.documento]}
              </button>
              <button type="button" aria-pressed={aberto === 'ata'} onClick={() => setAberto('ata')}>
                {NOME_DO_DOCUMENTO[ata.documento]}
              </button>
            </div>
          )}
          <Documento anexo={aberto === 'ata' && ata ? ata : prova} proprio={proprio} daIgreja={daIgreja} />
        </div>
        {pendente && (sistema.length > 0 || itens.length > 0) && (
          <section className="bloco conferir-checagem" aria-label="Conferência">
            {sistema.length > 0 && (
              <>
                <h2>O sistema já conferiu</h2>
                <ul className="lista-checagem" aria-label="O que o sistema já conferiu">
                  {sistema.map((c) => (
                    <li key={c.texto} className={c.ok ? 'checagem-ok' : 'checagem-falha'}>
                      <span className="checagem-caixa" aria-hidden="true">
                        <Icone nome={c.ok ? 'check' : 'x'} tamanho={14} traco={3} />
                      </span>
                      {c.texto}
                      <span className="somente-leitor">{c.ok ? ': sim' : ': não'}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {itens.length > 0 && (
              <fieldset className="confira-no-documento">
                <legend>Confira no documento</legend>
                {itens.map((texto, i) => (
                  <label key={texto} className="caixa-confira">
                    <input
                      type="checkbox"
                      checked={marcados[i]}
                      onChange={(e) => {
                        const v = e.target.checked
                        setMarcados((m) => m.map((x, j) => (j === i ? v : x)))
                        setErro(null)
                      }}
                    />
                    {texto}
                  </label>
                ))}
              </fieldset>
            )}
          </section>
        )}
        {pendente && (
          <section className="bloco conferir-aceitar" aria-labelledby="titulo-ao-aceitar">
            <h2 id="titulo-ao-aceitar">Ao aceitar</h2>
            <ul className="ao-aceitar">
              {aoAceitar.map((a) => (
                <li key={a.texto}>
                  <Icone nome={a.icone} tamanho={18} />
                  <span>{a.texto}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  )
}

function Documento({ anexo, proprio, daIgreja }: { anexo: AnexoDoPedido | null; proprio: boolean; daIgreja: boolean }) {
  if (!anexo) {
    return (
      <section className="visor visor-vazio" aria-label="Documento anexo">
        <p className="visor-aviso">Este pedido não tem documento anexo: o dado não pede prova.</p>
      </section>
    )
  }
  // passado o apagar_em e antes de a rotina apagar, a regra do balde já não deixa abrir: o visor diz que foi apagado
  if (anexo.apagado_em) {
    return (
      <section className="visor visor-vazio" aria-label="Documento anexo">
        <p className="visor-aviso">
          O documento foi apagado em {formatarDataDeInstante(anexo.apagado_em)}, como manda a LGPD. Fica o registro: conferido{' '}
          {COM_O_DOCUMENTO[anexo.documento]}.
        </p>
      </section>
    )
  }
  return (
    <VisorDoDocumento
      key={anexo.id}
      balde={anexo.balde}
      caminho={anexo.caminho}
      nome={anexo.nome_arquivo ?? NOME_DO_DOCUMENTO[anexo.documento]}
      // no pedido da igreja, o desenho mostra quantas páginas o cartão tem; no do ministro, quem mandou
      legenda={daIgreja ? undefined : proprio ? 'enviado por ele' : 'enviado pela igreja'}
    />
  )
}

/** "Como está" (riscado) › "Como deve ficar" (em destaque), lado a lado. */
export function ComoEstaComoFica({ campo, antes, depois }: { campo: Campo; antes: string | null; depois: string | null }) {
  return (
    <div className="como-esta-como-fica">
      <div className="como-esta">
        <span className="rotulo-caixa-alta">Como está</span>
        <s>{valorParaLer(campo, antes)}</s>
      </div>
      <span className="como-seta" aria-hidden="true">
        <Icone nome="seta" tamanho={18} traco={2.6} />
      </span>
      <div className="como-fica">
        <span className="rotulo-caixa-alta">Como deve ficar</span>
        <strong>{valorParaLer(campo, depois)}</strong>
      </div>
    </div>
  )
}
