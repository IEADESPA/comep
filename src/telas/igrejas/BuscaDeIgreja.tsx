// A busca da igreja (rodada 39, tela 9.26, aprovada pelo presidente em 08/12/2026): uma busca só, igual nos três
// lugares que escolhem a igreja (o "Quero me associar", a troca de igreja em Meu perfil e a secretaria ligando o
// ministro "em regularização"). A busca roda no servidor: o CNPJ inteiro, a sigla, o nome ou um pedaço dele e os nomes
// pelos quais a igreja é conhecida, com ou sem acento. Cada resultado mostra só o nome, a sigla e o bairro (o CNPJ e a
// situação, só à secretaria e à presidência) e diz por onde foi achado.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Mensagem } from '../../componentes/Basicos'
import { Icone, Ladrilho } from '../../componentes/Icone'
import type { IgrejaAchada } from '../../dados/buscaDeIgreja'
import { comoFoiAchada, partesMarcadas } from '../../utilitarios/buscaDeIgreja'
import { formatarCnpj } from '../../utilitarios/formatos'
import { SeloNivel } from './componentes'
import type { BuscaDeIgreja, EstadoDaBusca } from './useBuscaDeIgreja'

/** O texto com o pedaço achado marcado (no parecido, as palavras inteiras: "Águas Vivas"). */
function TextoMarcado({
  texto,
  busca,
  comoForte,
  palavraInteira,
}: {
  texto: string
  busca: string
  comoForte?: boolean
  palavraInteira?: boolean
}) {
  return (
    <>
      {partesMarcadas(texto, busca, { palavraInteira }).map((p, i) =>
        !p.marcado ? (
          <span key={i}>{p.texto}</span>
        ) : comoForte ? (
          <strong key={i}>{p.texto}</strong>
        ) : (
          <mark key={i}>{p.texto}</mark>
        ),
      )}
    </>
  )
}

/** "achada pelo nome", "pela sigla", "pelo nome conhecido "Ministério Água Viva"" (o pedaço achado em negrito). */
function PorOndeAchou({ igreja, busca }: { igreja: IgrejaAchada; busca: string }) {
  if (igreja.achada_por === 'nome_conhecido' && igreja.nome_conhecido) {
    return (
      <span className="busca-igreja-porque">
        achada pelo nome conhecido "<TextoMarcado texto={igreja.nome_conhecido} busca={busca} comoForte />"
        {igreja.parecido ? ', parecido' : ''}
      </span>
    )
  }
  return <span className="busca-igreja-porque">achada {comoFoiAchada(igreja)}</span>
}

type Marcador = 'escolher' | 'escolhida' | 'radio'

/** Uma igreja da lista: o nome (com o pedaço achado marcado), a sigla e o bairro e por onde foi achada. */
function LinhaDaIgreja({
  igreja,
  busca,
  marcador,
  comSituacao,
}: {
  igreja: IgrejaAchada
  busca: string
  marcador: Marcador
  comSituacao: boolean
}) {
  const siglaEBairro = [igreja.sigla, igreja.bairro].filter(Boolean)
  return (
    <>
      <span className="so-computador busca-igreja-ladrilho">
        <Ladrilho area="pessoas" icone="igreja" tamanho={36} />
      </span>
      <span className="busca-igreja-texto">
        <strong className="busca-igreja-nome">
          <TextoMarcado texto={igreja.nome} busca={busca} palavraInteira={igreja.parecido} />
        </strong>
        {siglaEBairro.length > 0 && (
          <span className="busca-igreja-sigla">
            {/* a sigla também com o pedaço achado marcado (achada pela sigla: "IEADMAV", como no desenho) */}
            {igreja.sigla && (
              <strong>
                <TextoMarcado texto={igreja.sigla} busca={busca} />
              </strong>
            )}
            {siglaEBairro.length === 2 && ' · '}
            {igreja.bairro}
          </span>
        )}
        {comSituacao && (
          <span className="busca-igreja-situacao">
            {igreja.situacao && <SeloNivel nivel={igreja.situacao} />}
            <span>{igreja.cnpj ? `CNPJ ${formatarCnpj(igreja.cnpj)}` : 'sem CNPJ'}</span>
          </span>
        )}
        <PorOndeAchou igreja={igreja} busca={busca} />
      </span>
      {marcador === 'escolhida' ? (
        <span className="busca-igreja-check" aria-hidden="true">
          <Icone nome="check" tamanho={15} traco={3} />
        </span>
      ) : marcador === 'radio' ? (
        <span className="busca-igreja-radio" aria-hidden="true" />
      ) : (
        <span className="busca-igreja-escolher so-computador" aria-hidden="true">
          Escolher
        </span>
      )}
    </>
  )
}

/** Uma igreja como o ministro a vê achada na busca, sem escolher (a prévia "Quem procurar … acha", na ficha). */
export function IgrejaComoAchada({ igreja, busca }: { igreja: IgrejaAchada; busca: string }) {
  return (
    <div className="busca-igreja-lista">
      <div className="busca-igreja-linha busca-igreja-previa">
        <LinhaDaIgreja igreja={igreja} busca={busca} marcador="escolher" comSituacao={false} />
      </div>
    </div>
  )
}

/** A busca sem uma igreja (a de hoje, na troca). */
function semEla(estado: EstadoDaBusca, igrejaId: string): EstadoDaBusca {
  if (estado.tipo === 'pronto') return { ...estado, lista: estado.lista.filter((i) => i.id !== igrejaId) }
  if (estado.tipo === 'procurando' && estado.anterior) return { ...estado, anterior: estado.anterior.filter((i) => i.id !== igrejaId) }
  return estado
}

function quantasAchadas(n: number): string {
  return n === 1 ? '1 igreja achada' : `${n} igrejas achadas`
}

/** Nenhuma igreja com o texto: o que conferir (o que fazer depois vem de quem usa a busca). */
function NenhumaIgreja({ texto }: { texto: string }) {
  return (
    <div className="busca-igreja-nenhuma" role="status">
      <div className="busca-igreja-nenhuma-titulo">
        <Ladrilho area="assembleias" icone="busca" tamanho={36} />
        <strong>Nenhuma igreja encontrada com "{texto.trim()}"</strong>
      </div>
      <ul className="linhas-com-icone">
        <li>
          <Icone nome="texto" tamanho={18} />
          <span>
            Confira a escrita, ou procure pela <strong>sigla</strong> ou pelo <strong>CNPJ</strong> (está no Cartão CNPJ da
            igreja).
          </span>
        </li>
        <li className="so-computador">
          <Icone nome="relogio" tamanho={18} />
          <span>Se a igreja acabou de ser cadastrada, ela aparece depois que a secretaria conferir.</span>
        </li>
      </ul>
    </div>
  )
}

type Props = {
  busca: BuscaDeIgreja
  rotulo: string
  /** a explicação embaixo do campo (só no computador) */
  dica?: string
  escolhida: IgrejaAchada | null
  aoEscolher: (igreja: IgrejaAchada | null) => void
  /** escolher: a lista fecha na escolhida (o ministro); radio: a lista fica, com o CNPJ e a situação (a secretaria) */
  modo?: 'escolher' | 'radio'
  /** o que vem depois de "Nenhuma igreja encontrada" (o pedido e a troca: seguir com o nome escrito) */
  depoisDeNenhuma?: ReactNode
  /** o que vem embaixo da lista, enquanto nenhuma foi escolhida */
  embaixoDaLista?: ReactNode
  /** a igreja que não entra na lista (a troca: a igreja de hoje) */
  semAIgreja?: string | null
}

/**
 * O campo da busca e os resultados. O CNPJ inteiro que acha uma igreja só já a escolhe ("Escolhida. Para mudar, toque
 * no × do campo e procure de novo."). Escrever de novo desfaz a escolha.
 */
export function CampoBuscaDeIgreja({
  busca,
  rotulo,
  dica,
  escolhida,
  aoEscolher,
  modo = 'escolher',
  depoisDeNenhuma,
  embaixoDaLista,
  semAIgreja,
}: Props) {
  const id = useId()
  const campo = useRef<HTMLInputElement>(null)
  const { texto, setTexto, estado: estadoDaBusca } = busca
  const [peloCnpj, setPeloCnpj] = useState(false)
  const estado = semAIgreja ? semEla(estadoDaBusca, semAIgreja) : estadoDaBusca

  // o CNPJ inteiro achou uma igreja só: ela já vem escolhida
  const unica = estado.tipo === 'pronto' && estado.lista.length === 1 && estado.lista[0].achada_por === 'cnpj' ? estado.lista[0] : null
  useEffect(() => {
    if (unica && escolhida === null) {
      setPeloCnpj(true)
      aoEscolher(unica)
    }
    // só quando chega uma lista nova
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unica])

  function mudar(novo: string) {
    setTexto(novo)
    setPeloCnpj(false)
    if (escolhida) aoEscolher(null)
  }

  const comSituacao = modo === 'radio'
  const lista = estado.tipo === 'pronto' ? estado.lista : estado.tipo === 'procurando' ? estado.anterior : null
  const buscaMarcada = estado.tipo === 'pronto' ? estado.texto : texto

  let resultados: ReactNode = null
  if (modo === 'escolher' && escolhida) {
    resultados = (
      <>
        <div className="busca-igreja-lista">
          {peloCnpj && <span className="busca-igreja-quantas">{quantasAchadas(1)}</span>}
          <div className="busca-igreja-linha busca-igreja-escolhida">
            <LinhaDaIgreja igreja={escolhida} busca={buscaMarcada} marcador="escolhida" comSituacao={false} />
          </div>
        </div>
        {peloCnpj && <p className="busca-igreja-pronta">Escolhida. Para mudar, toque no × do campo e procure de novo.</p>}
      </>
    )
  } else if (estado.tipo === 'erro') {
    resultados = <Mensagem erro={estado.mensagem} />
  } else if (estado.tipo === 'pronto' && estado.lista.length === 0) {
    resultados = (
      <>
        <NenhumaIgreja texto={estado.texto} />
        {depoisDeNenhuma}
      </>
    )
  } else if (lista && lista.length > 0) {
    resultados = (
      <>
        <div
          className={`busca-igreja-lista${comSituacao ? ' busca-igreja-lista-rola' : ''}`}
          role={comSituacao ? 'radiogroup' : undefined}
          aria-label={comSituacao ? 'As igrejas achadas' : undefined}
          aria-busy={estado.tipo === 'procurando'}
        >
          <span className="busca-igreja-quantas">
            {quantasAchadas(lista.length)}
            {comSituacao && lista.length > 2 && <span className="so-celular"> · role para ver todas</span>}
          </span>
          {lista.map((igreja) => {
            const marcada = escolhida?.id === igreja.id
            return (
              <button
                key={igreja.id}
                type="button"
                className={`busca-igreja-linha${marcada ? ' busca-igreja-escolhida' : ''}`}
                role={comSituacao ? 'radio' : undefined}
                aria-checked={comSituacao ? marcada : undefined}
                aria-label={comSituacao ? undefined : `Escolher ${igreja.nome}`}
                onClick={() => aoEscolher(igreja)}
              >
                <LinhaDaIgreja
                  igreja={igreja}
                  busca={buscaMarcada}
                  marcador={marcada ? 'escolhida' : comSituacao ? 'radio' : 'escolher'}
                  comSituacao={comSituacao}
                />
              </button>
            )
          })}
        </div>
        {embaixoDaLista}
      </>
    )
  } else if (estado.tipo === 'procurando') {
    resultados = (
      <p className="busca-igreja-procurando" role="status">
        Procurando…
      </p>
    )
  }

  return (
    <div className="busca-igreja">
      <div className="busca-igreja-campo-e-rotulo">
        <label htmlFor={id} className="busca-igreja-rotulo">
          {rotulo}
        </label>
        <span className="busca-igreja-campo">
          <Icone nome="busca" tamanho={19} />
          <input
            ref={campo}
            id={id}
            type="text"
            enterKeyHint="search"
            autoComplete="off"
            maxLength={200}
            placeholder="CNPJ, nome, sigla ou como é conhecida"
            value={texto}
            onChange={(e) => mudar(e.target.value)}
          />
          {texto !== '' && (
            <button
              type="button"
              className="busca-igreja-limpar"
              aria-label="Limpar a busca"
              onClick={() => {
                mudar('')
                campo.current?.focus()
              }}
            >
              <Icone nome="x" tamanho={17} />
            </button>
          )}
        </span>
        {dica && <span className="busca-igreja-dica so-computador">{dica}</span>}
      </div>
      {resultados}
    </div>
  )
}
