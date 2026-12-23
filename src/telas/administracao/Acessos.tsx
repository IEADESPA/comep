import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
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
import { formatarDataDeInstante, iniciaisDe, numeroDoRegistro } from '../../utilitarios/formatos'
import {
  acessoQuePerde,
  buscarCandidatos,
  filtrarPerfis,
  nomeCurto,
  ordenarPerfis,
  PERFIS_DA_TELA,
  quemDeuLido,
  quemDeuTexto,
  REVISAO_DA_LISTA,
  tiraPelaTela,
  type Candidato,
  type LinhaPerfil,
} from '../../utilitarios/perfisAMao'

// Administração › Perfis de acesso (rodada 38, perfis-2, 32.1, aprovada em 27/11/2026).
// A lista dos perfis dados à mão (quem, o perfil, quem deu e quando, até quando), "Dar um perfil" e "Tirar".
// Decisões do presidente (27/11/2026): no lançamento o perfil fica SEM prazo e a presidência revê a lista em
// 31/01/2027 (pergunta 10); o "Administrador técnico" sai do seletor, só a IEADESPA o dá, no banco (S9-06); a lista
// não corta sem avisar e o perfil Ministro não a enche (S9-05); só a presidência dá e tira (o banco garante).
// No computador, "Dar um perfil" é uma janela sobre a lista; no celular, uma tela própria (?dar=1: o "voltar" do
// telefone fecha). "Tirar" é uma janela nos dois.
// Com a digital ligada no banco (#99, tela 23.10), "A digital" entra no lugar de "Quem deu", com a faixa de quem falta e o
// "Perdeu o celular?"; desligada, a tela não muda.

type Lista = { linhas: LinhaPerfil[]; /** null: a digital está desligada */ digitais: SituacaoDaDigital[] | null }

async function listar(comDigital: boolean): Promise<Resultado<Lista>> {
  const r = await listarPerfisDadosAMao()
  if (r.erro !== null) return r
  if (!comDigital) return ok({ linhas: r.dados, digitais: null })
  const digitais = await situacaoDasDigitais(r.dados.map((l) => l.pessoa.id))
  return digitais.erro !== null ? digitais : ok({ linhas: r.dados, digitais: digitais.dados })
}

/** Quantas pessoas o "Para quem" mostra de uma vez (com o aviso "Mostrando 6 de 9"). */
const ACHADOS_NA_TELA = 6

const MOTIVO_CURTO = 'Escreva o motivo (de 3 a 500 letras): ele fica na auditoria.'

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

  function abrirDar() {
    setSucesso(null)
    navigate({ search: '?dar=1' }, { state: { daqui: true } })
  }

  function fecharDar() {
    // aberto por esta tela: volta no histórico (o "voltar" do telefone faz o mesmo); por um link: só tira o ?dar=1
    if ((location.state as { daqui?: boolean } | null)?.daqui) navigate(-1)
    else setParametros({}, { replace: true })
  }

  function concluido(mensagem: string) {
    setSucesso(mensagem)
    recarregar()
  }

  const faixa = carga.situacao === 'ok' && carga.dados.digitais ? faixaDaDigital(carga.dados.digitais, conta?.digital) : null

  const formulario = (
    <FormularioDar
      eu={eu}
      larga={larga}
      aoFechar={fecharDar}
      aoDar={(mensagem) => {
        fecharDar()
        concluido(mensagem)
      }}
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
        <button type="button" className="botao botao-com-icone" onClick={abrirDar}>
          <Icone nome="mais" tamanho={larga ? 16 : 20} traco={2.4} />
          Dar um perfil
        </button>
      </div>
      <Mensagem sucesso={sucesso} />
      {faixa && (
        <p className="faixa-icone area-eventos perfis-faixa-digital">
          <Icone nome="digital" tamanho={18} />
          <span>
            <strong>{faixa.forte}</strong> {faixa.texto}
          </span>
        </p>
      )}

      <div className={comDigital ? 'perfis-corpo com-digital' : 'perfis-corpo'}>
        <MostrarCarga carga={carga} recarregar={recarregar}>
          {({ linhas, digitais }) => (
            <ListaDePerfis
              linhas={linhas}
              digitais={digitais}
              termo={larga ? busca : ''}
              eu={eu}
              aoTirar={setTirando}
              aoLiberar={setLiberando}
              aoEscolher={setEscolhendo}
            />
          )}
        </MostrarCarga>
        {!comDigital && <aside className="bloco perfis-lado so-computador" aria-labelledby="perfis-lado-titulo">
          <h2 id="perfis-lado-titulo">Por enquanto, tudo à mão</h2>
          <p>
            A Diretoria ainda não está registrada no sistema. Até ela entrar, cada perfil é dado aqui,{' '}
            <strong>sem prazo</strong>. Quando entrar, o perfil passa a vir do cargo, sozinho.
          </p>
          <p className="perfis-lado-linha">
            <Icone nome="igreja" tamanho={18} />
            <span>Quem preside uma igreja não precisa de perfil: o acesso à Minha igreja vem da própria igreja.</span>
          </p>
          <p className="perfis-lado-linha">
            <Icone nome="relogio" tamanho={18} />
            <span>Sem prazo por enquanto: a presidência revê esta lista em {REVISAO_DA_LISTA}.</span>
          </p>
        </aside>}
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
            <span>Toque na pessoa para tirar o perfil ou liberar um cadastro novo da digital.</span>
          </p>
        </>
      ) : (
        <p className="perfis-nota-celular so-celular">
          <Icone nome="relogio" tamanho={18} />
          <span>
            Por enquanto, todo perfil é dado à mão, sem prazo: a presidência revê a lista em {REVISAO_DA_LISTA}. Quando a
            Diretoria for registrada, ele vem do cargo.
          </span>
        </p>
      )}

      {dando && larga && (
        <Janela tituloId="dar-perfil-titulo" classe="janela-dar" aoFechar={fecharDar}>
          {formulario}
        </Janela>
      )}
      {escolhendo && (
        <Janela tituloId="mexer-perfil-titulo" classe="janela-tirar" aoFechar={() => setEscolhendo(null)}>
          <div className="perfis-form">
            <h2 id="mexer-perfil-titulo">{escolhendo.pessoa.nome}</h2>
            <button
              type="button"
              className="botao botao-secundario"
              onClick={() => {
                setLiberando(escolhendo)
                setEscolhendo(null)
              }}
            >
              Perdeu o celular?
            </button>
            <button
              type="button"
              className="botao botao-secundario"
              onClick={() => {
                setTirando(escolhendo)
                setEscolhendo(null)
              }}
            >
              Tirar o perfil {NOME_DO_PERFIL[escolhendo.perfil]}
            </button>
            <div className="perfis-botoes">
              <button type="button" className="botao botao-secundario" onClick={() => setEscolhendo(null)}>
                Cancelar
              </button>
            </div>
          </div>
        </Janela>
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

type AcoesDaLinha = Record<'aoTirar' | 'aoLiberar' | 'aoEscolher', (l: LinhaPerfil) => void>

function ListaDePerfis({
  linhas,
  digitais,
  termo,
  eu,
  ...acoes
}: Lista & { termo: string; eu: string | null } & AcoesDaLinha) {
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

function LinhaDoPerfil({ l, digital, minha, aoTirar, aoLiberar, aoEscolher }: { l: LinhaPerfil; digital?: SituacaoDaDigital; minha: boolean } & AcoesDaLinha) {
  const nome = NOME_DO_PERFIL[l.perfil]
  // o Administrador técnico fica na lista, mas só a IEADESPA o tira, pelo banco: no lugar do botão, o porquê
  const fixo = !tiraPelaTela(l.perfil)
  const tira = !minha && !fixo
  const libera = digital?.posso_liberar === true
  return (
    <div className={tira || libera ? 'linha-perfil com-acao' : 'linha-perfil'}>
      <span className="linha-perfil-quem">
        <span className="avatar-ministro" aria-hidden="true">
          {iniciaisDe(l.pessoa.nome)}
        </span>
        <span className="linha-perfil-nome">
          <strong>{l.pessoa.nome}</strong>
          <span className="so-celular">{digital ? nome : `${nome} · sem prazo`}</span>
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
      <span className="linha-perfil-prazo so-computador">sem prazo</span>
      {digital && (
        <span>
          <span className="somente-leitor">A digital: </span>
          {digital.cadastrada ? <Chip area="financas">Cadastrada</Chip> : <Chip area="eventos">Falta</Chip>}
        </span>
      )}
      <span className="linha-perfil-acao">
        {fixo && <span className="linha-perfil-fixo">Dado na instalação</span>}
        {/* a tela não oferece o "Tirar" no próprio perfil; o banco só barra o último perfil de Presidência */}
        {libera && (
          <button
            type="button"
            className={tira ? 'linha-perfil-tirar so-computador' : 'linha-perfil-tirar'}
            aria-label={`Perdeu o celular? Liberar a digital de ${l.pessoa.nome}`}
            onClick={() => aoLiberar(l)}
          >
            <span className="so-computador">Perdeu o celular?</span>
            <span className="so-celular">
              <Icone nome="seta" tamanho={18} />
            </span>
          </button>
        )}
        {tira && (
          <button
            type="button"
            className={libera ? 'linha-perfil-tirar so-computador' : 'linha-perfil-tirar'}
            aria-label={`Tirar o perfil ${nome} de ${l.pessoa.nome}`}
            onClick={() => aoTirar(l)}
          >
            <span className="so-computador">Tirar</span>
            <span className="so-celular">
              <Icone nome="seta" tamanho={18} />
            </span>
          </button>
        )}
        {/* no celular, a linha inteira é um toque só: com as duas ações, a pessoa escolhe */}
        {tira && libera && (
          <button type="button" className="linha-perfil-tirar so-celular" aria-label={`Mexer no acesso de ${l.pessoa.nome}`} onClick={() => aoEscolher(l)}>
            <Icone nome="seta" tamanho={18} />
          </button>
        )}
      </span>
    </div>
  )
}

export function FormularioDar({
  eu,
  larga,
  aoFechar,
  aoDar,
}: {
  eu: string | null
  larga: boolean
  aoFechar: () => void
  aoDar: (mensagem: string) => void
}) {
  const [candidatos, recarregar] = useCarregar(listarQuemPodeReceber)
  const [termo, setTermo] = useState('')
  const [escolhido, setEscolhido] = useState<Candidato | null>(null)
  const [focarBusca, setFocarBusca] = useState(false)
  const [perfil, setPerfil] = useState<Perfil | null>(null)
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
    if (texto.length < 3) return setErro(MOTIVO_CURTO)
    setErro(null)
    setEnviando(true)
    const r = await darPerfil(escolhido.id, perfil, texto)
    setEnviando(false)
    if (r.erro !== null) return setErro(r.erro)
    aoDar(`Perfil ${NOME_DO_PERFIL[perfil]} dado a ${escolhido.nome}. A pessoa recebe o aviso no sino.`)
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
        <p className="perfis-prazo-caixa">Sem prazo por enquanto: a presidência revê esta lista em {REVISAO_DA_LISTA}.</p>
      </div>

      <CampoMotivo valor={motivo} mudar={setMotivo} erroId={erro === MOTIVO_CURTO ? idErro : undefined} />
      {larga && <p className="perfis-nota">A pessoa recebe o aviso no sino.</p>}
      <Mensagem erro={erro} id={idErro} />

      <div className={larga ? 'perfis-botoes' : 'perfis-botoes perfis-botoes-celular'}>
        {larga && (
          <button type="button" className="botao botao-secundario" onClick={aoFechar}>
            Cancelar
          </button>
        )}
        <button type="submit" className="botao" disabled={enviando}>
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
  const curto = nomeCurto(linha.pessoa.nome)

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
            <p className="perfis-tirar-sub">dado em {formatarDataDeInstante(linha.criado_em)} · sem prazo</p>
          </div>
        </div>
        <ul className="perfis-avisos">
          <li>
            <Icone nome="cadeado" tamanho={18} />
            <span>
              {curto} perde {acessoQuePerde(linha.perfil)} <strong>na hora</strong>.
              {linha.pessoa.associadoAtivo && ' Continua entrando como ministro.'}
            </span>
          </li>
          <li>
            <Icone nome="olho" tamanho={18} />
            <span>O que {curto} fez continua guardado, com o nome de quem fez.</span>
          </li>
        </ul>
        <CampoMotivo valor={motivo} mudar={setMotivo} erroId={erro === MOTIVO_CURTO ? idErro : undefined} />
        {larga && (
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
