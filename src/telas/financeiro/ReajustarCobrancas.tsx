import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { MostrarCarga } from '../../componentes/Basicos'
import { Icone, type NomeIcone } from '../../componentes/Icone'
import { Chip } from '../../componentes/Telas'
import { formatarReais } from '../../dados/configuracoes'
import { previaDoReajuste, reajustarCobrancas, situacaoDosReajustes } from '../../dados/reajuste'
import { useNaTrilha } from '../../estado/trilha'
import { useCarregar } from '../../estado/useCarregar'
import { useConferido } from '../../estado/useConferido'
import { useTelaLarga } from '../../estado/useTelaLarga'
import { formatarDataDeInstante } from '../../utilitarios/formatos'
import type { Trecho } from '../../utilitarios/liberacaoDaCobranca'
import {
  comecoNoExercicio,
  diferencaEmReais,
  efeitosDoReajuste,
  ficamDeFora,
  grupoEscolhido,
  linhasDaPrevia,
  mesesDoAnualCurto,
  mesesParaComecar,
  notaDoAnual,
  notaDoComeco,
  NOME_NO_REAJUSTE,
  opcaoDoGrupo,
  opcoesDoValorNovo,
  podeReajustar,
  subtituloDaConfirmacao,
  textoDoBotao,
  textoDoConferi,
  type GrupoDoReajuste,
  type PreviaDoReajuste,
  type SituacaoDosReajustes,
} from '../../utilitarios/reajusteDasCobrancas'
import { semEnterSegurado } from '../../utilitarios/teclado'
import { useExercicio } from './util'

// Financeiro › Contribuições › Cobranças do ano › Reajustar (issue #136; a 10.13 da rodada 42, aprovada pelo presidente
// em 09/12/2026, R3 a R5 nas recomendadas): quando a assembleia muda o valor no meio do exercício, a tesouraria ou a
// presidência escolhem o valor novo (só os lançados que ainda não estão nas cobranças, com a assembleia), a partir de
// qual mês (nunca antes da vigência) e conferem a prévia (nada muda até confirmar). A confirmação pede "Conferi"; no
// computador, uma janela; no celular, uma tela própria. O que vale vem do banco (public.situacao_dos_reajustes,
// previa_do_reajuste e reajustar_cobrancas); os textos, de src/utilitarios/reajusteDasCobrancas.ts.

/** Os parâmetros do endereço: o valor novo (a vigência), o mês de começo e a confirmação aberta. */
const VALOR = 'valor'
const COMECO = 'a-partir-de'
const CONFIRMAR = 'confirmar'

const CAMINHO_DAS_COBRANCAS = '/financeiro/contribuicoes/cobrancas'

function Texto({ trechos }: { trechos: Trecho[] }) {
  return (
    <>
      {trechos.map((t, i) => (typeof t === 'string' ? <span key={i}>{t}</span> : <strong key={i}>{t.forte}</strong>))}
    </>
  )
}

function Cartao({ titulo, children, classe = '', direita }: { titulo?: string; children: ReactNode; classe?: string; direita?: ReactNode }) {
  const id = useId()
  return (
    <section className={`bloco liberar-cartao ${classe}`} aria-labelledby={titulo ? id : undefined}>
      {titulo && (
        <div className="reajustar-cartao-alto">
          <h2 id={id}>{titulo}</h2>
          {direita}
        </div>
      )}
      {children}
    </section>
  )
}

export function ReajustarCobrancas() {
  useNaTrilha('Cobranças do ano › Reajustar')
  const [exercicio] = useExercicio()
  const [carga, recarregar] = useCarregar(() => situacaoDosReajustes(exercicio))
  return <MostrarCarga carga={carga} recarregar={recarregar}>{(s) => <Escolher s={s} exercicio={exercicio} />}</MostrarCarga>
}

function Escolher({ s, exercicio }: { s: SituacaoDosReajustes; exercicio: number }) {
  const larga = useTelaLarga()
  const navigate = useNavigate()
  const [parametros, setParametros] = useSearchParams()
  const grupo = grupoEscolhido(s, parametros.get(VALOR))
  const pedido = parametros.get(COMECO)
  const comeco = grupo
    ? pedido && pedido >= comecoNoExercicio(grupo, exercicio) && pedido <= `${exercicio + 1}-03-01`
      ? pedido
      : grupo.a_partir_de
    : null
  const voltar = () => navigate(`${CAMINHO_DAS_COBRANCAS}?exercicio=${exercicio}`)
  const idComeco = useId()

  function mudar(chave: string, valor: string, limpar?: string) {
    setParametros(
      (p) => {
        const novo = new URLSearchParams(p)
        novo.set(chave, valor)
        if (limpar) novo.delete(limpar)
        return novo
      },
      { replace: true },
    )
  }

  // no celular, só os valores que dá para escolher (o desenho mostra o do aviso); no computador, todos do exercício
  const opcoes = opcoesDoValorNovo(s.grupos, !larga)
  const valorNovo = (
    <fieldset className="reajustar-opcoes">
      <legend className={larga ? 'reajustar-passo' : 'liberar-rotulo'}>1. O valor novo</legend>
      {larga && <p className="reajustar-explica">Os valores lançados em Valores e planos que ainda não estão nas cobranças.</p>}
      {opcoes.map((g) => {
        const o = opcaoDoGrupo(g, !larga, formatarDataDeInstante)
        const pode = podeReajustar(g)
        return (
          <label key={g.vigente_desde} className={`reajustar-opcao${grupo?.vigente_desde === g.vigente_desde ? ' reajustar-opcao-escolhida' : ''}${pode ? '' : ' reajustar-opcao-travada'}`}>
            <input
              type="radio"
              name="valor-novo"
              value={g.vigente_desde}
              checked={grupo?.vigente_desde === g.vigente_desde}
              disabled={!pode}
              onChange={() => mudar(VALOR, g.vigente_desde, COMECO)}
            />
            <span>
              <strong>{o.titulo}</strong>
              <span>{o.detalhe}</span>
            </span>
          </label>
        )
      })}
    </fieldset>
  )
  const vigencia = grupo && comeco && (
    <div className="reajustar-vigencia">
      {larga && <h2 className="reajustar-passo">2. A vigência</h2>}
      <label htmlFor={idComeco} className="reajustar-rotulo-mes">
        {larga ? 'A partir de qual mês' : '2. A partir de'}
      </label>
      <select id={idComeco} value={comeco} onChange={(e) => mudar(COMECO, e.target.value)}>
        {mesesParaComecar(grupo, exercicio, !larga).map((m) => (
          <option key={m.valor} value={m.valor}>
            {m.rotulo}
          </option>
        ))}
      </select>
      {larga && <p className="reajustar-explica">{notaDoComeco(grupo, exercicio)}</p>}
    </div>
  )

  const nada = (
    <Cartao titulo="Nada a reajustar">
      <p>As cobranças em aberto deste exercício já estão no valor de hoje. Quando um valor novo for lançado em Valores e planos, ele aparece aqui.</p>
      <div className="liberar-botoes">
        <button type="button" className="botao botao-secundario" onClick={voltar}>
          Voltar
        </button>
      </div>
    </Cartao>
  )

  if (!larga) {
    return (
      <div className="reajustar reajustar-celular">
        {!parametros.has(CONFIRMAR) && (
          <div className="titulo-com-voltar">
            <button type="button" className="voltar-celular perfis-voltar" aria-label="Voltar para as cobranças do ano" onClick={voltar}>
              <Icone nome="voltar" tamanho={24} traco={2.4} />
            </button>
            <h1>Reajustar</h1>
          </div>
        )}
        {grupo && comeco ? (
          <Previa key={`${grupo.vigente_desde}-${comeco}`} grupo={grupo} comeco={comeco} exercicio={exercicio} larga={false} aoCancelar={voltar}>
            <Cartao classe="reajustar-escolha">
              {valorNovo}
              {vigencia}
            </Cartao>
          </Previa>
        ) : (
          nada
        )}
      </div>
    )
  }

  return (
    <div className="reajustar">
      <div className="liberar-colunas reajustar-colunas">
        <div className="liberar-coluna">
          <Cartao classe="reajustar-escolha">{valorNovo}</Cartao>
          {vigencia && <Cartao classe="reajustar-escolha">{vigencia}</Cartao>}
        </div>
        <div className="liberar-coluna">
          {grupo && comeco ? (
            <Previa key={`${grupo.vigente_desde}-${comeco}`} grupo={grupo} comeco={comeco} exercicio={exercicio} larga aoCancelar={voltar} />
          ) : (
            nada
          )}
        </div>
      </div>
    </div>
  )
}

/** A prévia (nada muda), quem fica de fora, o botão e a confirmação. No celular, a escolha vem por cima (children). */
function Previa({
  grupo,
  comeco,
  exercicio,
  larga,
  aoCancelar,
  children,
}: {
  grupo: GrupoDoReajuste
  comeco: string
  exercicio: number
  larga: boolean
  aoCancelar: () => void
  children?: ReactNode
}) {
  const [carga, recarregar] = useCarregar(() => previaDoReajuste(grupo.vigente_desde, comeco))
  const [parametros, setParametros] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  const confirmando = parametros.has(CONFIRMAR)

  function abrir() {
    const novo = new URLSearchParams(parametros)
    novo.set(VALOR, grupo.vigente_desde)
    novo.set(COMECO, comeco)
    novo.set(CONFIRMAR, '1')
    navigate({ search: novo.toString() }, { state: { daqui: true } })
  }
  function fechar() {
    // aberta por esta tela: volta no histórico (o "voltar" do telefone faz o mesmo); por um link: só tira o parâmetro
    if ((location.state as { daqui?: boolean } | null)?.daqui) navigate(-1)
    else
      setParametros(
        (p) => {
          const novo = new URLSearchParams(p)
          novo.delete(CONFIRMAR)
          return novo
        },
        { replace: true },
      )
  }

  return (
    <MostrarCarga carga={carga} recarregar={recarregar}>
      {(p) => {
        if (confirmando && !larga && p.cobrancas > 0) return <Confirmar g={grupo} p={p} exercicio={exercicio} larga={false} aoFechar={fechar} />
        const fora = ficamDeFora(p, !larga)
        return (
          <>
            {children}
            <CartaoDaPrevia p={p} larga={larga} />
            {fora.length > 0 && (
              <Cartao titulo="Ficam de fora" classe="reajustar-fora">
                <ul className="reajustar-fora-lista">
                  {fora.map((f) => (
                    <li key={f.forte} className={`reajustar-fora-${f.cor}`}>
                      <strong>{f.forte}</strong> · {f.resto}
                    </li>
                  ))}
                </ul>
              </Cartao>
            )}
            <div className={larga ? 'liberar-botoes' : 'liberar-botoes-celular'}>
              {larga && (
                <button type="button" className="botao botao-secundario" onClick={aoCancelar}>
                  Cancelar
                </button>
              )}
              <button type="button" className="botao" disabled={p.cobrancas === 0} onClick={abrir}>
                {textoDoBotao(p.cobrancas)}
              </button>
            </div>
            {confirmando && larga && p.cobrancas > 0 && <Confirmar g={grupo} p={p} exercicio={exercicio} larga aoFechar={fechar} />}
          </>
        )
      }}
    </MostrarCarga>
  )
}

function CartaoDaPrevia({ p, larga }: { p: PreviaDoReajuste; larga: boolean }) {
  const linhas = linhasDaPrevia(p)
  const nota = notaDoAnual(p, 'previa')
  const deQuanto = (de: number | null, para: number | null, proporcional: string) =>
    de === null || para === null ? (
      proporcional
    ) : (
      <>
        <s>{formatarReais(de)}</s> → <strong>{formatarReais(para)}</strong>
      </>
    )
  const total = (
    <div className="reajustar-total">
      <strong>
        {p.cobrancas} {p.cobrancas === 1 ? 'cobrança' : 'cobranças'} · {p.associados} {p.associados === 1 ? 'associado' : 'associados'}
      </strong>
      <strong className="reajustar-diferenca">{diferencaEmReais(Number(p.diferenca))}</strong>
    </div>
  )
  return (
    <Cartao titulo="3. A prévia" classe="reajustar-previa" direita={<Chip area="eventos">nada mudou ainda</Chip>}>
      {larga ? (
        <table className="liberar-tabela reajustar-tabela" aria-label="A prévia do reajuste">
          <thead>
            <tr>
              <th scope="col">O que muda</th>
              <th scope="col">Cobranças</th>
              <th scope="col">De → para</th>
              <th scope="col">Diferença</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.rotulo + l.de}>
                <th scope="row">{l.rotulo}</th>
                <td>{l.cobrancas}</td>
                <td>{deQuanto(l.de, l.para, 'proporcional *')}</td>
                <td className="reajustar-diferenca">{diferencaEmReais(l.diferenca)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <ul className="reajustar-linhas">
          {linhas.map((l) => (
            <li key={l.rotulo + l.de}>
              <span>
                <strong>{l.rotulo}</strong>
                <span>{deQuanto(l.de, l.para, '')}{l.de === null && <>proporcional <small>{mesesDoAnualCurto(p)}</small></>}</span>
              </span>
              <span className="reajustar-linha-direita">
                <span>
                  {l.cobrancas} {l.cobrancas === 1 ? 'cobrança' : 'cobranças'}
                </span>
                <strong className="reajustar-diferenca">{diferencaEmReais(l.diferenca)}</strong>
              </span>
            </li>
          ))}
        </ul>
      )}
      {total}
      {larga && nota && <p className="liberar-nota">{nota}</p>}
    </Cartao>
  )
}

/** A confirmação: no computador, a janela; no celular, a tela própria ("Confirmar o reajuste"). */
function Confirmar({ g, p, exercicio, larga, aoFechar }: { g: GrupoDoReajuste; p: PreviaDoReajuste; exercicio: number; larga: boolean; aoFechar: () => void }) {
  const [erro, setErro] = useState<string | null>(null)
  const navigate = useNavigate()
  const idErro = useId()
  const idConferi = useId()
  const nota = notaDoAnual(p, 'confirmacao')
  const icones: NomeIcone[] = ['ministros', 'olho', 'check']

  async function reajustar() {
    setErro(null)
    const r = await reajustarCobrancas(p.vigente_desde, p.a_partir_de)
    if (r.erro !== null) return setErro(r.erro)
    // a tela das cobranças mostra o reajuste feito (a faixa verde), no lugar do aviso
    navigate(`${CAMINHO_DAS_COBRANCAS}?exercicio=${exercicio}`, { replace: true })
  }
  // sem o "Conferi", nada é gravado; com ele, uma vez só (o I6 do portão)
  const conferido = useConferido(reajustar)

  const linhas = linhasDaPrevia(p)
  const tabela = (
    <table className="liberar-tabela reajustar-tabela" aria-label="O que vai mudar">
      <thead>
        <tr>
          <th scope="col">Cobrança</th>
          {larga && <th scope="col">Quantas</th>}
          <th scope="col">De → para</th>
        </tr>
      </thead>
      <tbody>
        {linhas.map((l) => {
          const rotuloCurto = l.categoria
            ? `${l.cobrancas} · ${NOME_NO_REAJUSTE[l.categoria]}`
            : `${l.cobrancas} · ${l.cobrancas === 1 ? 'anual em aberto' : 'anuais em aberto'}`
          return (
            <tr key={l.rotulo + l.de}>
              <th scope="row">{larga ? l.rotulo : rotuloCurto}</th>
              {larga && <td>{l.cobrancas}</td>}
              <td>
                {l.de === null || l.para === null ? (
                  'proporcional *'
                ) : (
                  <>
                    <s>{formatarReais(l.de)}</s> → <strong>{formatarReais(l.para)}</strong>
                  </>
                )}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
  const corpo = (
    <>
      <div className="reajustar-total">
        <strong>
          {p.cobrancas} {p.cobrancas === 1 ? 'cobrança' : 'cobranças'} · {p.associados} {p.associados === 1 ? 'associado' : 'associados'}
        </strong>
        <strong className="reajustar-diferenca">{diferencaEmReais(Number(p.diferenca))}</strong>
      </div>
      {nota && <p className="liberar-nota">{nota}</p>}
    </>
  )
  const efeitos = (
    <ul className="liberar-efeitos">
      {efeitosDoReajuste(p).map((trechos, i) => (
        <li key={i}>
          <Icone nome={icones[i]} tamanho={18} />
          <span>
            <Texto trechos={trechos} />
          </span>
        </li>
      ))}
    </ul>
  )
  const caixa = (
    <label className="liberar-conferi" htmlFor={idConferi}>
      <input id={idConferi} type="checkbox" checked={conferido.conferi} onChange={(e) => conferido.marcar(e.target.checked)} />
      {textoDoConferi(g)}
    </label>
  )
  const alerta = erro && (
    <p className="erro" role="alert" id={idErro}>
      {erro}
    </p>
  )
  const botao = (
    <button type="submit" className="botao" disabled={!conferido.podeConfirmar} aria-describedby={erro ? idErro : undefined}>
      {conferido.enviando ? 'Reajustando…' : textoDoBotao(p.cobrancas)}
    </button>
  )
  const formulario = (conteudo: ReactNode) => (
    <form
      className="liberar-confirmar"
      noValidate
      onKeyDown={semEnterSegurado}
      onSubmit={(e) => {
        e.preventDefault()
        void conferido.confirmar()
      }}
    >
      {conteudo}
    </form>
  )
  const subtitulo = <Texto trechos={subtituloDaConfirmacao(g, p.a_partir_de, exercicio)} />

  if (!larga) {
    return formulario(
      <>
        <div className="titulo-com-voltar">
          <button type="button" className="voltar-celular perfis-voltar" aria-label="Voltar para a prévia" onClick={aoFechar}>
            <Icone nome="voltar" tamanho={24} traco={2.4} />
          </button>
          <h1 id="reajustar-titulo">Confirmar o reajuste</h1>
        </div>
        <p className="reajustar-subtitulo">{subtitulo}</p>
        <section className="bloco liberar-cartao liberar-cartao-justo">
          {tabela}
          {corpo}
        </section>
        <section className="bloco liberar-cartao liberar-cartao-justo">{efeitos}</section>
        {caixa}
        {alerta}
        <div className="liberar-botoes-celular">{botao}</div>
      </>,
    )
  }
  return (
    <JanelaDoReajuste aoFechar={aoFechar}>
      {formulario(
        <>
          <div className="liberar-confirmar-alto">
            <h2 id="reajustar-titulo">{textoDoBotao(p.cobrancas)}?</h2>
            {/* na janela, o subtítulo vai corrido, sem negrito (como no desenho); no celular, o período em negrito */}
            <span>{subtituloDaConfirmacao(g, p.a_partir_de, exercicio).map((t) => (typeof t === 'string' ? t : t.forte)).join('')}</span>
          </div>
          {tabela}
          {corpo}
          {efeitos}
          {caixa}
          {alerta}
          <div className="liberar-botoes">
            <button type="button" className="botao botao-secundario" onClick={aoFechar}>
              Voltar
            </button>
            {botao}
          </div>
        </>,
      )}
    </JanelaDoReajuste>
  )
}

/** A janela por cima da tela (o <dialog> do navegador: prende o foco e fecha com o Esc). */
function JanelaDoReajuste({ aoFechar, children }: { aoFechar: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const janela = ref.current
    if (janela && !janela.open) janela.showModal()
    return () => janela?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="janela-perfil janela-liberar"
      aria-labelledby="reajustar-titulo"
      onCancel={(e) => {
        e.preventDefault()
        aoFechar()
      }}
    >
      {children}
    </dialog>
  )
}
