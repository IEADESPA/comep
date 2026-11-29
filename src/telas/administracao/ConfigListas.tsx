import { useState } from 'react'
import { BotaoArquivar, Mensagem, MostrarCarga } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import {
  alterarItem,
  arquivarItem,
  criarItem,
  listarItens,
  usoDasListas,
  type ItemLista,
  type UsoDasListas,
} from '../../dados/configuracoes'
import { useCarregar } from '../../estado/useCarregar'
import { useUmaVez } from '../../estado/useUmaVez'
import { ordenarPorUso, textoDeUsos } from '../../utilitarios/configuracoes'
import { CabecalhoConfig } from './configComum'
import { algumDe, EDITAM_LISTAS, usePerfisDaConta } from './quemMuda'

// Configurações › As listas (configuracoes-2, 32.2, rodada 38): os títulos de ministro e os bairros, com quantos usam
// cada um (public.uso_das_listas). Aparecem os 6 mais usados e o "Ver os N". Arquivar tira das opções, mas não apaga
// (e pergunta antes, na própria linha). Quem muda é a secretaria, a presidência e o administrador técnico; o nome do
// item abre a mudança do nome (e, nos títulos, da posição nas listas de escolha). No celular, uma lista de cada vez.

type Lista = 'titulos_ministeriais' | 'bairros'

const LISTAS: Record<Lista, { titulo: string; novo: string }> = {
  titulos_ministeriais: { titulo: 'Títulos de ministro', novo: 'Nome do título' },
  bairros: { titulo: 'Bairros', novo: 'Nome do bairro' },
}

const MOSTRA = 6

type Carga = { titulos_ministeriais: ItemLista[]; bairros: ItemLista[]; uso: UsoDasListas | null }

async function carregar() {
  const [titulos, bairros, uso] = await Promise.all([listarItens('titulos_ministeriais'), listarItens('bairros'), usoDasListas()])
  if (titulos.erro !== null) return titulos
  if (bairros.erro !== null) return bairros
  // sem a contagem, a lista aparece do mesmo jeito (só sem o "14 ministros")
  return { dados: { titulos_ministeriais: titulos.dados, bairros: bairros.dados, uso: uso.erro === null ? uso.dados : null } as Carga, erro: null }
}

export function ConfigListas() {
  const podeEditar = algumDe(usePerfisDaConta(), EDITAM_LISTAS)
  const [carga, recarregar] = useCarregar(carregar)
  const [noCelular, setNoCelular] = useState<Lista>('titulos_ministeriais')
  return (
    <div className="config-pagina">
      <CabecalhoConfig titulo="As listas" />
      <div className="config-segmentos so-celular" role="group" aria-label="Qual lista">
        {(Object.keys(LISTAS) as Lista[]).map((l) => (
          <button key={l} type="button" aria-pressed={noCelular === l} onClick={() => setNoCelular(l)}>
            {LISTAS[l].titulo}
          </button>
        ))}
      </div>
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {(dados) => (
          <div className="config-listas">
            {(Object.keys(LISTAS) as Lista[]).map((l) => (
              <ListaComUso
                key={l}
                lista={l}
                itens={dados[l]}
                uso={dados.uso?.[l] ?? null}
                podeEditar={podeEditar}
                escondidaNoCelular={noCelular !== l}
                aoMudar={recarregar}
              />
            ))}
            <section className="bloco config-para-que so-computador" aria-labelledby="titulo-para-que-servem">
              <h2 id="titulo-para-que-servem">Para que servem</h2>
              <p className="config-para-que-linha">
                <Icone nome="ministros" tamanho={18} />
                <span>
                  O <strong>título</strong> aparece no pedido de associação da reunião e na ficha do ministro.
                </span>
              </p>
              <p className="config-para-que-linha">
                <Icone nome="igreja" tamanho={18} />
                <span>
                  O <strong>bairro</strong> aparece no cadastro da igreja e no mapa do site.
                </span>
              </p>
              <p className="config-para-que-linha">
                <Icone nome="x" tamanho={18} />
                <span>
                  <strong>Arquivar</strong> tira das opções, mas não apaga: quem já usa continua com ele.
                </span>
              </p>
            </section>
          </div>
        )}
      </MostrarCarga>
      <p className="config-nota so-celular">
        <Icone nome="x" tamanho={16} />
        Arquivar tira das opções, mas não apaga: quem já usa continua com ele.
      </p>
    </div>
  )
}

function ListaComUso({
  lista,
  itens,
  uso,
  podeEditar,
  escondidaNoCelular,
  aoMudar,
}: {
  lista: Lista
  itens: ItemLista[]
  uso: ReadonlyMap<string, number> | null
  podeEditar: boolean
  escondidaNoCelular: boolean
  aoMudar: () => void
}) {
  const { titulo, novo } = LISTAS[lista]
  const [todos, setTodos] = useState(false)
  const [abrindoNovo, setAbrindoNovo] = useState(false)
  const [nome, setNome] = useState('')
  const [editando, setEditando] = useState<string | null>(null)
  const [retorno, setRetorno] = useState<{ sucesso?: string; erro?: string }>({})
  const [enviando, umaVez] = useUmaVez()
  const ordenados = uso ? ordenarPorUso(itens, uso) : itens
  const vistos = todos ? ordenados : ordenados.slice(0, MOSTRA)
  const idTitulo = `titulo-lista-${lista}`

  function concluir(r: { erro: string | null }, sucesso: string): boolean {
    setRetorno(r.erro !== null ? { erro: r.erro } : { sucesso })
    if (r.erro === null) aoMudar()
    return r.erro === null
  }

  return (
    <section
      className={escondidaNoCelular ? 'bloco config-lista config-lista-escondida' : 'bloco config-lista'}
      aria-labelledby={idTitulo}
    >
      <div className="config-lista-cabeca">
        <h2 id={idTitulo}>{titulo}</h2>
        {podeEditar && !abrindoNovo && (
          <button type="button" className="botao-texto config-novo" aria-label={`Novo em ${titulo}`} onClick={() => setAbrindoNovo(true)}>
            + Novo
          </button>
        )}
      </div>

      {abrindoNovo && (
        <form
          className="config-lista-form"
          aria-label={`Novo em ${titulo}`}
          onSubmit={(e) => {
            e.preventDefault()
            void umaVez(async () => {
              const ordem = Math.max(0, ...itens.map((i) => i.ordem ?? 0)) + 10
              const r = await criarItem(lista, { nome, ...(lista === 'titulos_ministeriais' ? { ordem } : {}) })
              if (concluir(r, `"${nome.trim()}" adicionado.`)) {
                setNome('')
                setAbrindoNovo(false)
              }
            })
          }}
        >
          <label className="config-campo">
            {novo}
            <input required maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} />
          </label>
          <span className="config-lista-botoes">
            <button type="submit" className="botao" disabled={enviando}>
              Adicionar
            </button>
            <button type="button" className="botao botao-secundario" onClick={() => setAbrindoNovo(false)}>
              Cancelar
            </button>
          </span>
        </form>
      )}

      {itens.length === 0 ? (
        <p className="vazio">Nenhum item ainda.</p>
      ) : (
        <ul className="config-itens" aria-label={titulo}>
          {vistos.map((item) =>
            editando === item.id ? (
              <li key={item.id}>
                <MudarItem
                  lista={lista}
                  item={item}
                  enviando={enviando}
                  aoCancelar={() => setEditando(null)}
                  aoSalvar={(dados) =>
                    void umaVez(async () => {
                      if (concluir(await alterarItem(lista, item.id, dados), 'Alteração salva.')) setEditando(null)
                    })
                  }
                  aoArquivar={() =>
                    void umaVez(async () => {
                      if (concluir(await arquivarItem(lista, item.id), `"${item.nome}" arquivado.`)) setEditando(null)
                    })
                  }
                />
              </li>
            ) : (
              <li key={item.id} className="config-item">
                {podeEditar ? (
                  <button type="button" className="config-item-nome" aria-label={`Mudar ${item.nome}`} onClick={() => setEditando(item.id)}>
                    {item.nome}
                  </button>
                ) : (
                  <strong className="config-item-nome">{item.nome}</strong>
                )}
                {uso && <span className="config-item-uso">{textoDeUsos(uso.get(item.id) ?? 0, lista)}</span>}
                {podeEditar && (
                  <span className="config-item-arquivar so-computador">
                    <BotaoArquivar
                      rotulo={`Arquivar ${item.nome}`}
                      aoConfirmar={() => void umaVez(async () => void concluir(await arquivarItem(lista, item.id), `"${item.nome}" arquivado.`))}
                    />
                  </span>
                )}
              </li>
            ),
          )}
        </ul>
      )}
      {ordenados.length > MOSTRA && (
        <button type="button" className="botao-texto config-ver-todos" aria-expanded={todos} onClick={() => setTodos((t) => !t)}>
          {todos ? 'Ver menos' : `Ver os ${ordenados.length}`}
        </button>
      )}
      <Mensagem sucesso={retorno.sucesso} erro={retorno.erro} />
    </section>
  )
}

/** A mudança de um item: o nome (e a posição, nos títulos) e, também no celular, o "Arquivar". */
function MudarItem({
  lista,
  item,
  enviando,
  aoSalvar,
  aoCancelar,
  aoArquivar,
}: {
  lista: Lista
  item: ItemLista
  enviando: boolean
  aoSalvar: (dados: Omit<ItemLista, 'id'>) => void
  aoCancelar: () => void
  aoArquivar: () => void
}) {
  const [nome, setNome] = useState(item.nome)
  const [ordem, setOrdem] = useState(String(item.ordem ?? 100))
  const comOrdem = lista === 'titulos_ministeriais'
  return (
    <form
      className="config-lista-form"
      aria-label={`Mudar ${item.nome}`}
      onSubmit={(e) => {
        e.preventDefault()
        // a posição 0 vale (o campo aceita); só o campo vazio volta ao 100 de sempre
        const posicao = ordem.trim() === '' || !Number.isFinite(Number(ordem)) ? 100 : Number(ordem)
        aoSalvar({ nome, ...(comOrdem ? { ordem: posicao } : {}) })
      }}
    >
      <label className="config-campo">
        Nome
        <input required maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} />
      </label>
      {comOrdem && (
        <label className="config-campo campo-curto">
          Posição nas listas de escolha
          <input type="number" min={0} step={1} value={ordem} onChange={(e) => setOrdem(e.target.value)} />
        </label>
      )}
      <span className="config-lista-botoes">
        <button type="submit" className="botao" disabled={enviando}>
          Salvar
        </button>
        <button type="button" className="botao botao-secundario" onClick={aoCancelar}>
          Cancelar
        </button>
        <BotaoArquivar rotulo={`Arquivar ${item.nome}`} aoConfirmar={aoArquivar} />
      </span>
    </form>
  )
}
