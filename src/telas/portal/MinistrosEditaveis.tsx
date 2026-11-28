import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Mensagem, MostrarCarga } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import { listarTitulos, type Titulo } from '../../dados/cadastros'
import { ok } from '../../dados/cliente'
import {
  darAcessoEditor,
  igrejaDesvincular,
  igrejaDevolverTitulo,
  igrejaMudarConsagracao,
  igrejaMudarFuncao,
  igrejaMudarTitulo,
  igrejaSuspenderTitulo,
  ministrosParaEditar,
  pontosParaEditar,
  quemEditaAIgreja,
  retirarAcessoEditor,
  type MinistroParaEditar,
  type PapelNaIgreja,
  type PontoDeEncontro,
  type QuemEdita,
} from '../../dados/igrejaEdita'
import type { PedidoCorrecao } from '../../dados/igrejas'
import { useSessao } from '../../estado/contexto'
import { useCarregar } from '../../estado/useCarregar'
import { useUmaVez } from '../../estado/useUmaVez'
import { formatarData, formatarDataDeInstante, hojeIso, iniciaisDe, numeroDoRegistro } from '../../utilitarios/formatos'
import { MOTIVO_SEM_ACESSO, resumoDoMinistro } from '../../utilitarios/historicoDosDados'
import { FormCorrecao } from './FormCorrecao'
import { ListaDePedidos } from './PedidosCorrecao'

/**
 * Minha igreja › Ministros (rodada 36, desenho correcao-igreja-3, aprovado em 25/11/2026): quem preside (e o secretário
 * com acesso) muda direto o título, a consagração, a função e o ponto, suspende e devolve o título e informa quem saiu
 * da igreja. Vale na hora, fica no histórico com o nome de quem mudou e o ministro recebe no sino. As regras valem no
 * banco (supabase/migrations/20261126170000_igreja_edita_ministros.sql).
 *   * /minha-igreja/ministros e /minha-igreja/ministros/:pessoaId: a lista à esquerda e o ministro à direita;
 *   * /minha-igreja/ministros/quem-muda: o quadro "quem muda o quê";
 *   * /minha-igreja/ministros/quem-edita: o acesso do secretário (só quem preside).
 */
export function MinistrosEditaveis({
  igrejaId,
  papel,
  rota,
  pedidos,
  telefones = new Map(),
  aoMudar,
}: {
  igrejaId: string
  papel: PapelNaIgreja
  /** o que vem depois de /minha-igreja/ministros/ (vazio, o id do ministro, quem-muda ou quem-edita) */
  rota: string
  /** os pedidos de correção que quem preside fez pelos ministros (e as respostas) */
  pedidos: PedidoCorrecao[]
  /** o telefone de cada ministro (quem preside vê; vai no "Como está" do pedido de correção) */
  telefones?: ReadonlyMap<string, string | null>
  /** feita uma mudança ou mandado um pedido: a Minha igreja busca de novo os ministros e os pedidos */
  aoMudar?: () => void
}) {
  if (rota === 'quem-muda') return <QuemMudaOQue />
  if (rota === 'quem-edita') return papel === 'preside' ? <QuemEditaAIgreja igrejaId={igrejaId} /> : <QuemMudaOQue />
  return (
    <MestreDetalhe igrejaId={igrejaId} papel={papel} pessoaId={rota || null} pedidos={pedidos} telefones={telefones} aoMudar={aoMudar} />
  )
}

const BASE = '/minha-igreja/ministros'

function MestreDetalhe({
  igrejaId,
  papel,
  pessoaId,
  pedidos,
  telefones,
  aoMudar,
}: {
  igrejaId: string
  papel: PapelNaIgreja
  pessoaId: string | null
  pedidos: PedidoCorrecao[]
  telefones: ReadonlyMap<string, string | null>
  aoMudar?: () => void
}) {
  const [carga, recarregar] = useCarregar(async () => {
    const [ministros, titulos, pontos] = await Promise.all([ministrosParaEditar(igrejaId), listarTitulos(), pontosParaEditar(igrejaId)])
    if (ministros.erro !== null) return ministros
    return ok({
      ministros: ministros.dados,
      titulos: titulos.erro === null ? titulos.dados : ([] as Titulo[]),
      pontos: pontos.erro === null ? pontos.dados : ([] as PontoDeEncontro[]),
    })
  })
  const [retorno, setRetorno] = useState<{ sucesso?: string; erro?: string }>({})
  const concluir = (r: { erro: string | null }, sucesso: string) => {
    setRetorno(r.erro !== null ? { erro: r.erro } : { sucesso })
    if (r.erro === null) {
      recarregar()
      aoMudar?.()
    }
  }

  return (
    <MostrarCarga carga={carga} recarregar={recarregar}>
      {({ ministros, titulos, pontos }) => {
        const escolhido = ministros.find((m) => m.pessoa_id === pessoaId) ?? null
        return (
          <div className={escolhido ? 'mestre-detalhe com-escolhido' : 'mestre-detalhe'}>
            <nav className="bloco mestre-lista" aria-label="Os ministros da igreja">
              <span className="rotulo-caixa-alta">Os ministros da igreja</span>
              <ul>
                {ministros.map((m) => (
                  <li key={m.pessoa_id}>
                    <Link
                      to={`${BASE}/${m.pessoa_id}`}
                      className={m.pessoa_id === pessoaId ? 'mestre-item ativo' : 'mestre-item'}
                      aria-current={m.pessoa_id === pessoaId ? 'page' : undefined}
                    >
                      <span className="iniciais-redondas" aria-hidden="true">
                        {iniciaisDe(m.nome)}
                      </span>
                      <span className="mestre-item-texto">
                        <strong>{m.nome}</strong>
                        <span className={m.titulo_suspenso ? 'detalhe texto-atencao' : 'detalhe'}>{resumoDoMinistro(m)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="mestre-links">
                <Link to={`${BASE}/quem-muda`} className="link-com-icone">
                  <Icone nome="olho" tamanho={16} /> Quem muda o quê
                </Link>
                {papel === 'preside' && (
                  <Link to={`${BASE}/quem-edita`} className="link-com-icone">
                    <Icone nome="chave" tamanho={16} /> Quem edita
                  </Link>
                )}
              </div>
            </nav>
            <div className="mestre-painel">
              <Mensagem sucesso={retorno.sucesso} erro={retorno.erro} />
              {escolhido ? (
                <FichaParaEditar
                  key={escolhido.pessoa_id}
                  m={escolhido}
                  papel={papel}
                  titulos={titulos}
                  pontos={pontos}
                  concluir={concluir}
                  telefone={telefones.get(escolhido.pessoa_id) ?? ''}
                />
              ) : (
                <>
                  <section className="bloco mestre-vazio so-computador">
                    <Icone nome="ministros" tamanho={28} />
                    <p>Escolha um ministro na lista para mudar o título, a consagração, a função ou o ponto onde serve.</p>
                  </section>
                  {papel === 'preside' && (
                    <section className="bloco" aria-labelledby="titulo-pedidos-ministros">
                      <h2 id="titulo-pedidos-ministros">Os pedidos de correção dos ministros</h2>
                      <ListaDePedidos
                        pedidos={pedidos.filter((p) => p.pessoa_id !== null)}
                        nomes={new Map(ministros.map((m) => [m.pessoa_id, m.nome]))}
                      />
                    </section>
                  )}
                </>
              )}
            </div>
          </div>
        )
      }}
    </MostrarCarga>
  )
}

type Modo = 'titulo' | 'suspender' | 'devolver' | 'funcao' | 'saiu' | 'pedir'

function FichaParaEditar({
  m,
  papel,
  titulos,
  pontos,
  concluir,
  telefone,
}: {
  m: MinistroParaEditar
  papel: PapelNaIgreja
  titulos: Titulo[]
  pontos: PontoDeEncontro[]
  concluir: (r: { erro: string | null }, sucesso: string) => void
  telefone: string
}) {
  const navigate = useNavigate()
  const { estado } = useSessao()
  const eu = estado.situacao === 'logado' && estado.conta?.tipo === 'ok' ? estado.conta.conta.pessoaId : ''
  const [modo, setModo] = useState<Modo>('titulo')
  const [titulo, setTitulo] = useState(m.titulo_id ?? '')
  const [desde, setDesde] = useState(m.titulo_desde ?? '')
  const [texto, setTexto] = useState('')
  const [funcao, setFuncao] = useState(m.funcao ?? '')
  const [ponto, setPonto] = useState(m.filial_id ?? '')
  const [data, setData] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, umaVez] = useUmaVez()
  const primeiro = m.nome.split(' ')[0]
  // Os dados novos chegam depois de cada mudança (a lista busca de novo): os campos passam a mostrar o que ficou
  // gravado, sem fechar o que estiver aberto (antes a ficha era remontada e o "Pedir correção" aberto logo depois de
  // salvar o título sumia quando a busca terminava).
  const [visto, setVisto] = useState(m)
  if (visto !== m) {
    setVisto(m)
    setTitulo(m.titulo_id ?? '')
    setDesde(m.titulo_desde ?? '')
    setFuncao(m.funcao ?? '')
    setPonto(m.filial_id ?? '')
    setTexto('')
    setData('')
  }

  const trocarModo = (novo: Modo) => {
    setModo(novo)
    setTexto('')
    setErro(null)
  }

  async function salvarTitulo() {
    const mudouTitulo = titulo !== (m.titulo_id ?? '')
    const mudouData = desde !== (m.titulo_desde ?? '')
    if (!mudouTitulo && !mudouData) {
      setErro('Nada mudou: escolha o título novo ou a data da consagração.')
      return
    }
    if (!titulo) {
      setErro('Escolha o título.')
      return
    }
    const r = mudouTitulo ? await igrejaMudarTitulo(m.pessoa_id, titulo, desde, texto) : await igrejaMudarConsagracao(m.pessoa_id, desde)
    setErro(r.erro)
    concluir(
      r,
      mudouTitulo ? `${m.nome}: título mudado. Ele recebe no sino.` : `${m.nome}: data da consagração mudada. Ele recebe no sino.`,
    )
  }

  async function confirmar() {
    const acoes: Record<Exclude<Modo, 'titulo' | 'pedir'>, [() => ReturnType<typeof igrejaSuspenderTitulo>, string]> = {
      suspender: [() => igrejaSuspenderTitulo(m.pessoa_id, texto), `${m.nome}: título suspenso. Ele recebe no sino, sem o motivo.`],
      devolver: [() => igrejaDevolverTitulo(m.pessoa_id, texto), `${m.nome}: título devolvido. Ele recebe no sino.`],
      funcao: [() => igrejaMudarFuncao(m.pessoa_id, funcao, ponto), `${m.nome}: função mudada. Ele recebe no sino.`],
      saiu: [
        () => igrejaDesvincular(m.pessoa_id, data, texto),
        `${m.nome} saiu da igreja. Ele recebe no sino o pedido de informar a igreja nova.`,
      ],
    }
    if (modo === 'titulo' || modo === 'pedir') return
    const [chamar, sucesso] = acoes[modo]
    const r = await chamar()
    setErro(r.erro)
    concluir(r, sucesso)
    if (r.erro !== null) return
    if (modo === 'saiu') navigate(BASE)
    else setModo('titulo')
  }

  const situacao = `Ministro associado nº ${numeroDoRegistro(m.numero_registro)} · ${m.em_dia ? 'em dia' : 'em atraso'}`
  const valeNaHora =
    papel === 'preside'
      ? 'você preside a igreja dele. Sem documento e sem esperar a secretaria do COMEP.'
      : 'você tem o acesso de secretário da igreja. Sem documento e sem esperar a secretaria do COMEP.'

  return (
    <section className="bloco ficha-editar" aria-labelledby="titulo-ficha-editar">
      {/* celular: o nome com a seta para a lista e, no título, Cancelar e Salvar no alto */}
      <div className="so-celular conferir-topo-celular">
        <div className="titulo-com-voltar">
          <Link to={BASE} className="voltar-celular" aria-label="Voltar à lista dos ministros">
            <Icone nome="voltar" tamanho={24} traco={2.4} />
          </Link>
          <h2 className="titulo-celular">{m.nome}</h2>
        </div>
        {m.pode_editar && modo === 'titulo' && (
          <div className="conferir-botoes-celular">
            <Link to={BASE} className="botao botao-secundario">
              Cancelar
            </Link>
            <button type="submit" form="form-titulo-ministro" className="botao" disabled={enviando}>
              Salvar
            </button>
          </div>
        )}
      </div>
      <div className="ficha-editar-topo so-computador">
        <span className="iniciais-redondas iniciais-grandes" aria-hidden="true">
          {iniciaisDe(m.nome)}
        </span>
        <span className="mestre-item-texto">
          <h2 id="titulo-ficha-editar">{m.nome}</h2>
          <span className="detalhe">{situacao}</span>
        </span>
        {m.pode_editar && <span className="etiqueta-cinza">Editando</span>}
      </div>
      {!m.pode_editar ? (
        <p className="detalhe">
          {m.voce
            ? 'Os seus próprios dados você não muda por aqui: peça a correção em Meu perfil › Correções.'
            : 'Quem preside a igreja não tem os dados mudados por aqui: o título dele é pedido por ele mesmo, com o documento, em Meu perfil.'}
        </p>
      ) : modo === 'titulo' ? (
        <form
          id="form-titulo-ministro"
          className="form-ficha-editar"
          aria-label={`O título ministerial de ${m.nome}`}
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            void umaVez(salvarTitulo)
          }}
        >
          <span className="rotulo-caixa-alta">O título ministerial</span>
          <div className="titulo-hoje-novo">
            <label className="como-campo">
              <span className="rotulo-caixa-alta">
                <span className="so-computador">Hoje</span>
                <span className="so-celular">Como está</span>
              </span>
              <input value={m.titulo_suspenso ? `${m.titulo ?? 'Sem título'} (suspenso)` : (m.titulo ?? 'Sem título')} disabled />
            </label>
            <span className="como-seta" aria-hidden="true">
              <Icone nome="seta" tamanho={18} traco={2.6} />
            </span>
            <label className="como-campo como-campo-novo">
              <span>
                <span className="so-computador">Novo título</span>
                <span className="so-celular rotulo-caixa-alta">Como deve ficar</span>
              </span>
              <select value={titulo} onChange={(e) => setTitulo(e.target.value)}>
                <option value="">— Escolha o título —</option>
                {titulos.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nome}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Data da consagração</span>
              <input type="date" max={hojeIso()} value={desde} onChange={(e) => setDesde(e.target.value)} />
            </label>
          </div>
          <label className="so-computador">
            Observação (só a secretaria do COMEP vê)
            <input
              maxLength={500}
              placeholder="Ex.: consagrado no culto de domingo, na sede."
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
            />
          </label>
          <p className="nota-verde">
            <Icone nome="check" tamanho={18} traco={2.6} />
            <span>
              <strong>Vale na hora:</strong> {valeNaHora}
              <span className="so-computador"> Fica no histórico com o seu nome, a credencial digital passa a mostrar o título novo e ele recebe no sino.</span>
              <span className="so-celular"> Ele recebe no sino.</span>
            </span>
          </p>
          <Mensagem erro={erro} />
          <div className="ficha-editar-acoes">
            {m.titulo_suspenso ? (
              <button type="button" className="botao botao-secundario" onClick={() => trocarModo('devolver')}>
                Devolver o título
              </button>
            ) : (
              <button type="button" className="botao botao-secundario" disabled={!m.titulo_id} onClick={() => trocarModo('suspender')}>
                Suspender o título
              </button>
            )}
            <button type="button" className="botao botao-secundario so-computador" onClick={() => trocarModo('funcao')}>
              Mudar a função
            </button>
            <button type="button" className="botao botao-secundario so-computador" onClick={() => trocarModo('saiu')}>
              Saiu da igreja
            </button>
            <button type="submit" className="botao ficha-editar-salvar so-computador" disabled={enviando}>
              Salvar o título
            </button>
          </div>
          <div className="ficha-editar-mais so-celular">
            <button type="button" className="botao botao-secundario" onClick={() => trocarModo('funcao')}>
              Mudar a função
            </button>
            <button type="button" className="botao botao-secundario" onClick={() => trocarModo('saiu')}>
              Saiu da igreja
            </button>
          </div>
          {papel === 'preside' && (
            <button type="button" className="botao-link" onClick={() => trocarModo('pedir')}>
              Pedir correção do nome, do telefone ou do e-mail de {primeiro}
            </button>
          )}
        </form>
      ) : modo === 'pedir' ? (
        <div className="form-ficha-editar">
          <span className="rotulo-caixa-alta">Pedir a correção à secretaria do COMEP</span>
          <FormCorrecao
            pessoaId={m.pessoa_id}
            minhaPessoaId={eu}
            doMinistro
            rotulo={`Pedir correção no cadastro de ${m.nome}`}
            dados={[
              { campo: 'nome', atual: m.nome },
              { campo: 'telefone', atual: telefone },
              { campo: 'email', atual: '' },
            ]}
            titulos={[]}
            igrejas={[]}
            aoCancelar={() => trocarModo('titulo')}
            aoConcluir={(r, sucesso) => {
              concluir(r, sucesso)
              if (r.erro === null) trocarModo('titulo')
            }}
          />
        </div>
      ) : (
        <form
          className="form-ficha-editar"
          aria-label={TITULO_DO_MODO[modo]}
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            void umaVez(confirmar)
          }}
        >
          <span className="rotulo-caixa-alta">{TITULO_DO_MODO[modo]}</span>
          {modo === 'funcao' && (
            <>
              <label>
                Função na igreja
                <input maxLength={80} placeholder="Ex.: Dirigente do ponto" value={funcao} onChange={(e) => setFuncao(e.target.value)} />
              </label>
              <label>
                Ponto de encontro onde serve
                <select value={ponto} onChange={(e) => setPonto(e.target.value)}>
                  <option value="">A sede da igreja</option>
                  {pontos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          {modo === 'saiu' && (
            <label>
              Saiu em *
              <input type="date" required max={hojeIso()} value={data} onChange={(e) => setData(e.target.value)} />
            </label>
          )}
          {modo !== 'funcao' && (
            <label>
              {modo === 'suspender' ? 'Motivo da suspensão * (só a secretaria do COMEP vê)' : 'Observação (só a secretaria do COMEP vê)'}
              <input maxLength={500} required={modo === 'suspender'} value={texto} onChange={(e) => setTexto(e.target.value)} />
            </label>
          )}
          <p className="detalhe">{EXPLICACAO_DO_MODO[modo]}</p>
          <Mensagem erro={erro} />
          <div className="acoes acoes-direita">
            <button type="button" className="botao botao-secundario" onClick={() => trocarModo('titulo')}>
              Cancelar
            </button>
            <button
              type="submit"
              className={modo === 'saiu' || modo === 'suspender' ? 'botao botao-perigo-cheio' : 'botao'}
              disabled={enviando}
            >
              {TITULO_DO_MODO[modo]}
            </button>
          </div>
        </form>
      )}
    </section>
  )
}

const TITULO_DO_MODO: Record<'suspender' | 'devolver' | 'funcao' | 'saiu', string> = {
  suspender: 'Suspender o título',
  devolver: 'Devolver o título',
  funcao: 'Mudar a função',
  saiu: 'Saiu da igreja',
}

const EXPLICACAO_DO_MODO: Record<'suspender' | 'devolver' | 'funcao' | 'saiu', string> = {
  suspender:
    'O título continua o mesmo, suspenso: ele vota normalmente, mas não pode ser votado, e a credencial mostra "título suspenso pela igreja". Ele recebe no sino, sem o motivo.',
  devolver: 'O título volta a valer, na hora. Ele recebe no sino.',
  funcao: 'A função e o ponto valem na hora. Ele recebe no sino.',
  saiu: 'O vínculo com a igreja termina nesta data. Ele continua associado e votando, e recebe no sino o pedido de informar a igreja nova em Meu perfil.',
}

// ---------- Quem muda o quê (rodada 36, tela 2) ----------

/** Cada item: o que aparece sempre e, no notebook, o complemento (no celular, os itens viram etiquetas curtas). */
const QUADRO: { titulo: string; sub: string; cor: string; itens: (string | [string, string])[] }[] = [
  {
    titulo: 'A igreja muda direto',
    sub: 'quem preside, ou o secretário com acesso · sem documento · vale na hora',
    cor: 'quadro-verde',
    itens: [
      ['Título ministerial', ': pôr, trocar, suspender e devolver'],
      'Data da consagração',
      'Função na igreja',
      'Ponto de encontro onde serve',
      ['Saiu da igreja', ': desvincular'],
    ],
  },
  {
    titulo: 'Vai à secretaria do COMEP, com o documento',
    sub: 'o pedido sai com o anexo',
    cor: 'quadro-laranja',
    itens: [
      'Nome completo',
      'CPF',
      'Nome da mãe e nome do pai',
      'O título de quem preside (ninguém muda o próprio)',
      'O título pedido pelo próprio ministro',
    ],
  },
  {
    titulo: 'O próprio ministro muda',
    sub: 'em Meu perfil, na hora',
    cor: 'quadro-cinza',
    itens: ['Telefone', 'E-mail', 'Os avisos que recebe', 'A senha e a digital'],
  },
  {
    titulo: 'Só o COMEP decide',
    sub: 'a assembleia ou a secretaria',
    cor: 'quadro-vermelho',
    itens: [
      'Entrar no COMEP e sair dele (assembleia)',
      'A jubilação (assembleia)',
      'O número de associado',
      'A mensalidade',
      'O cargo na diretoria do COMEP',
    ],
  },
]

function QuemMudaOQue() {
  return (
    <>
      <div className="so-celular titulo-com-voltar">
        <Link to={BASE} className="voltar-celular" aria-label="Voltar à lista dos ministros">
          <Icone nome="voltar" tamanho={24} traco={2.4} />
        </Link>
        <h2 className="titulo-celular">Quem muda o quê</h2>
      </div>
      <div className="quadro-quem-muda">
        {QUADRO.map((q) => (
          <section key={q.titulo} className={`bloco quadro-coluna ${q.cor}`} aria-label={q.titulo}>
            <h2>{q.titulo}</h2>
            <p className="detalhe">{q.sub}</p>
            <ul>
              {q.itens.map((i) => {
                const [curto, resto] = typeof i === 'string' ? [i, ''] : i
                return (
                  <li key={curto}>
                    {curto}
                    {resto && <span className="so-computador">{resto}</span>}
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
      <p className="bloco nota-com-icone">
        <Icone nome="olho" tamanho={18} />
        <span>
          Tudo fica no histórico: quem mudou, quando, o antes e o depois.
          <span className="so-computador"> A secretaria do COMEP vê tudo e pode desfazer, com o motivo.</span>
        </span>
      </p>
    </>
  )
}

// ---------- Quem edita (rodada 36, tela 3): só quem preside ----------

function QuemEditaAIgreja({ igrejaId }: { igrejaId: string }) {
  const { estado } = useSessao()
  const conta = estado.situacao === 'logado' && estado.conta?.tipo === 'ok' ? estado.conta.conta : null
  const [carga, recarregar] = useCarregar(() => quemEditaAIgreja(igrejaId))
  const [retorno, setRetorno] = useState<{ sucesso?: string; erro?: string }>({})
  const [abertoNoCelular, setAbertoNoCelular] = useState(false)
  const concluir = (r: { erro: string | null }, sucesso: string) => {
    setRetorno(r.erro !== null ? { erro: r.erro } : { sucesso })
    if (r.erro === null) {
      recarregar()
      setAbertoNoCelular(false)
    }
  }
  return (
    <>
      <div className="so-celular conferir-topo-celular">
        <div className="titulo-com-voltar">
          <Link to={BASE} className="voltar-celular" aria-label="Voltar à lista dos ministros">
            <Icone nome="voltar" tamanho={24} traco={2.4} />
          </Link>
          <h2 className="titulo-celular">Quem edita</h2>
        </div>
        {!abertoNoCelular && (
          <button type="button" className="botao botao-largo" onClick={() => setAbertoNoCelular(true)}>
            + Dar acesso a alguém
          </button>
        )}
      </div>
      <Mensagem sucesso={retorno.sucesso} erro={retorno.erro} />
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {(q) => (
          <div className={abertoNoCelular ? 'quem-edita com-escolhido' : 'quem-edita'}>
            <section className="bloco quem-edita-lista" aria-labelledby="titulo-quem-mexe">
              <h2 id="titulo-quem-mexe" className="so-computador">
                Quem mexe nos dados dos ministros desta igreja
              </h2>
              <ul className="lista-quem-edita">
                <li>
                  <span className="iniciais-redondas" aria-hidden="true">
                    {iniciaisDe(conta?.nome ?? '')}
                  </span>
                  <span className="mestre-item-texto">
                    <strong>{conta?.nome}</strong>
                    <span className="detalhe">Você preside a igreja</span>
                    <span>sempre</span>
                  </span>
                </li>
                {q.acessos.map((a) => (
                  <AcessoDado key={a.id} a={a} concluir={concluir} />
                ))}
              </ul>
              <div className="pode-nao-pode so-computador">
                <div>
                  <span className="rotulo-caixa-alta rotulo-verde">O secretário pode</span>
                  <ul className="lista-pode">
                    <li>O mesmo que você nos dados dos ministros: título, função e desvincular.</li>
                    <li>Ver os ministros da igreja e se estão em dia.</li>
                  </ul>
                </div>
                <div>
                  <span className="rotulo-caixa-alta rotulo-vermelho">Não pode</span>
                  <ul className="lista-nao-pode">
                    <li>Dar acesso a outra pessoa.</li>
                    <li>Mexer nos documentos e na diretoria da igreja.</li>
                    <li>Mudar o próprio título.</li>
                  </ul>
                </div>
              </div>
            </section>
            <DarAcesso igrejaId={igrejaId} q={q} concluir={concluir} aoCancelar={() => setAbertoNoCelular(false)} />
            <p className="detalhe so-celular">
              Ele mexe nos dados dos ministros como você. Não dá acesso a outros nem mexe nos documentos da igreja.
            </p>
          </div>
        )}
      </MostrarCarga>
    </>
  )
}

function AcessoDado({ a, concluir }: { a: QuemEdita['acessos'][number]; concluir: (r: { erro: string | null }, s: string) => void }) {
  const [enviando, umaVez] = useUmaVez()
  return (
    <li>
      <span className="iniciais-redondas" aria-hidden="true">
        {iniciaisDe(a.nome)}
      </span>
      <span className="mestre-item-texto">
        <strong>{a.nome}</strong>
        <span className="detalhe">
          {a.cargo} da igreja · acesso dado por você em {formatarDataDeInstante(a.dado_em)}
        </span>
        <span>
          {a.vale
            ? `até ${formatarData(a.ate)}, o fim do mandato dele na diretoria da igreja`
            : 'parado: a igreja precisa estar regular e ele, associado e em dia'}
        </span>
      </span>
      <button
        type="button"
        className="botao-link"
        disabled={enviando}
        onClick={() => void umaVez(async () => concluir(await retirarAcessoEditor(a.id), `${a.nome} já não muda os dados dos ministros.`))}
      >
        Tirar o acesso
      </button>
    </li>
  )
}

function DarAcesso({
  igrejaId,
  q,
  concluir,
  aoCancelar,
}: {
  igrejaId: string
  q: QuemEdita
  concluir: (r: { erro: string | null }, s: string) => void
  aoCancelar: () => void
}) {
  const [escolhido, setEscolhido] = useState<string | null>(null)
  const [confirmou, setConfirmou] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, umaVez] = useUmaVez()
  const candidato = q.candidatos.find((c) => c.diretoria_id === escolhido) ?? null
  const cheio = q.acessos.length >= q.maximo

  async function dar() {
    if (!candidato) {
      setErro('Escolha quem recebe o acesso, na diretoria da igreja.')
      return
    }
    if (!confirmou) {
      setErro('Confirme o que o estatuto diz sobre o cargo dele.')
      return
    }
    const r = await darAcessoEditor(igrejaId, candidato.diretoria_id, true)
    setErro(r.erro)
    concluir(r, `${candidato.nome} recebeu o acesso: muda os dados dos ministros até ${formatarData(candidato.ate)}.`)
  }

  return (
    <section className="bloco dar-acesso" aria-labelledby="titulo-dar-acesso">
      <h2 id="titulo-dar-acesso">
        <span className="so-computador">Dar acesso a mais alguém</span>
        <span className="so-celular">Quem pode receber</span>
      </h2>
      <ul className="criterios-acesso">
        <li>
          <Icone nome="check" tamanho={14} traco={3} />
          <span>
            <strong>É ministro associado do COMEP</strong>
            <span className="detalhe">e está em dia</span>
          </span>
        </li>
        <li>
          <Icone nome="check" tamanho={14} traco={3} />
          <span>
            <strong>Está na diretoria da igreja</strong>
            <span className="detalhe">na ata que o COMEP conferiu</span>
          </span>
        </li>
        <li>
          <Icone nome="check" tamanho={14} traco={3} />
          <span>
            <strong>O estatuto da igreja põe o cargo dele como responsável pelo cadastro</strong>
            <span className="detalhe">você confirma ao dar o acesso</span>
          </span>
        </li>
      </ul>
      {cheio ? (
        <p className="detalhe">Já são {q.maximo} com acesso, o máximo. Para dar a outro, tire o acesso de um deles.</p>
      ) : (
        <form
          className="form-dar-acesso"
          aria-label="Dar o acesso"
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            void umaVez(dar)
          }}
        >
          <span className="rotulo-caixa-alta">Da diretoria da igreja</span>
          {q.candidatos.length === 0 ? (
            <p className="vazio">A diretoria da ata que vale hoje não tem outra pessoa além de você.</p>
          ) : (
            <div className="candidatos" role="radiogroup" aria-label="Quem recebe o acesso">
              {q.candidatos.map((c) => (
                <button
                  key={c.diretoria_id}
                  type="button"
                  role="radio"
                  aria-checked={escolhido === c.diretoria_id}
                  disabled={!c.pode}
                  className={escolhido === c.diretoria_id ? 'candidato escolhido' : 'candidato'}
                  onClick={() => {
                    setEscolhido(c.diretoria_id)
                    setConfirmou(false)
                    setErro(null)
                  }}
                >
                  <span className="mestre-item-texto">
                    <strong>{c.nome}</strong>
                    <span className={c.pode ? 'detalhe' : 'detalhe texto-erro'}>
                      {c.pode ? `${c.cargo} da igreja` : c.motivo ? MOTIVO_SEM_ACESSO[c.motivo] : 'não pode receber'}
                    </span>
                  </span>
                  <Icone nome={c.pode ? (escolhido === c.diretoria_id ? 'check' : 'mais') : 'x'} tamanho={16} traco={2.6} />
                </button>
              ))}
            </div>
          )}
          {candidato && (
            <label className="caixa-confira">
              <input type="checkbox" checked={confirmou} onChange={(e) => setConfirmou(e.target.checked)} />
              Confirmo que o estatuto da igreja põe o cargo de {candidato.cargo.toLocaleLowerCase('pt-BR')} como responsável pelo cadastro.
            </label>
          )}
          <Mensagem erro={erro} />
          <div className="acoes acoes-direita">
            <button type="button" className="botao botao-secundario so-celular" onClick={aoCancelar}>
              Cancelar
            </button>
            {/* sem ninguém na diretoria para escolher, o botão só levaria a um aviso sem saída */}
            {q.candidatos.length > 0 && (
              <button type="submit" className="botao" disabled={enviando}>
                Dar o acesso
              </button>
            )}
          </div>
        </form>
      )}
    </section>
  )
}
