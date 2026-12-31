import { useEffect, useId, useRef, useState, type ComponentProps, type FormEvent } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { Mensagem, MostrarCarga } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import { CampoMotivo, Janela } from '../../componentes/Janela'
import { JanelaLiberarDigital } from '../../componentes/LiberarDigital'
import { CabecalhoFuncao } from '../../componentes/MenuDoModulo'
import { Chip } from '../../componentes/Telas'
import { darPerfil, listarPerfisDadosAMao, listarQuemPodeReceber, tirarPerfil } from '../../dados/acessos'
import { ok, type Resultado } from '../../dados/cliente'
import { situacaoDasDigitais, type SituacaoDaDigital } from '../../dados/digital'
import { NOME_DO_PERFIL, type Perfil } from '../../dados/perfis'
import { useSessao } from '../../estado/contexto'
import { useCarregar, type Carga } from '../../estado/useCarregar'
import { useTelaLarga } from '../../estado/useTelaLarga'
import { faixaDaDigital } from '../../utilitarios/digital'
import { formatarData, formatarDataDeInstante, iniciaisDe, numeroDoRegistro } from '../../utilitarios/formatos'
import {
  acessoQuePerde,
  buscarCandidatos,
  faixaSemData,
  filtrarPerfis,
  MOTIVO_CURTO,
  nomeCurto,
  ordenarPerfis,
  PERFIS_DA_TELA,
  prazoDaLinha,
  problemaNaData,
  quemDeuLido,
  quemDeuTexto,
  tiraPelaTela,
  type Candidato,
  type LinhaPerfil,
  type PrazosDosPerfis,
} from '../../utilitarios/perfisAMao'
import { EscolhaDaData, JanelaDeixouOCargo, JanelaMudarData } from './DataDoPerfil'

// Administração › Perfis de acesso (rodada 38, perfis-2, 32.1, aprovada em 27/11/2026; com data, tela 32.3, aprovada em
// 22/12/2026, issue #102).
// A lista dos perfis dados à mão (quem, o perfil, quem deu e quando, até quando), "Dar um perfil", "Data" e "Tirar".
// Decisões do presidente: todo perfil dado à mão tem data, no máximo o fim do mandato, e sai sozinho no dia; quem deixa o
// cargo perde o dado à mão em 7 dias (08/12 e 22/12/2026); o "Administrador técnico" sai do seletor, só a IEADESPA o dá, no
// banco (S9-06); a lista não corta sem avisar e o perfil Ministro não a enche (S9-05); só a presidência dá, muda a data e
// tira (o banco garante).
// No computador, "Dar um perfil" é uma janela sobre a lista; no celular, uma tela própria (?dar=1: o "voltar" do
// telefone fecha). "Data", "Rever" (?perfil=<id>, o endereço dos avisos) e "Tirar" são janelas nos dois.
// Com a digital ligada no banco (#99, tela 23.10), "A digital" entra no lugar de "Quem deu", com a faixa de quem falta e o
// "Perdeu o celular?"; desligada, a tela não muda.

type Lista = { linhas: LinhaPerfil[]; prazos: PrazosDosPerfis; /** null: a digital está desligada */ digitais: SituacaoDaDigital[] | null }

async function listar(comDigital: boolean): Promise<Resultado<Lista>> {
  const r = await listarPerfisDadosAMao()
  if (r.erro !== null) return r
  if (!comDigital) return ok({ ...r.dados, digitais: null })
  const digitais = await situacaoDasDigitais(r.dados.linhas.map((l) => l.pessoa.id))
  return digitais.erro !== null ? digitais : ok({ ...r.dados, digitais: digitais.dados })
}

/** Quantas pessoas o "Para quem" mostra de uma vez (com o aviso "Mostrando 6 de 9"). */
const ACHADOS_NA_TELA = 6

export function Acessos() {
  const { estado } = useSessao()
  const conta = estado.situacao === 'logado' && estado.conta?.tipo === 'ok' ? estado.conta.conta : null
  const eu = conta?.pessoaId ?? null
  const comDigital = conta?.digital?.ligada === true
  const larga = useTelaLarga()
  const [parametros, setParametros] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  const dando = parametros.get('dar') === '1'
  const [carga, recarregar] = useCarregar(() => listar(comDigital))
  const [busca, setBusca] = useState('')
  const [tirando, setTirando] = useState<LinhaPerfil | null>(null)
  const [liberando, setLiberando] = useState<LinhaPerfil | null>(null)
  /** no celular, a pessoa tocada, com o que dá para fazer */
  const [escolhendo, setEscolhendo] = useState<LinhaPerfil | null>(null)
  const [sucesso, setSucesso] = useState<string | null>(null)

  function abrir(endereco: string) {
    setSucesso(null)
    navigate({ search: endereco }, { state: { daqui: true } })
  }

  const mexer = (l: LinhaPerfil) => abrir(`?perfil=${l.id}`)

  function fechar() {
    // aberto por esta tela: volta no histórico (o "voltar" do telefone faz o mesmo); por um link: só limpa o endereço
    if ((location.state as { daqui?: boolean } | null)?.daqui) navigate(-1)
    else setParametros({}, { replace: true })
  }

  function concluido(mensagem: string) {
    setSucesso(mensagem)
    recarregar()
  }

  function guardado(mensagem: string) {
    fechar()
    concluido(mensagem)
  }

  const dados = carga.situacao === 'ok' ? carga.dados : null
  const faixa = dados && faixaSemData(dados.prazos, eu)
  const faixaDigital = dados?.digitais ? faixaDaDigital(dados.digitais, conta?.digital) : null
  // "Data" ou "Rever": o próprio perfil, o de Administrador técnico e a Presidência guardada não abrem, nem por um link
  const mexendo = dados?.linhas.find((l) => l.id === parametros.get('perfil') && l.pessoa.id !== eu && !l.prazo?.guardada)

  const formulario = (
    <FormularioDar
      eu={eu}
      larga={larga}
      prazos={carga.situacao === 'ok' ? { situacao: 'ok', dados: carga.dados.prazos } : carga}
      recarregarPrazos={recarregar}
      aoFechar={fechar}
      aoDar={guardado}
    />
  )

  // celular: "Dar um perfil" toma a tela
  if (dando && !larga) return <div className="tela-nova">{formulario}</div>

  return (
    <div className="tela-nova">
      <CabecalhoFuncao modulo="Administração" titulo="Perfis de acesso" />
      <div className="busca-com-acao perfis-topo">
        <label className="campo-busca so-computador">
          <Icone nome="busca" tamanho={18} />
          <input
            type="search"
            aria-label="Buscar uma pessoa"
            placeholder="Buscar uma pessoa"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </label>
        <button type="button" className="botao botao-com-icone" onClick={() => abrir('?dar=1')}>
          <Icone nome="mais" tamanho={larga ? 16 : 20} traco={2.4} />
          Dar um perfil
        </button>
      </div>
      <Mensagem sucesso={sucesso} />
      {faixa && (
        <p className="faixa-aviso area-eventos perfis-faixa">
          <Icone nome="relogio" tamanho={20} />
          <span>
            <strong>{larga ? faixa.forte : faixa.forteCurto}</strong> {larga ? faixa.texto : faixa.textoCurto}
          </span>
        </p>
      )}

      {faixaDigital && (
        <p className="faixa-icone area-eventos perfis-faixa-digital">
          <Icone nome="digital" tamanho={18} />
          <span>
            <strong>{faixaDigital.forte}</strong> {faixaDigital.texto}
          </span>
        </p>
      )}

      <div className={comDigital ? 'perfis-corpo com-digital' : 'perfis-corpo'}>
        <MostrarCarga carga={carga} recarregar={recarregar}>
          {({ linhas, prazos, digitais }) => (
            <ListaDePerfis
              linhas={linhas}
              digitais={digitais}
              termo={larga ? busca : ''}
              eu={eu}
              hoje={prazos.hoje}
              larga={larga}
              aoMexer={mexer}
              aoTirar={setTirando}
              aoLiberar={setLiberando}
              aoEscolher={setEscolhendo}
            />
          )}
        </MostrarCarga>
        {!comDigital && (
          <aside className="bloco perfis-lado so-computador" aria-labelledby="perfis-lado-titulo">
            <h2 id="perfis-lado-titulo">Todo perfil tem data</h2>
            <p className="perfis-lado-linha">
              <Icone nome="relogio" tamanho={18} />
              <span>No dia marcado, sai sozinho. A pessoa e a presidência são avisadas 7 dias antes.</span>
            </p>
            <p className="perfis-lado-linha">
              <Icone nome="ministros" tamanho={18} />
              <span>Quem deixa o cargo perde em até 7 dias o perfil dado à mão.</span>
            </p>
            <p className="perfis-lado-linha">
              <Icone nome="cadeado" tamanho={18} />
              <span>
                Se ninguém preside pelo cargo, o último perfil de Presidência não sai sozinho. A exceção é a decisão da assembleia.
              </span>
            </p>
          </aside>
        )}
      </div>
      {comDigital ? (
        <>
          <p className="perfis-nota-celular so-computador">
            <Icone nome="igreja" tamanho={18} />
            <span>
              Quem preside uma igreja também cadastra a digital, mas não aparece aqui: o acesso dele vem da igreja, e o "Perdeu o celular?"
              fica na ficha do ministro.
            </span>
          </p>
          <p className="perfis-nota-celular so-celular">
            <Icone nome="digital" tamanho={18} />
            <span>Toque na pessoa para mudar a data, tirar o perfil ou liberar um cadastro novo da digital.</span>
          </p>
        </>
      ) : (
        <p className="perfis-nota-celular so-celular">
          <Icone nome="relogio" tamanho={18} />
          <span>No dia marcado, o perfil sai sozinho. A pessoa e a presidência são avisadas 7 dias antes.</span>
        </p>
      )}

      {dando && larga && (
        <Janela tituloId="dar-perfil-titulo" classe="janela-dar" aoFechar={fechar}>
          {formulario}
        </Janela>
      )}
      {mexendo?.prazo && dados && !tirando && (
        // a chave: do aviso de uma pessoa para o de outra, a janela começa de novo
        <JanelaDaData
          key={mexendo.id}
          linha={mexendo}
          prazo={mexendo.prazo}
          prazos={dados.prazos}
          larga={larga}
          aoFechar={fechar}
          aoGuardar={guardado}
          aoTirar={() => {
            fechar()
            setTirando(mexendo)
          }}
        />
      )}
      {escolhendo && (
        <JanelaEscolher
          linha={escolhendo}
          aoFechar={() => setEscolhendo(null)}
          aoMexer={mexer}
          aoTirar={setTirando}
          aoLiberar={setLiberando}
        />
      )}
      {liberando && (
        <JanelaLiberarDigital
          pessoa={liberando.pessoa}
          aoFechar={() => setLiberando(null)}
          aoLiberar={(mensagem) => {
            setLiberando(null)
            concluido(mensagem)
          }}
        />
      )}
      {tirando && (
        <JanelaTirar
          linha={tirando}
          larga={larga}
          aoFechar={() => setTirando(null)}
          aoTirar={(mensagem) => {
            setTirando(null)
            concluido(mensagem)
          }}
        />
      )}
    </div>
  )
}

/** Quem deixou o cargo: "Rever"; os outros: "Mudar a data". */
const JanelaDaData = (p: ComponentProps<typeof JanelaMudarData>) => (p.prazo.deixou ? <JanelaDeixouOCargo {...p} /> : <JanelaMudarData {...p} />)

type AcoesDaLinha = Record<'aoMexer' | 'aoTirar' | 'aoLiberar', (l: LinhaPerfil) => void>
type AcoesDaLista = { hoje: string; larga: boolean; aoEscolher: (l: LinhaPerfil) => void } & AcoesDaLinha

export function ListaDePerfis({ linhas, digitais, termo, eu, ...acoes }: Omit<Lista, 'prazos'> & { termo: string; eu: string | null } & AcoesDaLista) {
  const todas = ordenarPerfis(linhas)
  const visiveis = filtrarPerfis(todas, termo)
  if (todas.length === 0) return <p className="vazio">Nenhum perfil dado à mão por enquanto.</p>
  return (
    <div className="perfis-lista">
      {visiveis.length === 0 ? (
        <p className="vazio">Ninguém encontrado com esse nome ou perfil.</p>
      ) : (
        <div className="tabela-perfis">
          <div className="tabela-perfis-cabecalho so-computador" aria-hidden="true">
            <span>Quem</span>
            <span>Perfil</span>
            {!digitais && <span>Quem deu</span>}
            <span>Até quando</span>
            {digitais && <span>A digital</span>}
            <span />
          </div>
          <ul aria-label="Perfis dados à mão">
            {visiveis.map((l) => (
              <li key={l.id} aria-label={`${l.pessoa.nome}, ${NOME_DO_PERFIL[l.perfil]}`}>
                <LinhaDoPerfil l={l} digital={digitais?.find((d) => d.pessoa_id === l.pessoa.id)} minha={l.pessoa.id === eu} {...acoes} />
              </li>
            ))}
          </ul>
        </div>
      )}
      {visiveis.length < todas.length && (
        <p className="detalhe">
          {visiveis.length} de {todas.length}
        </p>
      )}
    </div>
  )
}

/** O que se faz com o perfil: a Presidência guardada só se tira; de quem deixou o cargo, "Rever" (é dali que se tira ou se marca a data). */
function oQueSeFaz(l: LinhaPerfil) {
  const guardada = Boolean(l.prazo?.guardada)
  return { guardada, deixou: Boolean(l.prazo?.deixou) && !guardada }
}

function LinhaDoPerfil({
  l,
  digital,
  minha,
  hoje,
  larga,
  aoMexer,
  aoTirar,
  aoLiberar,
  aoEscolher,
}: { l: LinhaPerfil; digital?: SituacaoDaDigital; minha: boolean } & AcoesDaLista) {
  const nome = NOME_DO_PERFIL[l.perfil]
  const { ate, aviso, area } = prazoDaLinha(l, hoje, minha)
  const cor = area ? `area-${area} linha-perfil-aviso` : ''
  // o Administrador técnico fica na lista, mas só a IEADESPA o tira, pelo banco: no lugar do botão, o porquê
  const fixo = !tiraPelaTela(l.perfil)
  // no próprio perfil, nada: ninguém muda a própria data (o banco barra), e o "Tirar" é de outra pessoa da presidência
  const mexe = !minha && !fixo
  const libera = digital?.posso_liberar === true
  // no celular, a linha inteira é um toque só: com o perfil e a digital, a pessoa escolhe
  const escolhe = !larga && mexe && libera
  const { guardada, deixou } = oQueSeFaz(l)
  const tirar = `Tirar o perfil ${nome} de ${l.pessoa.nome}`
  return (
    <div className={mexe || libera ? 'linha-perfil com-acao' : 'linha-perfil'}>
      <span className="linha-perfil-quem">
        <span className="avatar-ministro" aria-hidden="true">
          {iniciaisDe(l.pessoa.nome)}
        </span>
        <span className="linha-perfil-nome">
          <strong>{l.pessoa.nome}</strong>
          <span className={`so-celular ${cor}`}>{[nome, ate, aviso].filter(Boolean).join(' · ')}</span>
        </span>
      </span>
      <span className="so-computador">
        <Chip area="assembleias">{nome}</Chip>
      </span>
      {!digital && (
        <span className="linha-perfil-quem-deu so-computador">
          <span className="somente-leitor">{quemDeuLido(l)}</span>
          <span aria-hidden="true">{quemDeuTexto(l)}</span>
        </span>
      )}
      <span className={`linha-perfil-prazo so-computador ${cor}`}>
        {ate}
        {aviso && <br />}
        {aviso}
      </span>
      {digital && (
        <span>
          <span className="somente-leitor">A digital: </span>
          {digital.cadastrada ? <Chip area="financas">Cadastrada</Chip> : <Chip area="eventos">Falta</Chip>}
        </span>
      )}
      <span className="linha-perfil-acao">
        {fixo && <span className="linha-perfil-fixo">Dado na instalação</span>}
        {escolhe && (
          <button type="button" className="linha-perfil-tirar" aria-label={`Mexer no acesso de ${l.pessoa.nome}`} onClick={() => aoEscolher(l)}>
            <Icone nome="seta" tamanho={18} />
          </button>
        )}
        {libera && !escolhe && (
          <button type="button" className="linha-perfil-tirar" aria-label={`Perdeu o celular? Liberar a digital de ${l.pessoa.nome}`} onClick={() => aoLiberar(l)}>
            {larga ? 'Perdeu o celular?' : <Icone nome="seta" tamanho={18} />}
          </button>
        )}
        {mexe && !escolhe && !(guardada && larga) && (
          <button
            type="button"
            className="linha-perfil-tirar"
            aria-label={guardada ? tirar : `${deixou ? 'Rever o' : 'Mudar a data do'} perfil ${nome} de ${l.pessoa.nome}`}
            onClick={() => (guardada ? aoTirar(l) : aoMexer(l))}
          >
            {!larga ? <Icone nome="seta" tamanho={18} /> : deixou ? 'Rever' : 'Data'}
          </button>
        )}
        {mexe && larga && !deixou && (
          <button type="button" className="linha-perfil-tirar" aria-label={tirar} onClick={() => aoTirar(l)}>
            Tirar
          </button>
        )}
      </span>
    </div>
  )
}

/** No celular, com a digital: o que se faz no computador pelos botões da linha, um embaixo do outro. */
function JanelaEscolher({ linha, aoFechar, aoMexer, aoTirar, aoLiberar }: { linha: LinhaPerfil; aoFechar: () => void } & AcoesDaLinha) {
  const nome = NOME_DO_PERFIL[linha.perfil]
  const { guardada, deixou } = oQueSeFaz(linha)
  const acoes: [texto: string, fazer: (l: LinhaPerfil) => void][] = []
  if (!guardada) acoes.push([deixou ? `Rever o perfil ${nome}` : 'Mudar a data', aoMexer])
  if (!deixou) acoes.push([`Tirar o perfil ${nome}`, aoTirar])
  acoes.push(['Perdeu o celular?', aoLiberar])
  return (
    <Janela tituloId="mexer-perfil-titulo" classe="janela-tirar" aoFechar={aoFechar}>
      <div className="perfis-form">
        <h2 id="mexer-perfil-titulo">{linha.pessoa.nome}</h2>
        {acoes.map(([texto, fazer]) => (
          <button
            key={texto}
            type="button"
            className="botao botao-secundario"
            onClick={() => {
              aoFechar()
              fazer(linha)
            }}
          >
            {texto}
          </button>
        ))}
        <div className="perfis-botoes">
          <button type="button" className="botao botao-secundario" onClick={aoFechar}>
            Cancelar
          </button>
        </div>
      </div>
    </Janela>
  )
}

export function FormularioDar({
  eu,
  larga,
  prazos,
  recarregarPrazos,
  aoFechar,
  aoDar,
}: {
  eu: string | null
  larga: boolean
  /** o fim do mandato e a data máxima (vêm com a lista) */
  prazos: Carga<PrazosDosPerfis>
  recarregarPrazos: () => void
  aoFechar: () => void
  aoDar: (mensagem: string) => void
}) {
  const [candidatos, recarregar] = useCarregar(listarQuemPodeReceber)
  const [termo, setTermo] = useState('')
  const [escolhido, setEscolhido] = useState<Candidato | null>(null)
  const [focarBusca, setFocarBusca] = useState(false)
  const [perfil, setPerfil] = useState<Perfil | null>(null)
  // sem tocar em nada, vai até o fim do mandato (quando ele está registrado)
  const [data, setData] = useState<string | null>(null)
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const idParaQuem = useId()
  const idErro = useId()
  const tituloCelular = useRef<HTMLHeadingElement>(null)
  const campoBusca = useRef<HTMLInputElement>(null)

  // celular: a tela nova começa do alto, com o foco no título (o leitor de tela anuncia a tela nova)
  useEffect(() => {
    if (larga) return
    window.scrollTo(0, 0)
    tituloCelular.current?.focus({ preventScroll: true })
  }, [larga])

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (enviando) return
    const texto = motivo.trim()
    if (!escolhido) return setErro('Escolha para quem é o perfil: busque pelo nome ou pelo e-mail.')
    if (!perfil) return setErro('Escolha o perfil.')
    if (prazos.situacao !== 'ok') return
    const ate = data ?? prazos.dados.fim_do_mandato ?? ''
    const problema = problemaNaData(ate, prazos.dados)
    if (problema) return setErro(problema)
    if (texto.length < 3) return setErro(MOTIVO_CURTO)
    setErro(null)
    setEnviando(true)
    const r = await darPerfil(escolhido.id, perfil, texto, ate)
    setEnviando(false)
    if (r.erro !== null) return setErro(r.erro)
    aoDar(`Perfil ${NOME_DO_PERFIL[perfil]} dado a ${escolhido.nome}, até ${formatarData(ate)}. A pessoa recebe o aviso no sino.`)
  }

  const titulo = 'Dar um perfil'
  return (
    <form className="perfis-form" noValidate onSubmit={(e) => void enviar(e)}>
      {larga ? (
        <h2 id="dar-perfil-titulo">{titulo}</h2>
      ) : (
        <div className="titulo-com-voltar">
          <button type="button" className="voltar-celular perfis-voltar" aria-label="Voltar para os perfis" onClick={aoFechar}>
            <Icone nome="voltar" tamanho={24} traco={2.4} />
          </button>
          <h1 id="dar-perfil-titulo" ref={tituloCelular} tabIndex={-1}>
            {titulo}
          </h1>
        </div>
      )}

      <div className="perfis-campo">
        <span className="perfis-campo-rotulo">
          {/* com a pessoa escolhida, o campo de busca sai: o rótulo passa a nomear o grupo, e não um campo */}
          {escolhido ? (
            <span className="perfis-rotulo" id={`${idParaQuem}-rotulo`}>
              Para quem
            </span>
          ) : (
            <label htmlFor={idParaQuem} id={`${idParaQuem}-rotulo`}>
              Para quem
            </label>
          )}
        </span>
        {escolhido ? (
          <div className="perfis-escolhido" role="group" aria-labelledby={`${idParaQuem}-rotulo`}>
            <span className="avatar-ministro avatar-pequeno" aria-hidden="true">
              {iniciaisDe(escolhido.nome)}
            </span>
            <span className="perfis-escolhido-nome">
              {escolhido.nome} · tem acesso ao sistema
            </span>
            {/* a pessoa tocada na lista saiu da tela: o foco vem para cá, e o leitor de tela diz quem foi escolhido */}
            <button
              type="button"
              className="perfis-trocar"
              autoFocus
              aria-label={`Trocar a pessoa (agora: ${escolhido.nome})`}
              onClick={() => {
                setEscolhido(null)
                setFocarBusca(true)
              }}
            >
              <Icone nome="busca" tamanho={18} />
            </button>
          </div>
        ) : (
          <>
            <div className="perfis-busca">
              <input
                id={idParaQuem}
                ref={campoBusca}
                type="search"
                autoComplete="off"
                autoFocus={focarBusca}
                placeholder="Nome ou e-mail de quem já entra no sistema"
                value={termo}
                onChange={(e) => setTermo(e.target.value)}
              />
              <Icone nome="busca" tamanho={18} />
            </div>
            <Achados
              carga={candidatos}
              recarregar={() => {
                recarregar()
                // quando as pessoas chegam, o botão tocado sai da tela: o foco volta para a busca, com o que foi escrito
                campoBusca.current?.focus()
              }}
              termo={termo}
              eu={eu}
              escolher={(c) => {
                setEscolhido(c)
                setTermo('')
                setErro(null)
              }}
            />
          </>
        )}
      </div>

      <fieldset className="perfis-opcoes">
        <legend>O perfil</legend>
        <div className="perfis-opcoes-grade">
          {PERFIS_DA_TELA.map((p) => (
            <label key={p.perfil} className={perfil === p.perfil ? 'opcao-cartao escolhida' : 'opcao-cartao'}>
              <input type="radio" name="perfil" value={p.perfil} checked={perfil === p.perfil} onChange={() => setPerfil(p.perfil)} />
              <span>
                <strong>{p.nome}</strong>
                <span>{p.libera}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="perfis-prazo">
        <span className="perfis-rotulo-maiusculo">Até quando</span>
        <MostrarCarga carga={prazos} recarregar={recarregarPrazos}>
          {(p) => {
            const ate = data ?? p.fim_do_mandato ?? ''
            return <EscolhaDaData prazos={p} data={ate} mudar={setData} erroId={erro && erro === problemaNaData(ate, p) ? idErro : undefined} larga={larga} />
          }}
        </MostrarCarga>
      </div>

      <CampoMotivo valor={motivo} mudar={setMotivo} erroId={erro === MOTIVO_CURTO ? idErro : undefined} />
      {larga && <p className="perfis-nota">A pessoa recebe o aviso no sino. No dia marcado, o perfil sai sozinho.</p>}
      <Mensagem erro={erro} id={idErro} />

      <div className={larga ? 'perfis-botoes' : 'perfis-botoes perfis-botoes-celular'}>
        {larga && (
          <button type="button" className="botao botao-secundario" onClick={aoFechar}>
            Cancelar
          </button>
        )}
        <button type="submit" className="botao" disabled={enviando || prazos.situacao !== 'ok'}>
          {enviando ? 'Dando o perfil…' : 'Dar o perfil'}
        </button>
      </div>
    </form>
  )
}

/** O que aparece embaixo do "Para quem" enquanto se escreve. */
function Achados({
  carga,
  recarregar,
  termo,
  eu,
  escolher,
}: {
  carga: Carga<Candidato[]>
  recarregar: () => void
  termo: string
  eu: string | null
  escolher: (c: Candidato) => void
}) {
  if (!termo.trim()) return null
  if (carga.situacao === 'carregando') return <p className="perfis-achados-aviso">Buscando…</p>
  if (carga.situacao === 'erro') return <MostrarCarga carga={carga} recarregar={recarregar}>{() => null}</MostrarCarga>
  // a presidência não se dá perfil (o banco também não deixa)
  const { mostrados, total } = buscarCandidatos(
    carga.dados.filter((c) => c.id !== eu),
    termo,
    ACHADOS_NA_TELA,
  )
  if (total === 0) {
    return (
      <p className="perfis-achados-aviso" role="status">
        Ninguém com esse nome entre os associados ativos que já entram no sistema.
      </p>
    )
  }
  return (
    <>
      <ul className="perfis-achados" aria-label="Pessoas encontradas">
        {mostrados.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => escolher(c)}>
              <span className="avatar-ministro avatar-pequeno" aria-hidden="true">
                {iniciaisDe(c.nome)}
              </span>
              <span className="perfis-achado-nome">
                <strong>{c.nome}</strong>
                <span>
                  {c.numeroRegistro !== null && `nº ${numeroDoRegistro(c.numeroRegistro)}`}
                  {c.numeroRegistro !== null && c.email && ' · '}
                  {c.email}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {total > mostrados.length && (
        <p className="perfis-achados-aviso" role="status">
          Mostrando {mostrados.length} de {total}: escreva mais do nome.
        </p>
      )}
    </>
  )
}

export function OQueMudaAoTirar({ linha }: { linha: LinhaPerfil }) {
  const curto = nomeCurto(linha.pessoa.nome)
  return (
    <ul className="perfis-avisos">
      <li>
        <Icone nome="cadeado" tamanho={18} />
        {linha.prazo?.guardada ? (
          <span>Hoje este perfil não vale. Sem ele, {curto} não volta à Presidência se ninguém presidir.</span>
        ) : (
          <span>
            {curto} perde {acessoQuePerde(linha.perfil)} <strong>na hora</strong>.
            {linha.pessoa.associadoAtivo && ' Continua entrando como ministro.'}
          </span>
        )}
      </li>
      <li>
        <Icone nome="olho" tamanho={18} />
        <span>O que {curto} fez continua guardado, com o nome de quem fez.</span>
      </li>
    </ul>
  )
}

function JanelaTirar({
  linha,
  larga,
  aoFechar,
  aoTirar,
}: {
  linha: LinhaPerfil
  larga: boolean
  aoFechar: () => void
  aoTirar: (mensagem: string) => void
}) {
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const idErro = useId()
  const nome = NOME_DO_PERFIL[linha.perfil]

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (enviando) return
    const texto = motivo.trim()
    if (texto.length < 3) return setErro(MOTIVO_CURTO)
    setErro(null)
    setEnviando(true)
    const r = await tirarPerfil(linha.id, texto)
    setEnviando(false)
    if (r.erro !== null) return setErro(r.erro)
    aoTirar(`Perfil ${nome} tirado de ${linha.pessoa.nome}.`)
  }

  return (
    <Janela tituloId="tirar-perfil-titulo" classe="janela-tirar" aoFechar={aoFechar}>
      <form className="perfis-form" noValidate onSubmit={(e) => void enviar(e)}>
        <div className="perfis-tirar-cabeca">
          <span className="avatar-ministro avatar-medio" aria-hidden="true">
            {iniciaisDe(linha.pessoa.nome)}
          </span>
          <div>
            <h2 id="tirar-perfil-titulo">
              Tirar o perfil {nome} de {linha.pessoa.nome}?
            </h2>
            <p className="perfis-tirar-sub">
              dado em {formatarDataDeInstante(linha.criado_em)} · {linha.prazo?.valido_ate ? `ia até ${formatarData(linha.prazo.valido_ate)}` : 'sem data'}
            </p>
          </div>
        </div>
        <OQueMudaAoTirar linha={linha} />
        <CampoMotivo valor={motivo} mudar={setMotivo} erroId={erro === MOTIVO_CURTO ? idErro : undefined} />
        {larga && !linha.prazo?.guardada && (
          <p className="perfis-nota">Não dá para tirar o último perfil de Presidência: sempre fica alguém para dar os perfis.</p>
        )}
        <Mensagem erro={erro} id={idErro} />
        <div className="perfis-botoes">
          <button type="button" className="botao botao-secundario" onClick={aoFechar}>
            Cancelar
          </button>
          <button type="submit" className="botao" disabled={enviando}>
            {enviando ? 'Tirando o perfil…' : 'Tirar o perfil'}
          </button>
        </div>
      </form>
    </Janela>
  )
}
