import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Carregando } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import { CabecalhoFuncao } from '../../componentes/MenuDoModulo'
import { Chip } from '../../componentes/Telas'
import { comecoDoPeriodo, listarAuditoria, listarAuditoriaResumida, MAIOR_BUSCA, type PeriodoDaAuditoria, type RegistroLido, type RegistroResumido } from '../../dados/auditoria'
import { AREAS, MODULOS_DA_AUDITORIA } from '../../dados/nomesDaAuditoria'
import { useEmPartes } from '../../estado/useEmPartes'
import { useTelaLarga } from '../../estado/useTelaLarga'
import { diaMes, formatarDataDeInstante, hojeIso } from '../../utilitarios/formatos'
import { antesEDepois, diaEHoraPorExtenso, fraseDoRegistro, ondeFoi, type Campo } from './fraseDaAuditoria'
import { algumDe, LEEM_A_AUDITORIA, usePerfisDaConta } from './quemMuda'

// Administração › Auditoria (28.1, aprovada em 21/11/2026; construída na #180).
// A busca por pessoa ou assunto, o período, a tabela (Quando, Quem, Onde, O que fez) e "O antes e o depois". No computador,
// o painel fica ao lado da tabela; no celular, é uma tela própria (?registro=1: o "voltar" do telefone fecha).
// O administrador técnico vê só que houve uma mudança, onde e quando: a lista sem Quem, sem O que fez e sem o painel (decisão
// da coordenação de 22/12/2026; o banco só entrega isso a ele).
// Os nomes em português estão em src/dados/nomesDaAuditoria.ts.

const PERIODOS: { periodo: PeriodoDaAuditoria; nome: string; vazio: string }[] = [
  { periodo: 'hoje', nome: 'Hoje', vazio: 'hoje' },
  { periodo: 'semana', nome: 'Esta semana', vazio: 'esta semana' },
  { periodo: 'mes', nome: 'Este mês', vazio: 'este mês' },
]

/** A espera depois da última letra, como na busca das igrejas. */
const ESPERA_MS = 300

const ASSUNTOS = [...new Set([...MODULOS_DA_AUDITORIA, ...Object.values(AREAS).map((a) => a.nome)])]

const quemFez = (r: RegistroLido) => r.quem ?? (r.usuario_id ? 'Nome não disponível' : 'O sistema')

/** "18/11 · 10:42"; de outro ano, "18/11/2025 · 10:42". */
function quandoFez(instante: string): string {
  const dia = formatarDataDeInstante(instante)
  const hora = diaEHoraPorExtenso(instante).slice(-5)
  return `${dia.endsWith(hojeIso().slice(0, 4)) ? diaMes(instante) : dia} · ${hora}`
}

export function Auditoria() {
  const larga = useTelaLarga()
  const [parametros] = useSearchParams()
  const navigate = useNavigate()
  const [texto, setTexto] = useState('')
  const [procurado, setProcurado] = useState('')
  const [periodo, setPeriodo] = useState<PeriodoDaAuditoria>('semana')
  // cada toque no período é uma lista nova: o "Hoje" vira com a meia-noite, e tocar de novo traz o que acabou de acontecer
  const [toques, setToques] = useState(0)
  const [escolhido, setEscolhido] = useState<RegistroLido | null>(null)
  const inteira = algumDe(usePerfisDaConta(), LEEM_A_AUDITORIA)
  const oQueBuscar = inteira ? 'Buscar por pessoa ou assunto' : 'Buscar por assunto'

  useEffect(() => {
    const espera = window.setTimeout(() => setProcurado(texto.trim()), ESPERA_MS)
    return () => window.clearTimeout(espera)
  }, [texto])

  // celular: o registro toma a tela, e a lista continua montada por baixo, para o "voltar" achar tudo no lugar
  const naTelaDele = !larga && escolhido !== null && parametros.has('registro')
  const corpo = useRef<HTMLDivElement>(null)
  const rolagem = useRef(0)
  useLayoutEffect(() => {
    // quem rola é a área do conteúdo (o <main> do Layout)
    corpo.current?.closest('main')?.scrollTo(0, naTelaDele ? 0 : rolagem.current)
  }, [naTelaDele])

  // o endereço de um registro sem registro aberto (a página recarregada) vira o da lista: o próximo "voltar" não cai nele
  useEffect(() => {
    if (escolhido === null && parametros.has('registro')) navigate({ search: '' }, { replace: true })
  }, [escolhido, parametros, navigate])

  function abrir(r: RegistroLido) {
    setEscolhido(r)
    if (larga) return
    rolagem.current = corpo.current?.closest('main')?.scrollTop ?? 0
    navigate({ search: '?registro=1' })
  }

  function mudarFiltro(mudar: () => void) {
    setEscolhido(null)
    mudar()
  }

  return (
    <>
      {naTelaDele && <TelaDoRegistro r={escolhido} aoVoltar={() => navigate(-1)} />}
      <div ref={corpo} hidden={naTelaDele}>
        <div className="tela-nova">
          <CabecalhoFuncao modulo="Administração" titulo="Auditoria" />
          <div className="auditoria-filtros">
            <label className="campo-busca">
              <Icone nome="busca" tamanho={18} />
              <input
                type="search"
                list="auditoria-assuntos"
                aria-label={oQueBuscar}
                placeholder={oQueBuscar}
                maxLength={MAIOR_BUSCA}
                value={texto}
                onChange={(e) => mudarFiltro(() => setTexto(e.target.value))}
              />
              <datalist id="auditoria-assuntos">
                {ASSUNTOS.map((a) => (
                  <option key={a} value={a} />
                ))}
              </datalist>
            </label>
            <div className="segmentado" role="group" aria-label="Período">
              {PERIODOS.map((p) => (
                <button
                  key={p.periodo}
                  type="button"
                  aria-pressed={p.periodo === periodo}
                  onClick={() =>
                    mudarFiltro(() => {
                      setPeriodo(p.periodo)
                      setToques((n) => n + 1)
                    })
                  }
                >
                  {p.nome}
                </button>
              ))}
            </div>
          </div>
          {/* outro filtro é outra lista: com a key, a antiga sai da tela na hora */}
          {texto.trim() !== procurado ? (
            <Carregando />
          ) : (
            <ListaDaAuditoria key={`${toques} ${procurado}`} texto={procurado} periodo={periodo} inteira={inteira} escolhido={escolhido} larga={larga} aoAbrir={abrir} />
          )}
        </div>
      </div>
    </>
  )
}

function ListaDaAuditoria({
  texto,
  periodo,
  inteira,
  escolhido,
  larga,
  aoAbrir,
}: {
  texto: string
  periodo: PeriodoDaAuditoria
  /** o registro inteiro (a presidência), ou só onde e quando (o administrador técnico) */
  inteira: boolean
  escolhido: RegistroLido | null
  larga: boolean
  aoAbrir: (r: RegistroLido) => void
}) {
  const listar = inteira ? listarAuditoria : listarAuditoriaResumida
  const [doPeriodo] = useState(() => listar({ texto, desde: comecoDoPeriodo(periodo) }))
  const [deSempre] = useState(() => listar({ texto, desde: null }))
  // "Ver os mais antigos": a mesma lista continua, do último registro para trás, sem o começo do período
  const [antigos, setAntigos] = useState(false)
  const { itens, temMais, carregando, erro, aviso, carregarMais } = useEmPartes<RegistroLido | RegistroResumido>(antigos ? deSempre : doPeriodo)
  const primeiro = itens.at(0)
  const aberto = escolhido ?? (primeiro && 'quem' in primeiro ? primeiro : null)
  const quando = antigos ? '' : ` ${PERIODOS.find((p) => p.periodo === periodo)?.vazio}`

  return (
    <div className={inteira && itens.length > 0 ? 'auditoria-corpo' : undefined}>
      <div className="auditoria-lista">
        {aviso !== null && (
          <p className="auditoria-aviso" role="status">
            {aviso}
          </p>
        )}
        {itens.length > 0 && (
          <div className={inteira ? 'tabela-auditoria' : 'tabela-auditoria tabela-auditoria-resumida'}>
            <div className="tabela-auditoria-cabecalho" aria-hidden="true">
              <span>Quando</span>
              {inteira && <span>Quem</span>}
              <span>Onde</span>
              {inteira && <span>O que fez</span>}
            </div>
            <ol aria-label="Registros da auditoria">
              {itens.map((r) => (
                <li key={r.id}>
                  {'quem' in r ? (
                    <button type="button" className={r === escolhido ? 'linha-auditoria escolhida' : 'linha-auditoria'} aria-current={larga && r === aberto ? 'true' : undefined} onClick={() => aoAbrir(r)}>
                      <span className="linha-auditoria-quando">{quandoFez(r.ocorrido_em)}</span>
                      <strong>{quemFez(r)}</strong>
                      <span>
                        <Chip area="assembleias">{ondeFoi(r.tabela)}</Chip>
                      </span>
                      <span className="linha-auditoria-fez">{fraseDoRegistro(r, r.nomes)}</span>
                    </button>
                  ) : (
                    <div className="linha-auditoria">
                      <span className="linha-auditoria-quando">{quandoFez(r.ocorrido_em)}</span>
                      <span>
                        <Chip area="assembleias">{ondeFoi(r.tabela)}</Chip>
                        {AREAS[r.tabela] && AREAS[r.tabela].nome !== ondeFoi(r.tabela) && ` ${AREAS[r.tabela].nome}`}
                      </span>
                    </div>
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}

        {carregando ? (
          <Carregando />
        ) : erro !== null ? (
          <div className="erro-carga" role="alert">
            <p>{erro}</p>
            <button type="button" className="botao botao-secundario" onClick={carregarMais}>
              Tentar de novo
            </button>
          </div>
        ) : (
          <>
            {itens.length === 0 && <p className="vazio">{texto ? `Nada encontrado com “${texto}”${quando}.` : `Nenhum registro${quando}.`}</p>}
            {(temMais || !antigos) && (
              <div className="acoes">
                <button
                  type="button"
                  className="botao botao-secundario"
                  onClick={() => {
                    if (!temMais) setAntigos(true)
                    carregarMais()
                  }}
                >
                  {temMais ? 'Carregar mais' : 'Ver os mais antigos'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
      {larga && aberto && <AntesEDepois r={aberto} />}
    </div>
  )
}

/** Celular: o registro numa tela própria, com a seta para voltar à lista. */
function TelaDoRegistro({ r, aoVoltar }: { r: RegistroLido; aoVoltar: () => void }) {
  const titulo = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    titulo.current?.focus({ preventScroll: true })
  }, [])
  return (
    <div className="tela-nova">
      <div className="titulo-com-voltar">
        <button type="button" className="voltar-celular perfis-voltar" aria-label="Voltar para a lista" onClick={aoVoltar}>
          <Icone nome="voltar" tamanho={24} traco={2.4} />
        </button>
        <h1 ref={titulo} tabIndex={-1}>
          Auditoria
        </h1>
      </div>
      <AntesEDepois r={r} comAFrase />
    </div>
  )
}

/** O painel "O antes e o depois". `comAFrase`: no celular a tabela não está ao lado, e a frase abre o painel. */
function AntesEDepois({ r, comAFrase = false }: { r: RegistroLido; comAFrase?: boolean }) {
  const { pares, motivos } = antesEDepois(r, r.nomes)
  return (
    <section className="bloco auditoria-painel" aria-labelledby="antes-e-depois" aria-live="polite">
      <h2 id="antes-e-depois">O antes e o depois</h2>
      {comAFrase && <strong>{fraseDoRegistro(r, r.nomes)}</strong>}
      <p>
        {quemFez(r)}, em {diaEHoraPorExtenso(r.ocorrido_em)}
      </p>
      {pares.map((p) => (
        <div key={p.campo ?? ''}>
          {/* uma mudança só: a frase já diz qual é, como no desenho */}
          {pares.length > 1 && p.campo && <h3>{p.campo}</h3>}
          <div className={[p.antes, p.depois].some((lado) => typeof lado !== 'string' || lado.length > 60) ? 'auditoria-par comprido' : 'auditoria-par'}>
            <Lado titulo="Antes" area="pessoas" valor={p.antes} />
            <Lado titulo="Depois" area="financas" valor={p.depois} />
          </div>
        </div>
      ))}
      {motivos.map((m) => (
        <p key={m.campo} className="auditoria-motivo">
          <strong>{m.campo}:</strong> {m.valor}
        </p>
      ))}
      {pares.length === 0 && motivos.length === 0 && <p>Só mudou um controle interno do sistema: não há dado para comparar.</p>}
      <p className="auditoria-nota">A auditoria só se lê: ninguém muda nem apaga.</p>
    </section>
  )
}

function Lado({ titulo, area, valor }: { titulo: string; area: 'pessoas' | 'financas'; valor: string | Campo[] }) {
  return (
    <div className={`auditoria-lado area-${area}`}>
      <strong>{titulo}</strong>
      {typeof valor === 'string' ? (
        <span>{valor}</span>
      ) : (
        <dl>
          {valor.map((c) => (
            <div key={c.campo}>
              <dt>{c.campo}</dt>
              <dd>{c.valor}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}
