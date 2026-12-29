import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { Aviso, Carregando, Mensagem, MensagemNoCartao, MostrarCarga } from '../../componentes/Basicos'
import { Icone, Ladrilho, type NomeIcone } from '../../componentes/Icone'
import { ListaDeParecidos } from '../../componentes/Parecidos'
import type { Parecido } from '../../dados/associados'
import { listarIgrejas, type Igreja } from '../../dados/cadastros'
import { buscarFimDaCargaInicial, buscarPrazoLigarIgreja } from '../../dados/cargaInicial'
import { ok, type Resultado } from '../../dados/cliente'
import { lerIdentidade, type IdentidadeGravada } from '../../dados/credencial'
import { igrejaALigarDe, type MinistroALigar } from '../../dados/ministrosALigar'
import { CaixaDeNota, CartaoDaNota } from '../../componentes/NotasDaSecretaria'
import { escreverNota, notaQueVale, notasDaPessoa, type NotaDaSecretaria } from '../../dados/notasDaSecretaria'
import {
  aprovarNaCargaInicial,
  aprovarPedido,
  buscarPedido,
  conferirItemPedido,
  encaminharParaAssembleia,
  ITENS_DO_PEDIDO,
  linkDoArquivo,
  listarPedidos,
  pegarPedido,
  pegarProximoPedido,
  procurarParecidosDoPedido,
  proximoNumeroRegistro,
  quemConfere,
  recusarPedido,
  tirarMarcaDePresidente,
  voltarItemDoPedido,
  type ItemPedido,
  type Pedido,
  type SituacaoPedido,
} from '../../dados/pedidos'
import { useSessao } from '../../estado/contexto'
import { useCarregar } from '../../estado/useCarregar'
import { useUmaVez } from '../../estado/useUmaVez'
import { aprovadoNaCargaInicial, cargaInicialAberta } from '../../utilitarios/cargaInicial'
import {
  contemTexto,
  diaIsoDeInstante,
  diaMes,
  formatarCnpj,
  formatarData,
  formatarDataDeInstante,
  hojeIso,
  horaCurta,
  iniciaisDe,
  numeroDoRegistro,
} from '../../utilitarios/formatos'
import { mesmaIgreja } from '../../utilitarios/nomeDeIgreja'
import { mandadoEm, type PassoDoPedido } from '../../utilitarios/passosDoPedido'
import { semEnterSegurado } from '../../utilitarios/teclado'
import { PassosEmTrilho } from '../pedido/PassosDoPedido'

// Ministros e inscrições › Pedidos de associação (rodada 38, `inscricoes-ao-vivo`, 13.11, aprovada em 27/11/2026).
// Na reunião de 03/12, duas pessoas conferem ao mesmo tempo (a secretária do Conselho e o presidente) os pedidos que
// chegam dos celulares:
//   1. a fila ao vivo: os números do dia e "Pegar o próximo", que abre o pedido mais antigo que ninguém está
//      conferindo; quem está com um pedido aparece na fila, e o outro não abre o mesmo (o banco garante);
//   2. conferir e aprovar numa tela só: os dados, a foto, o documento do título e a igreja; "Aprovar como associado"
//      aprova tudo de uma vez, como associado anterior ao sistema (Art. 7º, a); item ruim, "Voltar este item";
//   3. a igreja que não está no sistema: aprova com a igreja escrita (ele fica "em regularização", a regra de 27/11) ou
//      liga a uma que já está no sistema;
//   4. aprovado: o número, o recado (ele vê) e a anotação interna (só a secretaria e a presidência);
//   5. depois de 10/12 (o fim da carga inicial): o caminho do estatuto, com a assembleia.

/** `noCartao`: o erro aparece no cartão do botão tocado, e não no alto da página */
type Retorno = { sucesso?: string; erro?: string; noCartao?: boolean }
/** Mostra o resultado da ação e, dando certo, busca de novo; devolve se deu certo. */
type Concluir = (r: { erro: string | null }, sucesso: string, noCartao?: boolean) => boolean

const SEGUNDOS_PARA_ATUALIZAR = 15
const RECADO_DE_BOAS_VINDAS = 'Seja bem-vindo ao COMEP!'

const primeiroNome = (nome: string | null | undefined) => nome?.trim().split(/\s+/)[0] ?? ''

/** "10/12" de "2026-12-10" */
const diaMesCurto = (data: string) => formatarData(data).slice(0, 5)

/** O que a secretaria já aprovou (a frente da Igreja usa a mesma barra na conferência da igreja). */
export function ProgressoConferencia({ feitos, total }: { feitos: number; total: number }) {
  return (
    <span className={feitos === total ? 'progresso-conferencia completo' : 'progresso-conferencia'}>
      <span>
        {feitos} de {total} conferidos
      </span>
      <span className="progresso-conferencia-barra" aria-hidden="true">
        <span style={{ width: `${Math.round((feitos * 100) / total)}%` }} />
      </span>
    </span>
  )
}

function useMinhaPessoa(): string | null {
  const { estado } = useSessao()
  return estado.situacao === 'logado' && estado.conta?.tipo === 'ok' ? estado.conta.conta.pessoaId : null
}

// ---------------------------------------------------------------------------------------------------------------
// 1. A fila ao vivo
// ---------------------------------------------------------------------------------------------------------------

type EstadoNaFila = 'voce' | 'outro' | 'livre' | 'voltou' | 'documento' | 'ago' | 'aprovado' | 'recusado' | 'desistiu'

const VISUAL_DO_ESTADO: Record<EstadoNaFila, { classe: string; icone: NomeIcone }> = {
  voce: { classe: 'estado-fila estado-fila-marca', icone: 'perfil' },
  outro: { classe: 'estado-fila area-assembleias', icone: 'cadeado' },
  livre: { classe: 'estado-fila estado-fila-suave', icone: 'relogio' },
  voltou: { classe: 'estado-fila area-pessoas', icone: 'alerta' },
  documento: { classe: 'estado-fila area-pessoas', icone: 'alerta' },
  ago: { classe: 'estado-fila area-eventos', icone: 'relogio' },
  aprovado: { classe: 'estado-fila area-financas', icone: 'check' },
  recusado: { classe: 'estado-fila area-pessoas', icone: 'x' },
  desistiu: { classe: 'estado-fila estado-fila-suave', icone: 'x' },
}

type Situacao = { estado: EstadoNaFila; texto: string; curto: string }

/** Onde o pedido está na fila: com quem, esperando, voltou um item ou aprovado (com o número e quem aprovou). */
function situacaoNaFila(p: Pedido, eu: string | null, agora: Date): Situacao {
  const igual = (estado: EstadoNaFila, texto: string): Situacao => ({ estado, texto, curto: texto })
  switch (p.situacao) {
    case 'enviado': {
      const dono = quemConfere(p, agora)
      if (dono && dono === eu) return igual('voce', 'com você')
      if (dono) return igual('outro', `com ${primeiroNome(p.conferindo?.nome) || 'outra pessoa'}`)
      return igual('livre', 'esperando')
    }
    case 'pendencia':
      return p.comprovante_caminho ? { estado: 'voltou', texto: 'voltou um item', curto: 'voltou' } : igual('documento', 'falta o documento')
    case 'aguardando_assembleia':
      return igual('ago', 'esperando a AGO')
    case 'aprovado': {
      const numero = p.associado ? `nº ${numeroDoRegistro(p.associado.numero_registro)}` : 'aprovado'
      const quem = aprovadoNaCargaInicial(p) ? primeiroNome(p.aceite_diretor?.nome) : ''
      return { estado: 'aprovado', texto: quem ? `${numero} · ${quem}` : numero, curto: numero }
    }
    case 'recusado':
      return igual('recusado', 'recusado')
    case 'desistiu':
      return igual('desistiu', 'desistiu')
  }
}

function SeloDaFila({ situacao, curto = false }: { situacao: Situacao; curto?: boolean }) {
  const v = VISUAL_DO_ESTADO[situacao.estado]
  return (
    <span className={v.classe}>
      <Icone nome={v.icone} tamanho={14} traco={2.4} />
      {curto ? situacao.curto : situacao.texto}
    </span>
  )
}

type Filtro = 'todos' | 'esperando' | 'voltou' | 'aprovados'

const FILTROS: readonly { chave: Filtro; nome: string }[] = [
  { chave: 'todos', nome: 'Todos' },
  { chave: 'esperando', nome: 'Esperando' },
  { chave: 'voltou', nome: 'Voltou' },
  { chave: 'aprovados', nome: 'Aprovados' },
]

const ORDEM_NA_FILA: Record<SituacaoPedido, number> = {
  enviado: 0,
  pendencia: 1,
  aguardando_assembleia: 2,
  aprovado: 3,
  recusado: 4,
  desistiu: 4,
}

const encerrado = (p: Pedido) => ORDEM_NA_FILA[p.situacao] >= 3

/** Os que esperam, na ordem de chegada; depois os que voltaram e os da AGO; os decididos, do mais novo ao mais antigo. */
function naOrdemDaFila(a: Pedido, b: Pedido): number {
  const grupo = ORDEM_NA_FILA[a.situacao] - ORDEM_NA_FILA[b.situacao]
  if (grupo !== 0) return grupo
  if (encerrado(a)) return (b.decisao_em ?? '').localeCompare(a.decisao_em ?? '')
  return (a.enviado_em ?? a.criado_em).localeCompare(b.enviado_em ?? b.criado_em)
}

const doDia = (instante: string | null, hoje: string) => Boolean(instante) && diaIsoDeInstante(instante as string) === hoje

/** O filtro: "Todos" são os abertos e os decididos hoje; com a busca, todos os pedidos, de qualquer dia. */
function passaNoFiltro(p: Pedido, filtro: Filtro, hoje: string, buscando: boolean): boolean {
  if (filtro === 'esperando') return p.situacao === 'enviado'
  if (filtro === 'voltou') return p.situacao === 'pendencia'
  if (filtro === 'aprovados') return p.situacao === 'aprovado'
  return buscando || !encerrado(p) || doDia(p.decisao_em, hoje)
}

const achaNaBusca = (p: Pedido, busca: string) => !busca.trim() || contemTexto(p.pessoa?.nome, busca) || contemTexto(p.igreja?.nome ?? p.igreja_informada, busca)

/** Quando chegou: a hora, se foi hoje; senão, o dia e o mês. */
const chegou = (p: Pedido, hoje: string) => {
  const quando = p.enviado_em ?? p.criado_em
  return doDia(quando, hoje) ? horaCurta(quando) : diaMes(quando)
}

/** A fila atualiza sozinha (a cada 15 segundos, com a tela à vista); uma falha mantém o que já estava na tela. */
function useFilaAoVivo() {
  const [fila, setFila] = useState<{ pedidos: Pedido[]; proximo: number | null; em: Date } | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [versao, setVersao] = useState(0)

  useEffect(() => {
    let ativo = true
    void Promise.all([listarPedidos(), proximoNumeroRegistro()]).then(([pedidos, proximo]) => {
      if (!ativo) return
      if (pedidos.erro !== null) {
        setErro(pedidos.erro)
        return
      }
      setErro(null)
      setFila({ pedidos: pedidos.dados, proximo: proximo.erro === null ? proximo.dados : null, em: new Date() })
    })
    return () => {
      ativo = false
    }
  }, [versao])

  useEffect(() => {
    const relogio = window.setInterval(() => {
      if (document.visibilityState === 'visible') setVersao((v) => v + 1)
    }, SEGUNDOS_PARA_ATUALIZAR * 1000)
    return () => window.clearInterval(relogio)
  }, [])

  const atualizar = useCallback(() => setVersao((v) => v + 1), [])
  return { fila, erro, atualizar }
}

/** "Pegar o próximo": abre o pedido mais antigo que ninguém está conferindo. */
function usePegarOProximo(aoFaltar: (r: Retorno) => void) {
  const navigate = useNavigate()
  const [enviando, umaVez] = useUmaVez()
  const pegar = () =>
    umaVez(async () => {
      const r = await pegarProximoPedido()
      if (r.erro !== null) aoFaltar({ erro: r.erro })
      else if (!r.dados) aoFaltar({ sucesso: 'Nenhum pedido esperando agora.' })
      else navigate(`/inscricoes/${r.dados}`)
    })
  return [enviando, pegar] as const
}

/** /inscricoes — os pedidos de hoje, ao vivo. */
export function ListaInscricoes() {
  const eu = useMinhaPessoa()
  const { fila, erro, atualizar } = useFilaAoVivo()
  const [busca, setBusca] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [retorno, setRetorno] = useState<Retorno>({})
  const [enviando, pegarOProximo] = usePegarOProximo((r) => {
    setRetorno(r)
    atualizar()
  })
  const hoje = hojeIso()
  const numeros = fila && <NumerosDaFila pedidos={fila.pedidos} hoje={hoje} />
  const visiveis = fila
    ? fila.pedidos.filter((p) => passaNoFiltro(p, filtro, hoje, busca.trim() !== '') && achaNaBusca(p, busca)).sort(naOrdemDaFila)
    : []

  return (
    <div className="tela-nova fila-pedidos">
      <div className="cabecalho-funcao so-computador">
        <div className="cabecalho-funcao-texto">
          <span className="cabecalho-funcao-modulo">Ministros e inscrições › Pedidos de associação</span>
          <h1>Os pedidos de hoje</h1>
        </div>
        {numeros}
      </div>
      <div className="titulo-com-voltar so-celular">
        <Link to="/painel" className="voltar-celular" aria-label="Voltar para o Início">
          <Icone nome="voltar" tamanho={24} traco={2.4} />
        </Link>
        <h1>Pedidos de hoje</h1>
      </div>
      <div className="so-celular">{numeros}</div>

      <div className="fila-ferramentas">
        <label className="campo-busca so-computador">
          <Icone nome="busca" tamanho={18} />
          <span className="somente-leitor">Buscar</span>
          <input type="search" placeholder="Buscar pelo nome ou pela igreja" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
        <div className="segmentado so-computador" role="group" aria-label="Mostrar">
          {FILTROS.map((f) => (
            <button key={f.chave} type="button" aria-pressed={filtro === f.chave} onClick={() => setFiltro(f.chave)}>
              {f.nome}
            </button>
          ))}
        </div>
        <button type="button" className="botao botao-cheio fila-pegar" disabled={enviando} onClick={() => void pegarOProximo()}>
          <Icone nome="inscricoes" tamanho={18} />
          <span className="so-computador">Pegar o próximo</span>
          <span className="so-celular">Pegar o próximo pedido</span>
        </button>
      </div>
      <Mensagem sucesso={retorno.sucesso} erro={retorno.erro} />

      {!fila && !erro && <Carregando />}
      {!fila && erro && (
        <Aviso titulo="Não foi possível abrir a fila">
          <p>{erro}</p>
          <button type="button" className="botao" onClick={atualizar}>
            Tentar de novo
          </button>
        </Aviso>
      )}
      {fila && (
        <div className="fila-colunas">
          <TabelaDaFila pedidos={visiveis} eu={eu} agora={fila.em} hoje={hoje} semAtualizar={erro !== null} />
          <div className="fila-lado so-computador">
            <section className="bloco" aria-labelledby="titulo-dois-conferem">
              <h2 id="titulo-dois-conferem">Para os dois não pegarem o mesmo</h2>
              <ul className="linhas-com-icone">
                <li>
                  <Icone nome="inscricoes" tamanho={18} />
                  <span>
                    <strong>"Pegar o próximo"</strong> abre o pedido mais antigo que ninguém está conferindo.
                  </span>
                </li>
                <li>
                  <Icone nome="cadeado" tamanho={18} />
                  <span>
                    Quem está com um pedido aparece na fila (<strong>com</strong> e o nome); o outro não consegue abrir o mesmo.
                  </span>
                </li>
                <li>
                  <Icone nome="relogio" tamanho={18} />
                  <span>Largou o pedido sem decidir? Em 10 minutos ele volta para a fila.</span>
                </li>
              </ul>
            </section>
            <p className="pedido-nota-com-icone">
              <Icone nome="check" tamanho={17} />
              <span>
                O número sai na hora da aprovação, na ordem
                {fila.proximo !== null ? `: o próximo aprovado é o nº ${numeroDoRegistro(fila.proximo)}.` : ' das aprovações.'}
              </span>
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

function NumerosDaFila({ pedidos, hoje }: { pedidos: Pedido[]; hoje: string }) {
  const itens: { rotulo: string; valor: number; area?: string }[] = [
    { rotulo: 'Chegaram hoje', valor: pedidos.filter((p) => doDia(p.enviado_em, hoje)).length },
    { rotulo: 'Esperando', valor: pedidos.filter((p) => p.situacao === 'enviado').length, area: 'eventos' },
    { rotulo: 'Voltou um item', valor: pedidos.filter((p) => p.situacao === 'pendencia').length, area: 'pessoas' },
    { rotulo: 'Aprovados', valor: pedidos.filter((p) => p.situacao === 'aprovado' && doDia(p.decisao_em, hoje)).length, area: 'financas' },
  ]
  return (
    <dl className="numeros-fila" aria-label="Os números de hoje">
      {itens.map((i) => (
        <div key={i.rotulo}>
          <dt>{i.rotulo}</dt>
          <dd className={i.area ? `area-${i.area}` : undefined}>{i.valor}</dd>
        </div>
      ))}
    </dl>
  )
}

function TabelaDaFila({
  pedidos,
  eu,
  agora,
  hoje,
  semAtualizar,
}: {
  pedidos: Pedido[]
  eu: string | null
  agora: Date
  hoje: string
  semAtualizar: boolean
}) {
  return (
    <section className="tabela-fila" aria-labelledby="titulo-fila">
      <div className="tabela-fila-titulo so-celular">
        <h2 id="titulo-fila">A fila, ao vivo</h2>
        <span>{semAtualizar ? 'não atualizou agora; tento de novo' : 'atualiza sozinha'}</span>
      </div>
      <div className="tabela-fila-cabecalho so-computador" aria-hidden="true">
        <span>Quem pediu</span>
        <span>A igreja que escreveu</span>
        <span>Chegou</span>
        <span>Situação</span>
      </div>
      {pedidos.length === 0 ? (
        <p className="vazio">Nenhum pedido aqui.</p>
      ) : (
        <ul aria-label="Pedidos">
          {pedidos.map((p) => {
            const nome = p.pessoa?.nome ?? 'Candidato'
            const igreja = p.igreja?.nome ?? p.igreja_informada ?? 'Igreja não informada'
            const situacao = situacaoNaFila(p, eu, agora)
            return (
              <li key={p.id}>
                <Link to={`/inscricoes/${p.id}`} className="linha-fila">
                  <span className="avatar-ministro" aria-hidden="true">
                    {iniciaisDe(nome)}
                  </span>
                  <span className="linha-fila-nome">
                    <strong>{nome}</strong>
                    <span className="so-computador">{p.titulo?.nome ?? ''}</span>
                    <span className="so-celular">
                      {igreja} · {chegou(p, hoje)}
                    </span>
                  </span>
                  <span className="linha-fila-igreja so-computador">{igreja}</span>
                  <span className="linha-fila-hora so-computador">{chegou(p, hoje)}</span>
                  <span className="linha-fila-situacao">
                    <span className="so-computador">
                      <SeloDaFila situacao={situacao} />
                    </span>
                    <span className="so-celular">
                      <SeloDaFila situacao={situacao} curto />
                    </span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

// ---------------------------------------------------------------------------------------------------------------
// 2 a 5. O pedido: conferir, a igreja, aprovado e depois de 10/12
// ---------------------------------------------------------------------------------------------------------------

/** /inscricoes/:id */
export function DetalheInscricao() {
  const { id } = useParams()
  return <Detalhe key={id} id={id ?? ''} />
}

/** A igreja escolhida na tela "A igreja que não está no sistema" (vale até a aprovação). */
type EscolhaIgreja = { tipo: 'escrita' } | { tipo: 'sistema'; igreja: Igreja }

type Dados = {
  pedido: Pedido | null
  igrejas: Igreja[]
  fimDaCarga: string | null
  prazo: string | null
  proximo: number | null
  pedidos: Pedido[]
  notas: NotaDaSecretaria[]
  aLigar: MinistroALigar | null
  cpf: string | null
}

const ja = <T,>(dados: T): Promise<Resultado<T>> => Promise.resolve(ok(dados))

function Detalhe({ id }: { id: string }) {
  const [params, setParams] = useSearchParams()
  const [retorno, setRetorno] = useState<Retorno>({})
  const [bloqueio, setBloqueio] = useState<string | null>(null)
  const [escolha, setEscolha] = useState<EscolhaIgreja | null>(null)
  const [tentativa, setTentativa] = useState(0)
  const pegou = useRef(-1)

  const [carga, recarregar] = useCarregar<Dados>(async () => {
    // Ao abrir, o pedido fica na mão de quem abriu (uma vez: decidido, ele sai da mão e não volta)
    if (pegou.current !== tentativa) {
      pegou.current = tentativa
      const pego = await pegarPedido(id)
      setBloqueio(pego.erro)
    }
    const [pedido, igrejas, fim, prazo, proximo, pedidos] = await Promise.all([
      buscarPedido(id),
      listarIgrejas(),
      buscarFimDaCargaInicial(),
      buscarPrazoLigarIgreja(),
      proximoNumeroRegistro(),
      listarPedidos(),
    ])
    if (pedido.erro !== null) return pedido
    if (igrejas.erro !== null) return igrejas
    if (pedidos.erro !== null) return pedidos
    const pessoaId = pedido.dados?.pessoa_id ?? null
    const [notas, aLigar, identidade] = await Promise.all([
      pessoaId ? notasDaPessoa(pessoaId) : ja<NotaDaSecretaria[]>([]),
      pessoaId ? igrejaALigarDe(pessoaId) : ja<MinistroALigar | null>(null),
      pessoaId ? lerIdentidade(pessoaId) : ja<IdentidadeGravada | null>(null),
    ])
    return ok({
      pedido: pedido.dados,
      igrejas: igrejas.dados,
      // Sem a data da carga inicial (erro na leitura), a tela a trata como fechada; o banco confere de novo
      fimDaCarga: fim.erro === null ? fim.dados : null,
      prazo: prazo.erro === null ? prazo.dados : null,
      proximo: proximo.erro === null ? proximo.dados : null,
      pedidos: pedidos.dados,
      notas: notas.erro === null ? notas.dados : [],
      aLigar: aLigar.erro === null ? aLigar.dados : null,
      cpf: identidade.erro === null ? (identidade.dados?.cpf ?? null) : null,
    })
  })

  const concluir: Concluir = (r, sucesso, noCartao) => {
    setRetorno(r.erro !== null ? { erro: r.erro, noCartao } : { sucesso })
    if (r.erro === null) recarregar()
    return r.erro === null
  }

  const verIgreja = (sim: boolean) => {
    setRetorno({})
    setParams(sim ? { vista: 'igreja' } : {})
  }

  return (
    <div className="tela-nova pedido-ao-vivo">
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {(dados) => {
          const { pedido } = dados
          if (!pedido) {
            return (
              <Aviso titulo="Pedido não encontrado">
                <p>
                  <Link to="/inscricoes">Volte para os pedidos de hoje.</Link>
                </p>
              </Aviso>
            )
          }
          const aberto = pedido.situacao === 'enviado' || pedido.situacao === 'pendencia'
          if (aberto && bloqueio) {
            return (
              <Aviso titulo="Este pedido não está com você">
                <p>{bloqueio}</p>
                <p className="acoes">
                  <Link to="/inscricoes" className="botao">
                    Voltar para a fila
                  </Link>
                  <button
                    type="button"
                    className="botao botao-secundario"
                    onClick={() => {
                      setTentativa((t) => t + 1)
                      recarregar()
                    }}
                  >
                    Tentar de novo
                  </button>
                </p>
              </Aviso>
            )
          }
          const props = { dados: { ...dados, pedido }, retorno, concluir }
          if (pedido.situacao === 'aprovado') return <Pronto {...props} />
          if (pedido.situacao === 'recusado' || pedido.situacao === 'desistiu') return <Encerrado {...props} />
          if (pedido.situacao === 'aguardando_assembleia') return <DepoisDaCarga {...props} />
          if (params.get('vista') === 'igreja' && !pedido.igreja_id && pedido.igreja_informada) {
            return <VistaIgreja {...props} escolha={escolha} aoEscolher={setEscolha} aoContinuar={() => verIgreja(false)} />
          }
          return <Conferir {...props} escolha={escolha} aoLigarIgreja={() => verIgreja(true)} aoLimpar={() => setRetorno({})} />
        }}
      </MostrarCarga>
    </div>
  )
}

type DadosDoPedido = Dados & { pedido: Pedido }
type PropsVista = { dados: DadosDoPedido; retorno: Retorno; concluir: Concluir }

/** O título e o ano em que o recebeu ("Evangelista desde 2016"). */
const tituloDoPedido = (p: Pedido) => [p.titulo?.nome, p.titulo_desde && `desde ${p.titulo_desde.slice(0, 4)}`].filter(Boolean).join(' ')

function quandoEnviou(p: Pedido, hoje: string): string {
  const quando = p.enviado_em ?? p.criado_em
  return doDia(quando, hoje) ? `enviado hoje, às ${horaCurta(quando)}` : `enviado em ${formatarDataDeInstante(quando)}`
}

/**
 * O alto de cada vista do pedido. No computador, o módulo (que volta para a fila) e o nome da vista. No celular, a seta
 * para voltar e o texto do desenho ao lado dela; sem a seta (a conferência), o nome da vista fica só para o leitor de tela.
 */
function TopoDaVista({
  titulo,
  celular,
}: {
  titulo: string
  celular?: { texto: string; aoVoltar?: () => void; rotuloVoltar?: string }
}) {
  const rotulo = celular?.rotuloVoltar ?? 'Voltar para os pedidos de hoje'
  return (
    <>
      <div className="cabecalho-funcao so-computador">
        <div className="cabecalho-funcao-texto">
          <Link to="/inscricoes" className="cabecalho-funcao-modulo">
            Ministros e inscrições › Pedidos de associação
          </Link>
          <h1>{titulo}</h1>
        </div>
      </div>
      {celular ? (
        <div className="titulo-com-voltar so-celular">
          {celular.aoVoltar ? (
            <button type="button" className="voltar-celular botao-sem-fundo" aria-label={rotulo} onClick={celular.aoVoltar}>
              <Icone nome="voltar" tamanho={24} traco={2.4} />
            </button>
          ) : (
            <Link to="/inscricoes" className="voltar-celular" aria-label={rotulo}>
              <Icone nome="voltar" tamanho={24} traco={2.4} />
            </Link>
          )}
          <h1>{celular.texto}</h1>
        </div>
      ) : (
        <h1 className="somente-leitor so-celular">{titulo}</h1>
      )}
    </>
  )
}

/** Quem pediu: as iniciais, o nome, o título e quando mandou (e "com você", com o pedido na mão). */
function CabecalhoDoPedido({ pedido, comVoce, sub, soComputador }: { pedido: Pedido; comVoce?: boolean; sub?: string; soComputador?: boolean }) {
  const nome = pedido.pessoa?.nome ?? 'Candidato'
  return (
    <section className={soComputador ? 'cabecalho-pedido so-computador' : 'cabecalho-pedido'} aria-label="Quem pediu">
      <span className="avatar-ministro avatar-pedido" aria-hidden="true">
        {iniciaisDe(nome)}
      </span>
      <span className="cabecalho-pedido-texto">
        <strong>{nome}</strong>
        <span>{sub ?? [tituloDoPedido(pedido), quandoEnviou(pedido, hojeIso())].filter(Boolean).join(' · ')}</span>
      </span>
      {comVoce && (
        <span className="so-computador">
          <SeloDaFila situacao={{ estado: 'voce', texto: 'com você', curto: 'com você' }} />
        </span>
      )}
    </section>
  )
}

// ---------- 2. Conferir e aprovar ----------

const ITENS_NA_CONFERENCIA: readonly { chave: ItemPedido; nome: string }[] = [
  { chave: 'dados_pessoais', nome: 'Dados pessoais' },
  { chave: 'foto', nome: 'Foto do rosto' },
  { chave: 'comprovante', nome: 'O documento do título' },
  { chave: 'igreja_titulo', nome: 'A igreja' },
]

/** O nome do item como o candidato vê (no Meu pedido), para o motivo da devolução. */
const nomeParaOCandidato = (item: ItemPedido) => ITENS_DO_PEDIDO.find((i) => i.chave === item)?.nome ?? item

const itensRecusados = (p: Pedido) => p.itens.filter((i) => i.situacao === 'recusado')

function Conferir({
  dados,
  retorno,
  concluir,
  escolha,
  aoLigarIgreja,
  aoLimpar,
}: PropsVista & { escolha: EscolhaIgreja | null; aoLigarIgreja: () => void; aoLimpar: () => void }) {
  const { pedido, fimDaCarga } = dados
  const eu = useMinhaPessoa()
  const [voltando, setVoltando] = useState<ItemPedido | 'escolher' | null>(null)
  const cargaAberta = fimDaCarga !== null && cargaInicialAberta(fimDaCarga, hojeIso())
  const editavel = pedido.situacao === 'enviado'
  const igrejaId = escolha?.tipo === 'sistema' ? escolha.igreja.id : (pedido.igreja_id ?? '')

  return (
    <>
      <TopoDaVista titulo="Conferir o pedido" />
      <CabecalhoDoPedido pedido={pedido} comVoce={editavel && eu !== null && quemConfere(pedido) === eu} />
      <Mensagem sucesso={retorno.sucesso} erro={retorno.noCartao ? null : retorno.erro} />
      <div className="conferir-colunas">
        <div className="conferir-principal">
          <section className="bloco itens-conferir" aria-label="O que ele mandou">
            <ul aria-label="O que ele mandou">
              {ITENS_NA_CONFERENCIA.map((item) => (
                <ItemNaConferencia
                  key={item.chave}
                  dados={dados}
                  item={item.chave}
                  nome={item.nome}
                  escolha={escolha}
                  editavel={editavel}
                  voltando={voltando === item.chave}
                  aoVoltar={(sim) => setVoltando(sim ? item.chave : null)}
                  aoLigarIgreja={aoLigarIgreja}
                  concluir={concluir}
                />
              ))}
            </ul>
          </section>
          <p className="pedido-nota-com-icone so-computador">
            <Icone nome="olho" tamanho={17} />
            <span>
              Tudo numa tela só: os dados, a foto e o documento do título. Se um item não estiver bom, "Voltar este item" devolve só ele, com o
              motivo, e o pedido sai da sua mão.
            </span>
          </p>
          <span className="so-computador">
            <RecusarPedido pedido={pedido} concluir={concluir} />
          </span>
        </div>
        {cargaAberta ? (
          <CartaoAprovar dados={dados} igrejaId={igrejaId} escolha={escolha} concluir={concluir} aoLimpar={aoLimpar} />
        ) : (
          <CartaoMandarParaAgo
            dados={dados}
            igrejaId={igrejaId}
            erro={retorno.noCartao ? retorno.erro : null}
            concluir={(r, sucesso) => concluir(r, sucesso, true)}
            aoLimpar={aoLimpar}
          />
        )}
      </div>
      {editavel && (
        <div className="so-celular voltar-um-item">
          {voltando === 'escolher' ? (
            <FormVoltarItem pedido={pedido} aoFechar={() => setVoltando(null)} concluir={concluir} />
          ) : (
            <span className="voltar-um-item-linha">
              <button type="button" className="botao-link texto-perigo" onClick={() => setVoltando('escolher')}>
                Voltar este item
              </button>
              {cargaAberta && dados.proximo !== null && <span className="detalhe">nº {numeroDoRegistro(dados.proximo)} · sem taxa</span>}
            </span>
          )}
        </div>
      )}
      <span className="so-celular">
        <RecusarPedido pedido={pedido} concluir={concluir} />
      </span>
    </>
  )
}

function ItemNaConferencia({
  dados,
  item,
  nome,
  escolha,
  editavel,
  voltando,
  aoVoltar,
  aoLigarIgreja,
  concluir,
}: {
  dados: DadosDoPedido
  item: ItemPedido
  nome: string
  escolha: EscolhaIgreja | null
  editavel: boolean
  voltando: boolean
  aoVoltar: (sim: boolean) => void
  aoLigarIgreja: () => void
  concluir: Concluir
}) {
  const { pedido } = dados
  const conferido = pedido.itens.find((i) => i.item === item)
  const caminho = item === 'foto' ? pedido.foto_caminho : item === 'comprovante' ? pedido.comprovante_caminho : null
  const link = useLinkDoArquivo(caminho)
  const igrejaEscrita = item === 'igreja_titulo' && !pedido.igreja_id && Boolean(pedido.igreja_informada)
  const podeVoltar = editavel && item !== 'igreja_titulo' && conferido?.situacao !== 'recusado' && Boolean(item !== 'foto' || pedido.foto_caminho)

  return (
    <li aria-label={nome} className="item-conferir">
      <div className="item-conferir-linha">
        <FiguraDoItem item={item} pedido={pedido} link={link} />
        <span className="item-conferir-texto">
          <strong>{nome}</strong>
          <DetalheDoItem dados={dados} item={item} escolha={escolha} />
          {conferido?.situacao === 'recusado' && <span className="texto-perigo">Voltou: {conferido.motivo}</span>}
        </span>
        {igrejaEscrita && editavel && (
          <button type="button" className="botao-link item-conferir-acao" onClick={aoLigarIgreja}>
            Ligar a uma igreja
          </button>
        )}
        {podeVoltar && (
          <button type="button" className="botao-link texto-perigo item-conferir-acao so-computador" aria-expanded={voltando} onClick={() => aoVoltar(!voltando)}>
            Voltar este item
          </button>
        )}
      </div>
      {item === 'igreja_titulo' && (pedido.igreja_id || escolha?.tipo === 'sistema') && <TirarMarcaDePresidente pedido={pedido} concluir={concluir} />}
      {voltando && <FormVoltarItem pedido={pedido} item={item} aoFechar={() => aoVoltar(false)} concluir={concluir} />}
    </li>
  )
}

/** O link temporário (1 hora) do arquivo privado. */
function useLinkDoArquivo(caminho: string | null): string | null {
  const [link, setLink] = useState<{ de: string; url: string | null } | null>(null)
  useEffect(() => {
    let ativo = true
    if (caminho) void linkDoArquivo(caminho).then((url) => ativo && setLink({ de: caminho, url }))
    return () => {
      ativo = false
    }
  }, [caminho])
  return caminho && link?.de === caminho ? link.url : null
}

const ehPdf = (caminho: string | null) => Boolean(caminho && /\.pdf$/i.test(caminho))

function FiguraDoItem({ item, pedido, link }: { item: ItemPedido; pedido: Pedido; link: string | null }) {
  if (item === 'dados_pessoais' || item === 'igreja_titulo') {
    return (
      <span className="item-conferir-icone" aria-hidden="true">
        <Icone nome={item === 'dados_pessoais' ? 'perfil' : 'igreja'} tamanho={22} />
      </span>
    )
  }
  if (item === 'foto') {
    if (!pedido.foto_caminho || !link) return <span className="miniatura miniatura-foto" aria-hidden="true" />
    return (
      <a href={link} target="_blank" rel="noreferrer" className="miniatura miniatura-foto">
        <img src={link} alt={`Foto de ${pedido.pessoa?.nome ?? 'candidato'}`} />
      </a>
    )
  }
  if (!pedido.comprovante_caminho || !link) return <span className="miniatura miniatura-documento" aria-hidden="true" />
  return (
    <a href={link} target="_blank" rel="noreferrer" className="miniatura miniatura-documento" aria-label="Ampliar o documento do título">
      {ehPdf(pedido.comprovante_caminho) ? <Icone nome="credencial" tamanho={20} /> : <img src={link} alt="" />}
      <span aria-hidden="true">Ampliar</span>
    </a>
  )
}

function DetalheDoItem({ dados, item, escolha }: { dados: DadosDoPedido; item: ItemPedido; escolha: EscolhaIgreja | null }) {
  const { pedido, cpf, prazo } = dados
  if (item === 'dados_pessoais') {
    const fim = cpf?.replace(/\D/g, '').slice(-2)
    return <span>{[fim && `CPF •••.•••.•••-${fim}`, pedido.pessoa?.telefone, pedido.pessoa?.email].filter(Boolean).join(' · ')}</span>
  }
  if (item === 'foto') {
    if (!pedido.foto_caminho) return <span>não mandou: ele manda depois, pelo Meu perfil</span>
    const em = mandadoEm(pedido.foto_caminho)
    const quando = em ? (doDia(em, hojeIso()) ? 'tirada hoje' : `tirada em ${formatarDataDeInstante(em)}`) : 'enviada'
    return <span>{quando} · vai para a credencial</span>
  }
  if (item === 'comprovante') {
    if (!pedido.comprovante_caminho) return <span className="texto-atencao">não mandou: a aprovação espera ele mandar</span>
    return <span>a credencial da denominação ou o certificado de consagração · toque para ampliar</span>
  }
  // a igreja
  const presidente = pedido.pastor_presidente ? ' · diz que é o presidente da igreja' : ''
  if (pedido.igreja_id) return <span>{`${pedido.igreja?.nome ?? 'Igreja'}${pedido.funcao ? ` · ${pedido.funcao}` : ''}${presidente}`}</span>
  if (escolha?.tipo === 'sistema') {
    return (
      <span>
        {escolha.igreja.nome}
        {presidente} · <span className="texto-ok">ligada por você (ele escreveu "{pedido.igreja_informada}")</span>
      </span>
    )
  }
  return (
    <span>
      {pedido.igreja_informada}
      {pedido.denominacao_informada && ` (${pedido.denominacao_informada})`}
      {pedido.igreja_bairro && ` · bairro ${pedido.igreja_bairro}`}
      {presidente} ·{' '}
      <span className="texto-atencao">
        {escolha?.tipo === 'escrita'
          ? `escrita por ele: fica "a ligar", em regularização${prazo ? ` até ${formatarData(prazo)}` : ''}`
          : 'escrita por ele: ainda não está no sistema'}
      </span>
    </span>
  )
}

/** "Voltar este item": o motivo, e o pedido volta para ele corrigir só aquele item. */
function FormVoltarItem({ pedido, item, aoFechar, concluir }: { pedido: Pedido; item?: ItemPedido; aoFechar: () => void; concluir: Concluir }) {
  const [qual, setQual] = useState<ItemPedido | ''>(item ?? '')
  const [motivo, setMotivo] = useState('')
  const [enviando, umaVez] = useUmaVez()
  const nome = qual ? (ITENS_NA_CONFERENCIA.find((i) => i.chave === qual)?.nome ?? qual) : ''
  const podem = ITENS_NA_CONFERENCIA.filter(
    (i) => i.chave !== 'igreja_titulo' && (i.chave !== 'foto' || pedido.foto_caminho) && pedido.itens.find((c) => c.item === i.chave)?.situacao !== 'recusado',
  )
  return (
    <form
      className="form-voltar-item"
      aria-label={item ? `Voltar: ${nome}` : 'Voltar um item'}
      onSubmit={(e) => {
        e.preventDefault()
        if (!qual) return
        void umaVez(async () => {
          const r = await voltarItemDoPedido(pedido.id, qual, nomeParaOCandidato(qual), motivo)
          if (concluir(r, `${nome}: voltou para ele corrigir.`)) aoFechar()
        })
      }}
    >
      {!item && (
        <label>
          Qual item volta *
          <select required value={qual} onChange={(e) => setQual(e.target.value as ItemPedido)}>
            <option value="">— Escolha —</option>
            {podem.map((i) => (
              <option key={i.chave} value={i.chave}>
                {i.nome}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        O motivo (ele vê) *
        <input required maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: a foto ficou tremida" />
      </label>
      <span className="acoes">
        <button type="submit" className="botao botao-perigo-cheio" disabled={enviando}>
          Voltar o item
        </button>
        <button type="button" className="botao-texto" onClick={aoFechar}>
          Cancelar
        </button>
      </span>
    </form>
  )
}

/**
 * S6-03: a saída para a marca "Sou o pastor presidente" que a igreja não aceita (já tem presidente, ou é sem registro).
 * Aparece com a igreja do sistema, com a confirmação antes de tirar.
 */
function TirarMarcaDePresidente({ pedido, concluir }: { pedido: Pedido; concluir: Concluir }) {
  const [confirmando, setConfirmando] = useState(false)
  const [enviando, umaVez] = useUmaVez()
  if (!pedido.pastor_presidente) return null
  const tirar = () =>
    umaVez(async () => {
      if (concluir(await tirarMarcaDePresidente(pedido.id), 'Marca de presidente da igreja tirada do pedido.')) setConfirmando(false)
    })
  if (!confirmando) {
    return (
      <span className="item-conferir-extra">
        <button type="button" className="botao-link" onClick={() => setConfirmando(true)}>
          Tirar a marca de presidente da igreja
        </button>
      </span>
    )
  }
  return (
    <span className="item-conferir-extra form-linha form-compacto" role="group" aria-label="Tirar a marca de presidente da igreja">
      <span className="detalhe">O pedido segue sem a marca. Se a presidência da igreja mudou, acerte na ficha do ministro depois da aprovação.</span>
      <button type="button" className="botao botao-secundario" disabled={enviando} onClick={() => void tirar()}>
        Tirar a marca
      </button>
      <button type="button" className="botao-texto" onClick={() => setConfirmando(false)}>
        Cancelar
      </button>
    </span>
  )
}

/**
 * A carga inicial (decisão do presidente de 26/11/2026): até a data das Configurações, a secretaria aprova o pedido
 * num passo só, como associado anterior ao sistema (Art. 7º, a), sem a AGO e sem a taxa de inscrição. O banco confere
 * tudo de novo (aprovar_na_carga_inicial) e dá o nº na ordem das aprovações. Depois, o recado e a anotação.
 */
function CartaoAprovar({
  dados,
  igrejaId,
  escolha,
  concluir,
  aoLimpar,
}: {
  dados: DadosDoPedido
  igrejaId: string
  escolha: EscolhaIgreja | null
  concluir: Concluir
  aoLimpar: () => void
}) {
  const { pedido, fimDaCarga, proximo, prazo } = dados
  const [recado, setRecado] = useState(RECADO_DE_BOAS_VINDAS)
  const [anotacao, setAnotacao] = useState('')
  const [confirmando, setConfirmando] = useState(false)
  const [parecidos, setParecidos] = useState<Parecido[]>([])
  // o número lido de novo ao abrir a confirmação (M-5): a secretaria e a presidência podem estar aprovando ao mesmo tempo
  const [proximoNaHora, setProximoNaHora] = useState<number | null>(null)
  const [enviando, umaVez] = useUmaVez()
  const nome = pedido.pessoa?.nome ?? 'O candidato'
  const comIgrejaEscrita = !igrejaId && escolha?.tipo !== 'sistema'
  const proximoAgora = (confirmando ? proximoNaHora : null) ?? proximo
  const numero = proximoAgora !== null ? `nº ${numeroDoRegistro(proximoAgora)}` : 'o próximo número'
  const impedimento = !pedido.comprovante_caminho
    ? 'Falta o documento do título: a aprovação espera ele mandar (pelo Meu pedido).'
    : itensRecusados(pedido).length > 0
      ? 'Voltou um item: a aprovação espera ele corrigir e mandar de novo.'
      : null

  const abrirConfirmacao = () =>
    umaVez(async () => {
      const [achados, proximoDeAgora] = await Promise.all([procurarParecidosDoPedido(pedido.id), proximoNumeroRegistro()])
      if (achados.erro !== null) {
        concluir(achados, '')
        return
      }
      aoLimpar()
      setParecidos(achados.dados)
      // sem a leitura nova, fica o número de quando a tela abriu (o banco dá o certo na aprovação, e o aviso diz qual)
      setProximoNaHora(proximoDeAgora.erro === null ? proximoDeAgora.dados : null)
      setConfirmando(true)
    })

  const aprovar = () =>
    umaVez(async () => {
      const r = await aprovarNaCargaInicial(pedido.id, igrejaId)
      if (r.erro !== null) {
        concluir(r, '')
        return
      }
      // aprovado: o recado e a anotação (uma falha aqui não desfaz a aprovação; a ficha deixa escrever de novo)
      const notas = await Promise.all([
        escreverNota(pedido.pessoa_id, pedido.id, 'recado', recado),
        escreverNota(pedido.pessoa_id, pedido.id, 'anotacao', anotacao),
      ])
      const falhou = notas.find((n) => n.erro !== null)
      const numeroDado = numeroDoRegistro(r.dados)
      concluir(
        falhou?.erro
          ? { erro: `Aprovado com o nº ${numeroDado}, mas o recado ou a anotação não foi gravado: escreva de novo na ficha dele. (${falhou.erro})` }
          : r,
        `Aprovado! ${nome} entrou como associado anterior ao sistema, nº ${numeroDado}.`,
      )
    })

  return (
    <section className="bloco cartao-decidir" aria-labelledby="titulo-aprovar">
      <span className="rotulo-area area-financas so-computador">Carga inicial · até {formatarData(fimDaCarga)}</span>
      <h2 id="titulo-aprovar" className="so-computador">
        Aprovar como associado
      </h2>
      <p className="so-computador">
        Aprova os {pedido.foto_caminho ? 4 : 3} itens de uma vez. Ele vira <strong>associado anterior ao sistema</strong> (Estatuto, Art. 7º, a), sem
        assembleia e sem taxa de inscrição, com o próximo número: <strong>{numero}</strong>.
        {!pedido.foto_caminho && ' A foto ele manda depois, pelo Meu perfil.'}
      </p>
      <CaixaDeNota id="recado-pedido" rotulo="Recado para ele" sub="ele vê no Meu pedido" subCelular="ele vê" valor={recado} aoMudar={setRecado} />
      <span className="so-computador">
        <CaixaDeNota id="anotacao-pedido" rotulo="Anotação interna" sub="só a secretaria e a presidência" valor={anotacao} aoMudar={setAnotacao} />
      </span>
      {!confirmando ? (
        <>
          <button
            type="button"
            className="botao botao-cheio inscricoes-botao-largo"
            disabled={enviando || impedimento !== null}
            onClick={() => void abrirConfirmacao()}
          >
            <Icone nome="check" tamanho={18} traco={3} />
            Aprovar como associado
          </button>
          {impedimento ? (
            <p className="aviso-campo">{impedimento}</p>
          ) : (
            <p className="detalhe so-computador">Depois de tocar, o sistema mostra o número e pede para confirmar.</p>
          )}
        </>
      ) : (
        <div className="confirmar-caixa" role="group" aria-label="Confirmar a aprovação como associado">
          {parecidos.length > 0 && (
            <JaExisteNoCadastro parecidos={parecidos} />
          )}
          <p>
            Aprovar {nome} como associado anterior ao sistema, com o <strong>{numero}</strong>? Você assina eletronicamente a ficha como diretor (Art. 7º).
            {comIgrejaEscrita && ` A igreja fica "a ligar": ele fica em regularização${prazo ? ` até ${formatarData(prazo)}` : ''}.`}
          </p>
          <span className="acoes">
            <button type="button" className="botao" disabled={enviando} onClick={() => void aprovar()}>
              {parecidos.length > 0 ? 'Aprovar mesmo assim' : 'Confirmar a aprovação'}
            </button>
            <button type="button" className="botao-texto" disabled={enviando} onClick={() => setConfirmando(false)}>
              Cancelar
            </button>
          </span>
        </div>
      )}
    </section>
  )
}

/**
 * O aviso de repetido antes de decidir o pedido: na aprovação da carga inicial e no "Mandar para a assembleia" (#255).
 * Ao aparecer, o foco vai para o título (no efeito: num setTimeout depois da busca, a tela ainda não tinha o aviso).
 */
function JaExisteNoCadastro({ parecidos, children }: { parecidos: Parecido[]; children?: ReactNode }) {
  const titulo = useRef<HTMLHeadingElement>(null)
  useEffect(() => titulo.current?.focus(), [])
  return (
    <section className="aviso aviso-parecidos" aria-labelledby="titulo-parecidos-pedido">
      <h3 id="titulo-parecidos-pedido" ref={titulo} tabIndex={-1}>
        Já existe no cadastro
      </h3>
      <p>Confira se não é a mesma pessoa. Cadastrada duas vezes, ela fica com dois números de registro.</p>
      <ListaDeParecidos parecidos={parecidos} />
      {children}
    </section>
  )
}

/** Depois da carga inicial: a secretaria confere, aprova os itens e manda para a Assembleia Ordinária (Art. 7º). */
function CartaoMandarParaAgo({
  dados,
  igrejaId,
  erro,
  concluir,
  aoLimpar,
}: {
  dados: DadosDoPedido
  igrejaId: string
  erro?: string | null
  concluir: Concluir
  aoLimpar: () => void
}) {
  const { pedido, fimDaCarga } = dados
  // quem já está no cadastro com o mesmo nome, e-mail ou telefone (#255): com alguém, a tela avisa antes de mandar
  const [parecidos, setParecidos] = useState<Parecido[]>([])
  const botaoMandar = useRef<HTMLButtonElement>(null)
  const [enviando, umaVez] = useUmaVez()
  const impedimento = !pedido.comprovante_caminho
    ? 'Falta o documento do título: o pedido espera ele mandar (pelo Meu pedido).'
    : itensRecusados(pedido).length > 0
      ? 'Voltou um item: o pedido espera ele corrigir e mandar de novo.'
      : !igrejaId
        ? 'Para a assembleia, o pedido precisa de uma igreja que já está no sistema: use "Ligar a uma igreja", no item "A igreja".'
        : null

  const mandar = (conferiu: boolean) =>
    umaVez(async () => {
      if (!conferiu) {
        const achados = await procurarParecidosDoPedido(pedido.id)
        if (achados.erro !== null) {
          concluir(achados, '')
          return
        }
        if (achados.dados.length > 0) {
          aoLimpar()
          setParecidos(achados.dados)
          return
        }
      }
      // os itens ainda em análise ficam aprovados por quem manda (a conferência numa tela só)
      for (const item of ITENS_DO_PEDIDO) {
        const c = pedido.itens.find((i) => i.item === item.chave)
        if (c?.situacao === 'aprovado' || (item.chave === 'foto' && !pedido.foto_caminho)) continue
        const r = await conferirItemPedido(pedido.id, item.chave, true, '')
        if (r.erro !== null) {
          concluir(r, '')
          return
        }
      }
      concluir(await encaminharParaAssembleia(pedido.id, igrejaId), 'Ficha aceita e pedido encaminhado à Assembleia Ordinária.')
    })

  const cancelar = () => {
    setParecidos([])
    setTimeout(() => botaoMandar.current?.focus(), 0)
  }

  return (
    <section className="bloco cartao-decidir" aria-labelledby="titulo-mandar" onKeyDown={semEnterSegurado}>
      <span className="rotulo-area area-eventos">{fimDaCarga ? `A carga inicial terminou em ${formatarData(fimDaCarga)}` : 'O caminho do estatuto'}</span>
      <h2 id="titulo-mandar">Mandar para a assembleia</h2>
      <p>
        O pedido segue o estatuto (Art. 7º): aprova os itens e você assina eletronicamente a ficha como diretor. Depois da assembleia, registre a aprovação
        aqui.
      </p>
      {parecidos.length === 0 ? (
        <button
          type="button"
          className="botao botao-cheio inscricoes-botao-largo"
          ref={botaoMandar}
          disabled={enviando || impedimento !== null}
          onClick={() => void mandar(false)}
        >
          Mandar para a assembleia
        </button>
      ) : (
        <div className="confirmar-caixa" role="group" aria-label="Confirmar o envio para a assembleia">
          <JaExisteNoCadastro parecidos={parecidos}>
            {parecidos.some((p) => p.situacao === 'ativo') && (
              <p className="parecidos-o-que-fazer">
                Se é a mesma pessoa e ela já é associada, não mande. Abra a ficha e veja a aba Acesso. <strong>Ainda sem login:</strong> ligue a conta dela à
                ficha; o pedido se encerra quando ela usar o código. <strong>Tem acesso:</strong> recuse este pedido, com esse motivo.
              </p>
            )}
            {parecidos.some((p) => p.situacao === 'desligado') && (
              <p className="parecidos-o-que-fazer">Se é quem foi desligado, pode mandar: a pessoa volta por um pedido, e a assembleia decide.</p>
            )}
          </JaExisteNoCadastro>
          <span className="acoes">
            <button type="button" className="botao" disabled={enviando || impedimento !== null} onClick={() => void mandar(true)}>
              Mandar mesmo assim
            </button>
            <button type="button" className="botao-texto" disabled={enviando} onClick={cancelar}>
              Cancelar
            </button>
          </span>
        </div>
      )}
      {impedimento && <p className="aviso-campo">{impedimento}</p>}
      <MensagemNoCartao erro={erro} />
    </section>
  )
}

function RecusarPedido({ pedido, concluir }: { pedido: Pedido; concluir: Concluir }) {
  const [motivo, setMotivo] = useState('')
  const [data, setData] = useState(hojeIso())
  const [enviando, umaVez] = useUmaVez()
  const naAgo = pedido.situacao === 'aguardando_assembleia'
  return (
    <details className="acao-recolhida">
      <summary>Recusar o pedido</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void umaVez(async () => {
            concluir(await recusarPedido(pedido.id, motivo, naAgo ? data : undefined), 'Pedido recusado.')
          })
        }}
      >
        <label>
          Motivo *
          <textarea required rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        </label>
        {naAgo && (
          <label>
            Data da assembleia *
            <input type="date" required max={hojeIso()} value={data} onChange={(e) => setData(e.target.value)} />
          </label>
        )}
        <button type="submit" className="botao botao-perigo-cheio" disabled={enviando}>
          Recusar
        </button>
      </form>
    </details>
  )
}

// ---------- 3. A igreja que não está no sistema ----------

function VistaIgreja({
  dados,
  escolha,
  aoEscolher,
  aoContinuar,
}: PropsVista & { escolha: EscolhaIgreja | null; aoEscolher: (e: EscolhaIgreja) => void; aoContinuar: () => void }) {
  const { pedido, igrejas, prazo, pedidos } = dados
  const escrita = pedido.igreja_informada ?? ''
  const parecida = igrejas.find((i) => mesmaIgreja(i.nome, escrita)) ?? null
  const [tipo, setTipo] = useState<'escrita' | 'sistema'>(escolha?.tipo ?? (parecida ? 'sistema' : 'escrita'))
  const [igrejaId, setIgrejaId] = useState(escolha?.tipo === 'sistema' ? escolha.igreja.id : (parecida?.id ?? ''))
  const [busca, setBusca] = useState('')
  const nomeCurto = (pedido.pessoa?.nome ?? '').trim().split(/\s+/).slice(0, 2).join(' ')
  const soNumeros = busca.replace(/\D/g, '')
  const achadas = igrejas
    .filter((i) => !busca.trim() || contemTexto(i.nome, busca) || (soNumeros.length >= 4 && (i.cnpj ?? '').includes(soNumeros)))
    .slice(0, 8)
  const escolhida = igrejas.find((i) => i.id === igrejaId) ?? null

  const continuar = () => {
    if (tipo === 'escrita') aoEscolher({ tipo: 'escrita' })
    else if (escolhida) aoEscolher({ tipo: 'sistema', igreja: escolhida })
    aoContinuar()
  }

  const mesmaIgrejaHoje = pedidos
    .filter((p) => !p.igreja_id && p.igreja_informada && p.situacao !== 'recusado' && p.situacao !== 'desistiu' && mesmaIgreja(p.igreja_informada, escrita))
    .sort((a, b) => (a.id === pedido.id ? -1 : b.id === pedido.id ? 1 : (a.enviado_em ?? a.criado_em).localeCompare(b.enviado_em ?? b.criado_em)))

  return (
    <>
      <TopoDaVista titulo="A igreja que não está no sistema" celular={{ texto: 'A igreja', aoVoltar: aoContinuar, rotuloVoltar: 'Voltar para a conferência' }} />
      <div className="igreja-colunas">
        <div className="igreja-principal">
          <section className="bloco cartao-igreja-escrita" aria-label="A igreja deste pedido">
            <span className="rotulo-area">A igreja deste pedido</span>
            <div className="igreja-escrita">
              <Ladrilho area="pessoas" icone="igreja" tamanho={46} />
              <span>
                <strong>{escrita}</strong>
                <span>
                  {[pedido.igreja_bairro && `bairro ${pedido.igreja_bairro}`, pedido.denominacao_informada, `escrita por ${nomeCurto}`]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
            </div>
            <p className="faixa-aviso area-eventos">
              <Icone nome="alerta" tamanho={18} traco={2.4} />
              <span>
                {parecida
                  ? `Há uma igreja com esse nome no sistema: ${parecida.nome}. Confira e, se for ela, ligue o pedido a ela.`
                  : 'Nenhuma igreja com esse nome no sistema. Todo ministro tem de estar ligado a uma igreja (decisão de 18/11), mas na reunião as igrejas ainda não foram cadastradas.'}
              </span>
            </p>
            <fieldset className="opcoes-igreja">
              <legend className="somente-leitor">O que fazer com a igreja</legend>
              <label className={tipo === 'escrita' ? 'opcao-cartao escolhida' : 'opcao-cartao'}>
                <input type="radio" name="igreja-do-pedido" checked={tipo === 'escrita'} onChange={() => setTipo('escrita')} />
                <span>
                  <strong>Aprovar com a igreja que ele escreveu</strong>
                  <span>
                    Ela fica "a ligar": ele fica em regularização{prazo ? `, com prazo até ${formatarData(prazo)}` : ''} para ligar a uma igreja. Quando a
                    igreja for cadastrada e ativada, a secretaria liga os ministros que a escreveram.
                  </span>
                </span>
              </label>
              <label className={tipo === 'sistema' ? 'opcao-cartao escolhida' : 'opcao-cartao'}>
                <input type="radio" name="igreja-do-pedido" checked={tipo === 'sistema'} onChange={() => setTipo('sistema')} />
                <span>
                  <strong>Ligar a uma igreja que já está no sistema</strong>
                  <span>Buscar pelo nome ou pelo CNPJ.{igrejas.length === 0 && ' Na reunião, ainda não há nenhuma.'}</span>
                </span>
              </label>
            </fieldset>
            {tipo === 'sistema' && igrejas.length > 0 && (
              <div className="buscar-igreja">
                <label className="campo-busca">
                  <Icone nome="busca" tamanho={18} />
                  <span className="somente-leitor">Buscar a igreja</span>
                  <input type="search" placeholder="Nome ou CNPJ da igreja" value={busca} onChange={(e) => setBusca(e.target.value)} />
                </label>
                <ul className="lista-escolher-igreja" aria-label="Igrejas no sistema">
                  {achadas.map((i) => (
                    <li key={i.id}>
                      <label>
                        <input type="radio" name="igreja-do-sistema" checked={igrejaId === i.id} onChange={() => setIgrejaId(i.id)} />
                        <span>
                          {i.nome}
                          {i.cnpj && <span className="detalhe"> · CNPJ {formatarCnpj(i.cnpj)}</span>}
                        </span>
                      </label>
                    </li>
                  ))}
                  {achadas.length === 0 && <li className="vazio">Nenhuma igreja com esse nome.</li>}
                </ul>
              </div>
            )}
          </section>
          <div className="acoes acoes-direita">
            <button
              type="button"
              className="botao botao-cheio compacto-no-computador"
              disabled={tipo === 'sistema' && !escolhida}
              onClick={continuar}
            >
              Continuar a conferência
            </button>
          </div>
        </div>
        <section className="bloco so-computador" aria-labelledby="titulo-mesma-igreja">
          <h2 id="titulo-mesma-igreja">Escreveram a mesma igreja hoje</h2>
          <ul className="lista-mesma-igreja">
            {mesmaIgrejaHoje.map((p) => (
              <li key={p.id}>
                <span>
                  <strong>{p.pessoa?.nome}</strong>
                  <span>
                    escreveu "{p.igreja_informada}" · {chegou(p, hojeIso())}
                  </span>
                </span>
                {p.id === pedido.id && <SeloDaFila situacao={{ estado: 'voce', texto: 'este', curto: 'este' }} />}
              </li>
            ))}
          </ul>
          <p className="detalhe">O sistema junta os nomes parecidos (com ou sem "Igreja", abreviado ou não) para ligar todos de uma vez depois.</p>
        </section>
      </div>
    </>
  )
}

// ---------- 4. Aprovado, com o recado e a anotação ----------

function Pronto({ dados, retorno }: PropsVista) {
  const { pedido, notas, aLigar, pedidos } = dados
  const eu = useMinhaPessoa()
  const [aviso, setAviso] = useState<Retorno>({})
  const [enviando, pegarOProximo] = usePegarOProximo(setAviso)
  const nome = pedido.pessoa?.nome ?? 'Candidato'
  const numero = pedido.associado ? `nº ${numeroDoRegistro(pedido.associado.numero_registro)}` : ''
  const naCarga = aprovadoNaCargaInicial(pedido)
  const quando = pedido.decisao_em
  const quandoTexto = quando ? (doDia(quando, hojeIso()) ? `hoje, às ${horaCurta(quando)}` : formatarDataDeInstante(quando)) : ''
  const esperando = pedidos.filter((p) => {
    const dono = quemConfere(p)
    return p.situacao === 'enviado' && (!dono || dono === eu)
  }).length
  const botaoProximo = (
    <button type="button" className="botao botao-cheio inscricoes-botao-largo" disabled={enviando} onClick={() => void pegarOProximo()}>
      <Icone nome="inscricoes" tamanho={18} />
      Pegar o próximo ({esperando} esperando)
    </button>
  )

  return (
    <>
      <TopoDaVista titulo="Aprovado" celular={{ texto: 'Pedidos de hoje' }} />
      {/* a faixa "Aprovado: associado nº" já diz o mesmo: o sucesso fica só para o leitor de tela (o erro aparece) */}
      {retorno.erro ? (
        <Mensagem erro={retorno.erro} />
      ) : (
        retorno.sucesso && (
          <p className="somente-leitor" role="status">
            {retorno.sucesso}
          </p>
        )
      )}
      <Mensagem sucesso={aviso.sucesso} erro={aviso.erro} />
      <div className="faixa-aprovado">
        <span className="bola-ok" aria-hidden="true">
          <Icone nome="check" tamanho={22} traco={3} />
        </span>
        <span>
          <h2>Aprovado{numero && `: associado ${numero}`}</h2>
          <span>
            {nome} · {naCarga ? 'anterior ao sistema' : `aprovado na AGO de ${formatarData(pedido.assembleia_data)}`}
            {quandoTexto && ` · ${quandoTexto}`}
          </span>
        </span>
      </div>
      <div className="pronto-colunas">
        <CartaoDaNota tipo="recado" nota={notaQueVale(notas, 'recado')} vazio="Nenhum recado. Escreva na ficha dele, se precisar." />
        <CartaoDaNota tipo="anotacao" nota={notaQueVale(notas, 'anotacao')} />
        <div className="pronto-lado">
          <section className="bloco so-computador" aria-labelledby="titulo-na-ficha">
            <h2 id="titulo-na-ficha">Na ficha dele</h2>
            <ul className="linhas-com-icone">
              <li>
                <Icone nome="ministros" tamanho={18} />
                <span>
                  Associado {numero}
                  {naCarga ? ', anterior ao sistema' : ''}, desde {quando ? formatarDataDeInstante(quando) : formatarData(pedido.assembleia_data)}.
                </span>
              </li>
              <li>
                <Icone nome="igreja" tamanho={18} />
                <span>
                  {aLigar ? (
                    <>
                      Igreja: <strong>a ligar</strong> (escreveu "{aLigar.igreja_informada}"), até {formatarData(aLigar.prazo)}.
                    </>
                  ) : (
                    <>Igreja: {pedido.igreja?.nome ?? 'ligada pela secretaria'}.</>
                  )}
                </span>
              </li>
              {!pedido.foto_caminho && (
                <li>
                  <Icone nome="camera" tamanho={18} />
                  <span>Foto do rosto: ele manda depois, pelo Meu perfil.</span>
                </li>
              )}
            </ul>
            <Link to={`/ministros/${pedido.pessoa_id}`} className="botao-link">
              Abrir a ficha do associado
            </Link>
          </section>
          {botaoProximo}
        </div>
      </div>
    </>
  )
}

// ---------- Recusado ou desistência ----------

function Encerrado({ dados, retorno }: PropsVista) {
  const { pedido } = dados
  return (
    <>
      <TopoDaVista titulo="Pedido encerrado" celular={{ texto: 'Pedido encerrado' }} />
      <CabecalhoDoPedido pedido={pedido} />
      <Mensagem sucesso={retorno.sucesso} erro={retorno.erro} />
      <section className="bloco">
        <h2>Resultado</h2>
        <p>{pedido.situacao === 'recusado' ? `Recusado. Motivo: ${pedido.motivo_recusa}` : 'O candidato desistiu.'}</p>
      </section>
    </>
  )
}

// ---------- 5. Depois de 10/12: o caminho do estatuto ----------

/** Mesma regra do Art. 16, §6º: Assembleia Ordinária na 2ª quinzena de abril ou de outubro. */
function foraDaQuinzenaDaAgo(data: string): boolean {
  const [, mes, dia] = data.split('-').map(Number)
  return !((mes === 4 || mes === 10) && dia >= 16)
}

function DepoisDaCarga({ dados, retorno, concluir }: PropsVista) {
  const { pedido, fimDaCarga } = dados
  const [data, setData] = useState(hojeIso())
  const [ata, setAta] = useState('')
  const [enviando, umaVez] = useUmaVez()
  const conferidoEm = pedido.itens.reduce<string | null>((maior, i) => (i.conferido_em && (!maior || i.conferido_em > maior) ? i.conferido_em : maior), null)
  const cargaFechada = fimDaCarga !== null && !cargaInicialAberta(fimDaCarga, hojeIso())
  const mandado = [pedido.aceite_diretor_em && formatarDataDeInstante(pedido.aceite_diretor_em), pedido.aceite_diretor?.nome && `por ${pedido.aceite_diretor.nome}`]
    .filter(Boolean)
    .join(', ')
  const itensConferidos = pedido.itens.filter((i) => i.situacao === 'aprovado').length
  const passos: PassoDoPedido[] = [
    {
      estado: 'feito',
      titulo: 'A secretaria conferiu',
      detalhe: `os ${itensConferidos} itens${conferidoEm ? `, em ${formatarDataDeInstante(conferidoEm)}` : ''}`,
    },
    { estado: 'feito', titulo: 'Mandado para a assembleia', detalhe: mandado },
    { estado: 'agora', titulo: 'Registrar a aprovação', detalhe: 'depois da assembleia' },
    { estado: 'depois', titulo: 'Associado', detalhe: 'com o número e a taxa de inscrição' },
  ]
  const nome = pedido.pessoa?.nome ?? 'Candidato'

  return (
    <>
      <TopoDaVista titulo={fimDaCarga ? `Depois de ${diaMesCurto(fimDaCarga)}` : 'O caminho do estatuto'} celular={{ texto: nome }} />
      <CabecalhoDoPedido
        pedido={pedido}
        soComputador
        sub={[pedido.titulo?.nome, `enviado em ${formatarDataDeInstante(pedido.enviado_em ?? pedido.criado_em)}`].filter(Boolean).join(' · ')}
      />
      <Mensagem sucesso={retorno.sucesso} erro={retorno.erro} />
      <div className="depois-colunas">
        <div className="depois-principal">
          {cargaFechada && (
            <p className="faixa-aviso area-eventos">
              <Icone nome="relogio" tamanho={18} traco={2.4} />
              <span>
                <strong>A carga inicial terminou em {formatarData(fimDaCarga)}.</strong> Este pedido chegou em {diaMes(pedido.enviado_em ?? pedido.criado_em)}:
                segue o estatuto (Art. 7º). A secretaria confere e manda para a assembleia; depois da assembleia, registra a aprovação.
              </span>
            </p>
          )}
          <section className="bloco so-computador" aria-label="Os passos">
            <PassosEmTrilho passos={passos} />
          </section>
          <RecusarPedido pedido={pedido} concluir={concluir} />
        </div>
        <section className="bloco cartao-decidir" aria-labelledby="titulo-registrar">
          <h2 id="titulo-registrar">Registrar a aprovação</h2>
          <p>
            Já foi para a assembleia{pedido.aceite_diretor_em && ` (mandado em ${formatarDataDeInstante(pedido.aceite_diretor_em)})`}. Enquanto o módulo
            Assembleias não chega, a data é digitada aqui, sem escolher a assembleia no sistema.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void umaVez(async () => {
                concluir(await aprovarPedido(pedido.id, data, ata), 'Aprovado! O candidato agora é associado (perfil Ministro e nº de registro).')
              })
            }}
          >
            <div className="grade-form">
              <label>
                Data da assembleia *
                <input type="date" required max={hojeIso()} value={data} onChange={(e) => setData(e.target.value)} />
              </label>
              <label>
                <span className="rotulo-com-opcional">
                  A ata <span>opcional</span>
                </span>
                <input placeholder="Ex.: Ata nº 12/2027" value={ata} onChange={(e) => setAta(e.target.value)} />
              </label>
            </div>
            {data && foraDaQuinzenaDaAgo(data) && (
              <p className="aviso-campo">Atenção: as Assembleias Ordinárias são na 2ª quinzena de abril e de outubro (Art. 16, §6º). Confira a data.</p>
            )}
            <button type="submit" className="botao botao-cheio" disabled={enviando}>
              Registrar a aprovação
            </button>
          </form>
          <p className="detalhe">Nasce o associado com o próximo número, e a taxa de inscrição é cobrada.</p>
        </section>
      </div>
    </>
  )
}
