import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Aviso, BotaoConfirmar, Carregando, ErroDaConta, Mensagem, MostrarCarga } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import { CabecalhoTela, Selo, type TipoSelo } from '../../componentes/Telas'
import { igrejasParaEscolher, listarTitulos } from '../../dados/cadastros'
import { ok } from '../../dados/cliente'
import { convocacoesPublicas } from '../../dados/encontros'
import { notaQueVale, notasDaPessoa, type NotaDaSecretaria } from '../../dados/notasDaSecretaria'
import { desistirDoPedido, meuPedido, meusDados, type ItemPedido, type MeusDadosBasicos, type Pedido } from '../../dados/pedidos'
import { minhaExclusao, type MinhaExclusao } from '../../dados/privacidade'
import { useSessao } from '../../estado/contexto'
import { useCargaInicial } from '../../estado/useCargaInicial'
import { avisarQueMandou, useAreaCritica } from '../../estado/versaoNova'
import { useCarregar } from '../../estado/useCarregar'
import { useRespostaDoPedido } from '../../estado/useRespostaDoPedido'
import { aprovadoNaCargaInicial } from '../../utilitarios/cargaInicial'
import { anoDoDesde } from '../../utilitarios/desdeDoTitulo'
import { cpfMascarado, formatarData, formatarDataDeInstante, horaCurta, numeroDoRegistro } from '../../utilitarios/formatos'
import { passosDoPedido, quandoAFotoVeio, type PassoDoPedido } from '../../utilitarios/passosDoPedido'
import { CorrigirOPedido, FormularioPedido } from './FormularioPedido'
import { FaixaDeAviso, NotaComIcone } from './PecasDoPedido'
import { PassosEmTrilho } from './PassosDoPedido'

// O "Meu pedido" (rodada 38, 13.10, "meu-pedido-3", aprovada em 27/11/2026; e os passos 2 e 3 e o "Enviado" da 13.9):
// quem pediu faz o pedido, acompanha a conferência, manda de novo só o item que voltou e, aprovado, vê o número e o
// recado da secretaria. Até a data da carga inicial, o pedido termina na secretaria; depois dela, o caminho do estatuto,
// com a Assembleia Ordinária.

const ABERTOS: readonly Pedido['situacao'][] = ['enviado', 'pendencia', 'aguardando_assembleia']

/** /meu-pedido */
export function MeuPedido() {
  const { estado, recarregarConta } = useSessao()
  if (estado.situacao !== 'logado' || estado.conta === null) return <Carregando />
  // o cadastro que não chegou (sem internet, ou o servidor não respondeu a tempo): o erro com o "Tentar de novo"
  if (estado.conta.tipo === 'erro') return <ErroDaConta mensagem={estado.conta.mensagem} tentarDeNovo={recarregarConta} />
  if (estado.conta.tipo !== 'ok') {
    return (
      <Aviso titulo="Cadastro não encontrado">
        <p>Não foi possível carregar o seu cadastro. Saia e entre de novo.</p>
      </Aviso>
    )
  }
  const { pessoaId, perfis } = estado.conta.conta
  return <ConteudoMeuPedido key={pessoaId} pessoaId={pessoaId} jaEhMinistro={perfis.includes('ministro')} />
}

/** Pediu para apagar os dados (23.7): o pedido só volta por Meu perfil › Privacidade, até o fim dos 30 dias. */
function NosTrintaDias({ e }: { e: MinhaExclusao }) {
  return (
    <>
      <CabecalhoTela titulo="Meu pedido" />
      <FaixaDeAviso area="eventos" icone="relogio">
        <strong>Você pediu para apagar os seus dados em {formatarDataDeInstante(e.pedido_em)}.</strong> Até {formatarData(e.voltar_ate)}, dá para
        voltar atrás em Meu perfil › Privacidade.
      </FaixaDeAviso>
      <div className="acoes">
        <Link to="/meu-perfil/privacidade" className="botao botao-largo-celular">
          Abrir Privacidade
        </Link>
      </div>
    </>
  )
}

/** A data da próxima Assembleia Ordinária já convocada (aaaa-mm-dd), se houver. */
function proximaAgoDe(convocacoes: readonly { tipo: string; inicio: string; situacao: string }[]): string | null {
  const agora = Date.now()
  const proxima = convocacoes
    .filter((c) => c.tipo === 'ago' && c.situacao !== 'realizado' && c.situacao !== 'cancelado' && new Date(c.inicio).getTime() >= agora)
    .sort((a, b) => a.inicio.localeCompare(b.inicio))[0]
  return proxima ? proxima.inicio.slice(0, 10) : null
}

/** O pedido, os dados da pessoa, as listas e o recado que vale (a agenda e o recado só ajudam: sem eles, a tela segue). */
async function carregarMeuPedido(pessoaId: string) {
  const [pedido, pessoa, titulos, igrejas, notas, convocacoes] = await Promise.all([
    meuPedido(pessoaId),
    meusDados(pessoaId),
    listarTitulos(),
    igrejasParaEscolher(),
    notasDaPessoa(pessoaId),
    convocacoesPublicas(),
  ])
  if (pedido.erro !== null) return pedido
  if (pessoa.erro !== null) return pessoa
  if (titulos.erro !== null) return titulos
  if (igrejas.erro !== null) return igrejas
  // quem pediu para apagar os dados não manda outro pedido nos 30 dias (o banco recusa): a tela mostra como voltar atrás
  const exclusao = pedido.dados === null || pedido.dados.situacao === 'desistiu' ? await minhaExclusao() : null
  if (exclusao && exclusao.erro !== null) return exclusao
  return ok({
    exclusao: exclusao?.dados.situacao === 'nos_30_dias' ? exclusao.dados : null,
    pedido: pedido.dados,
    pessoa: pessoa.dados,
    titulos: titulos.dados,
    igrejas: igrejas.dados,
    recado: notas.erro === null ? notaQueVale(notas.dados, 'recado') : null,
    proximaAgo: convocacoes.erro === null ? proximaAgoDe(convocacoes.dados) : null,
  })
}

function ConteudoMeuPedido({ pessoaId, jaEhMinistro }: { pessoaId: string; jaEhMinistro: boolean }) {
  const { recarregarConta } = useSessao()
  const [mensagem, setMensagem] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [novoPedido, setNovoPedido] = useState(false)
  const [acabouDeEnviar, setAcabouDeEnviar] = useState(false)
  const { aberta: cargaAberta, ate: fimDaCarga, carregando: carregandoCarga } = useCargaInicial()
  const [carga, recarregar] = useCarregar(() => carregarMeuPedido(pessoaId))
  // o pedido de associação (e a correção dele) é um cadastro: a versão nova nunca recarrega sozinha no meio (13.12)
  useAreaCritica('cadastro', 'o pedido')

  // aprovado: a conta ganha o perfil de ministro, e o sistema se abre (o menu completo)
  const situacao = carga.situacao === 'ok' ? carga.dados.pedido?.situacao : undefined
  // esperando a resposta ("Pode guardar o celular"): a tela confere sozinha e carrega de novo quando ela chega (#154)
  const buscarPedido = useCallback(() => meuPedido(pessoaId), [pessoaId])
  useRespostaDoPedido(situacao, buscarPedido, recarregar)
  const jaRecarregou = useRef(false)
  useEffect(() => {
    if (situacao === 'aprovado' && !jaEhMinistro && !jaRecarregou.current) {
      jaRecarregou.current = true
      recarregarConta()
    }
  }, [situacao, jaEhMinistro, recarregarConta])

  function concluido(texto: string | null) {
    avisarQueMandou()
    setMensagem(texto)
    setErro(null)
    setNovoPedido(false)
    recarregar()
  }

  // a data da carga decide o caminho (a reunião ou o estatuto): espera, para não mostrar um e trocar pelo outro
  if (carregandoCarga) return <Carregando />

  return (
    <div className="tela-nova meu-pedido">
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {({ exclusao, pedido, pessoa, titulos, igrejas, recado, proximaAgo }) => {
          if (exclusao) return <NosTrintaDias e={exclusao} />
          if (!pedido || novoPedido) {
            return (
              <FormularioPedido
                pessoaId={pessoaId}
                titulos={titulos}
                igrejas={igrejas}
                dadosPessoa={pessoa}
                aoEnviar={() => {
                  setAcabouDeEnviar(true)
                  concluido(null)
                  window.scrollTo(0, 0)
                }}
              />
            )
          }

          if (pedido.situacao === 'aprovado') return <BoasVindas pedido={pedido} recado={recado} />

          const passos = passosDoPedido(pedido, cargaAberta, { proximaAgo })
          if (acabouDeEnviar && pedido.situacao === 'enviado') return <PedidoEnviado passos={passos} cargaAberta={cargaAberta} />

          const naCarga = cargaAberta
          const instante = pedido.enviado_em ?? pedido.criado_em
          const enviadoEm = naCarga
            ? `Enviado em ${formatarDataDeInstante(instante)}, às ${horaCurta(instante)}`
            : `Enviado em ${formatarDataDeInstante(instante)}`
          const lista = <OQueASecretariaConferiu pedido={pedido} pessoa={pessoa} />
          const desistir = ABERTOS.includes(pedido.situacao) && (
            <section className="bloco painel-perigo">
              <h2>Desistir do pedido</h2>
              <BotaoConfirmar
                texto="Desistir do pedido"
                confirmar="Confirmar desistência"
                aviso="Desistir? O pedido fica registrado como desistência. Você pode fazer outro depois."
                aoConfirmar={async () => {
                  const r = await desistirDoPedido(pedido.id)
                  if (r.erro !== null) setErro(r.erro)
                  else concluido('Pedido encerrado por desistência.')
                }}
              />
            </section>
          )
          const cabecalho = (
            <CabecalhoTela
              titulo={
                <>
                  <span className="so-computador">Meu pedido de associação</span>
                  <span className="so-celular">Meu pedido</span>
                </>
              }
              sub={<span className="so-computador">{enviadoEm}</span>}
            />
          )

          if (pedido.situacao === 'recusado' || pedido.situacao === 'desistiu') {
            return (
              <>
                {cabecalho}
                <Mensagem sucesso={mensagem} erro={erro} />
                <FaixaDeAviso area={pedido.situacao === 'recusado' ? 'pessoas' : 'assembleias'} icone="x">
                  {pedido.situacao === 'recusado' ? (
                    <>
                      <strong>Pedido recusado.</strong> Motivo: {pedido.motivo_recusa ?? '—'}
                    </>
                  ) : (
                    <>
                      <strong>Pedido encerrado por desistência.</strong> Você pode fazer outro pedido quando quiser.
                    </>
                  )}
                </FaixaDeAviso>
                <div className="acoes">
                  <button type="button" className="botao botao-largo-celular" onClick={() => setNovoPedido(true)}>
                    Fazer um novo pedido
                  </button>
                </div>
              </>
            )
          }

          if (pedido.situacao === 'pendencia') {
            const aCorrigir = oQueCorrigir(pedido)
            return (
              <>
                {cabecalho}
                <Mensagem sucesso={mensagem} erro={erro} />
                <div className="meu-pedido-colunas meu-pedido-pendencia">
                  <div className="meu-pedido-principal">{lista}</div>
                  <div className="meu-pedido-lado">
                    <FaixaDeAviso area="pessoas" icone="alerta">
                      {textoDaPendencia(pedido)}
                    </FaixaDeAviso>
                    <CorrigirOPedido
                      pessoaId={pessoaId}
                      pedido={pedido}
                      titulos={titulos}
                      igrejas={igrejas}
                      dadosPessoa={pessoa}
                      aCorrigir={aCorrigir}
                      aoEnviar={concluido}
                    />
                    <NotaComIcone icone="sino" className="so-computador">
                      O aviso chegou no sino. Quando você mandar, a secretaria confere de novo só{' '}
                      {aCorrigir.length > 1 ? 'estes itens' : 'este item'}.
                    </NotaComIcone>
                  </div>
                </div>
                {desistir}
              </>
            )
          }

          // enviado ou esperando: durante a carga, a lista e os passos
          if (naCarga) {
            return (
              <>
                {cabecalho}
                <Mensagem sucesso={mensagem} erro={erro} />
                <div className="meu-pedido-colunas">
                  <div className="meu-pedido-principal">{lista}</div>
                  <div className="meu-pedido-lado">
                    <section className="bloco" aria-labelledby="titulo-passos">
                      <h2 id="titulo-passos">Os passos</h2>
                      <PassosEmTrilho passos={passos} />
                    </section>
                    <NotaComIcone icone="conversa">Se faltar alguma coisa, a secretaria avisa aqui e você corrige só aquele item.</NotaComIcone>
                  </div>
                </div>
                {desistir}
              </>
            )
          }
          // depois da data: o caminho do estatuto, em 4 passos
          return (
            <>
              {cabecalho}
              <Mensagem sucesso={mensagem} erro={erro} />
              <div className="meu-pedido-colunas meu-pedido-depois">
                <section className="bloco meu-pedido-principal" aria-labelledby="titulo-passos">
                  <div className="titulo-com-selo">
                    <h2 id="titulo-passos">Os passos</h2>
                    <span className="so-computador">
                      <Selo tipo="analise">{pedido.situacao === 'aguardando_assembleia' ? 'Esperando a assembleia' : 'Em análise'}</Selo>
                    </span>
                  </div>
                  <PassosEmTrilho passos={passos} />
                </section>
                <div className="meu-pedido-lado">
                  <FaixaDeAviso area="eventos" icone="relogio">
                    O cadastro de fundação terminou{fimDaCarga ? ` em ${formatarData(fimDaCarga)}` : ''}. Desde então, quem pede
                    entra pelo caminho do estatuto: a secretaria confere e a assembleia aprova (Art. 7º).
                  </FaixaDeAviso>
                  <NotaComIcone icone="sino" className="so-computador">
                    {/* a convocação da AGO só vai no sino aos associados ativos (portão do #154, 14/12/2026) */}
                    Você recebe no sino a resposta da secretaria e a da assembleia.
                  </NotaComIcone>
                </div>
              </div>
              {pedido.situacao === 'enviado' && lista}
              {desistir}
            </>
          )
        }}
      </MostrarCarga>
    </div>
  )
}

// ---------------------------------------------------------------------
// O "Enviado" (13.9): a resposta chega aqui e no sino
// ---------------------------------------------------------------------

function PedidoEnviado({ passos, cargaAberta }: { passos: readonly PassoDoPedido[]; cargaAberta: boolean }) {
  // na reunião: "hoje, ..." e a secretaria confere "aqui na reunião, em poucos minutos" (o desenho)
  const doEnviado = cargaAberta
    ? passos.map((p, i) =>
        i === 0 ? { ...p, detalhe: `hoje, ${p.detalhe}` } : p.estado === 'agora' ? { ...p, detalhe: 'aqui na reunião, em poucos minutos' } : p,
      )
    : passos
  return (
    <div className="pedido-enviado">
      <section className="bloco pedido-enviado-mensagem" aria-labelledby="titulo-enviado">
        <span className="bola-ok bola-ok-grande" aria-hidden="true">
          <Icone nome="check" tamanho={30} traco={3} />
        </span>
        <h1 id="titulo-enviado">Pedido enviado!</h1>
        <p>
          Pode guardar o celular. A resposta aparece aqui e no sino <Icone nome="sino" tamanho={16} />
          {cargaAberta ? ', ainda hoje.' : '.'}
        </p>
      </section>
      <div className="pedido-enviado-lado">
        <section className="bloco" aria-labelledby="titulo-proximos">
          <h2 id="titulo-proximos" className="titulo-so-computador">
            Os próximos passos
          </h2>
          <PassosEmTrilho passos={doEnviado} />
        </section>
        <NotaComIcone icone="conversa">Se faltar alguma coisa, a secretaria avisa aqui e você corrige só aquele item.</NotaComIcone>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------
// Aprovado (13.10): o número, o que muda e o recado da secretaria (também no Início, nos 7 dias seguintes)
// ---------------------------------------------------------------------

export function BoasVindas({ pedido, recado }: { pedido: Pedido; recado: NotaDaSecretaria | null }) {
  const quando = pedido.decisao_em ? formatarDataDeInstante(pedido.decisao_em) : null
  const numero = pedido.associado?.numero_registro
  const naCarga = aprovadoNaCargaInicial(pedido)
  return (
    <div className="boas-vindas-tela">
      <section className="boas-vindas" aria-labelledby="titulo-boas-vindas">
        <span className="boas-vindas-rotulo">Pedido aprovado{quando ? ` · ${quando}` : ''}</span>
        <h1 id="titulo-boas-vindas">Bem-vindo ao COMEP!</h1>
        <p>
          {numero !== undefined ? (
            <>
              Você é o associado <strong>nº {numeroDoRegistro(numero)}</strong>
            </>
          ) : (
            'Você é associado'
          )}
          {naCarga
            ? `, associado anterior ao sistema (Estatuto, Art. 7º, a)${quando ? `, desde ${quando}` : ''}.`
            : `, aprovado na Assembleia Ordinária de ${formatarData(pedido.assembleia_data)}.`}
        </p>
      </section>
      <div className={recado ? 'boas-vindas-colunas' : undefined}>
        <section className="bloco" aria-labelledby="titulo-o-que-muda">
          <h2 id="titulo-o-que-muda">O que muda agora</h2>
          <ul className="linhas-com-icone">
            <li>
              <Icone nome="grade" tamanho={18} />
              <span>O sistema se abre: Meu perfil, Minhas mensalidades e os módulos do COMEP.</span>
            </li>
            <li>
              <Icone nome="texto" tamanho={18} />
              <span>O termo de uso de dados aparece no próximo acesso.</span>
            </li>
          </ul>
        </section>
        {recado && (
          <section className="bloco recado-da-secretaria" aria-labelledby="titulo-recado">
            <span className="rotulo-area" id="titulo-recado">
              Recado da secretaria
            </span>
            <p>"{recado.texto}"</p>
            {recado.autor?.nome && <span className="detalhe">{recado.autor.nome}, secretaria</span>}
          </section>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------
// O que a secretaria conferiu, item por item
// ---------------------------------------------------------------------

/**
 * O que o candidato manda de novo: os itens recusados e o documento que ainda não veio. A pendência só com a mensagem
 * (sem item recusado) abre os dados e a igreja, para ele corrigir o que a mensagem diz.
 */
function oQueCorrigir(pedido: Pedido): ItemPedido[] {
  const recusados = pedido.itens.filter((i) => i.situacao === 'recusado').map((i) => i.item)
  if (!pedido.comprovante_caminho && !recusados.includes('comprovante')) recusados.push('comprovante')
  return recusados.length > 0 ? recusados : ['dados_pessoais', 'igreja_titulo']
}

const NOME_NA_FAIXA: Record<ItemPedido, string> = {
  dados_pessoais: 'os dados pessoais',
  igreja_titulo: 'a igreja e o título',
  foto: 'a foto do rosto',
  comprovante: 'o documento do título',
}

/** "Um item voltou: o documento do título. A foto ficou tremida... Mande de novo: só este item." */
function textoDaPendencia(pedido: Pedido) {
  const recusados = pedido.itens.filter((i) => i.situacao === 'recusado')
  if (recusados.length === 0) {
    // o pedido enviado sem o documento do título (27/11/2026), ou a secretaria que devolveu só com a mensagem
    return pedido.comprovante_caminho ? (
      <>
        <strong>A secretaria pediu uma correção.</strong> {pedido.mensagem_pendencia}
      </>
    ) : (
      <>
        <strong>Falta o documento do título.</strong> Fotografe a credencial da denominação ou o certificado de consagração e
        mande por aqui.
      </>
    )
  }
  const nomes = recusados.map((i) => NOME_NA_FAIXA[i.item])
  const motivos = recusados.map((i) => i.motivo?.trim()).filter(Boolean)
  return (
    <>
      <strong>{recusados.length === 1 ? 'Um item voltou:' : `${recusados.length} itens voltaram:`}</strong> {nomes.join(' e ')}.{' '}
      {motivos.length > 0 && `${motivos.join(' ')} `}
      {recusados.length === 1 ? 'Mande de novo: só este item.' : 'Mande de novo: só estes itens.'}
    </>
  )
}

type LinhaDoItem = { nome: string; detalhe: string; recusado: boolean; selo: { tipo: TipoSelo; texto: string } }

function linhasDoPedido(pedido: Pedido, pessoa: MeusDadosBasicos): LinhaDoItem[] {
  const conferido = (item: ItemPedido) => pedido.itens.find((i) => i.item === item)
  const selo = (item: ItemPedido, feminino = false): LinhaDoItem['selo'] => {
    const c = conferido(item)
    if (c?.situacao === 'aprovado') return { tipo: 'aprovado', texto: feminino ? 'Aprovada' : 'Aprovado' }
    if (c?.situacao === 'recusado') return { tipo: 'recusado', texto: 'Voltou' }
    return { tipo: 'analise', texto: 'Conferindo' }
  }
  const motivo = (item: ItemPedido) => {
    const c = conferido(item)
    return c?.situacao === 'recusado' ? (c.motivo?.trim() || 'Voltou: corrija e mande de novo.') : null
  }
  const desde = anoDoDesde(pedido.titulo_desde)
  const igreja = pedido.igreja?.nome ?? (pedido.igreja_informada ? `${pedido.igreja_informada} (escrita por você)` : '')
  const titulo = [pedido.titulo?.nome, desde && `desde ${desde}`].filter(Boolean).join(' ')
  const cpf = cpfMascarado(pessoa.cpf)
  const linha = (nome: string, item: ItemPedido, normal: string, feminino = false): LinhaDoItem => ({
    nome,
    detalhe: motivo(item) ?? normal,
    recusado: motivo(item) !== null,
    selo: selo(item, feminino),
  })
  return [
    linha('Dados pessoais', 'dados_pessoais', [pessoa.nome, cpf && `CPF ${cpf}`].filter(Boolean).join(' · ')),
    linha('Igreja e título', 'igreja_titulo', [titulo, igreja].filter(Boolean).join(' · ')),
    pedido.foto_caminho
      ? linha('Foto do rosto', 'foto', quandoAFotoVeio(pedido.foto_caminho, pedido.enviado_em ?? pedido.criado_em), true)
      : { nome: 'Foto do rosto', detalhe: 'ainda não mandou: pode mandar depois', recusado: false, selo: { tipo: 'analise', texto: 'Depois' } },
    pedido.comprovante_caminho
      ? linha('O documento do título', 'comprovante', 'a credencial ou o certificado de consagração')
      : { nome: 'O documento do título', detalhe: 'ainda não mandou', recusado: true, selo: { tipo: 'recusado', texto: 'Falta' } },
  ]
}

function OQueASecretariaConferiu({ pedido, pessoa }: { pedido: Pedido; pessoa: MeusDadosBasicos }) {
  return (
    <section className="bloco lista-conferida" aria-labelledby="titulo-conferido">
      <h2 id="titulo-conferido">O que a secretaria conferiu</h2>
      <ul>
        {linhasDoPedido(pedido, pessoa).map((linha) => (
          <li key={linha.nome}>
            <span className="lista-conferida-texto">
              <strong>{linha.nome}</strong>
              <span className={linha.recusado ? 'texto-voltou' : undefined}>{linha.detalhe}</span>
            </span>
            <Selo tipo={linha.selo.tipo}>{linha.selo.texto}</Selo>
          </li>
        ))}
      </ul>
    </section>
  )
}
