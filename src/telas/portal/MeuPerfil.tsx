import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Aviso, BotaoConfirmar, Carregando, ErroDaConta, Mensagem, MensagemNoCartao, MostrarCarga, ParteQueFaltou } from '../../componentes/Basicos'
import { CampoDaPessoa, CamposIdentidade } from '../../componentes/CamposIdentidade'
import { BotaoFoto, FotoDaPessoa } from '../../componentes/FotoDaPessoa'
import { Icone, Ladrilho } from '../../componentes/Icone'
import { PendenciasCredencial } from '../../componentes/PendenciasCredencial'
import { AbasDaTela, CabecalhoTela, Chip } from '../../componentes/Telas'
import {
  buscarFicha,
  NOME_DA_FORMA_ADMISSAO,
  NOME_DA_SITUACAO,
  SUGESTOES_FUNCAO,
  type FichaAssociado,
} from '../../dados/associados'
import { igrejasParaEscolher, listarTitulos } from '../../dados/cadastros'
import { ok } from '../../dados/cliente'
import { formatarReais, listarValores, NOME_DA_CATEGORIA, type ValorContribuicao } from '../../dados/configuracoes'
import { buscarConfigCredencial, type IdentidadeGravada } from '../../dados/credencial'
import { minhasFaltas, type MinhasFaltas } from '../../dados/encontros'
import { situacaoDe, type SituacaoContribuicao } from '../../dados/financeiro'
import { listarPedidosCorrecao } from '../../dados/igrejas'
import { igrejaALigarDe, type MinistroALigar } from '../../dados/ministrosALigar'
import { PreferenciasDeAvisos } from '../avisos/AvisosNoCelular'
import { plural } from '../financeiro/util'
import { FaixaDeAviso } from '../pedido/PecasDoPedido'
import { BotaoTenhoUmCodigo } from '../pedido/TenhoUmCodigo'
import { MinhaPrivacidadeAba, MinhaSeguranca, SAIR_DOS_OUTROS } from '../privacidade/Privacidade'
import { FormCorrecao, QueDadoPedeDocumento, type DadoCorrigivel } from './FormCorrecao'
import { ResumoDaCorrecao, SeloDaCorrecao } from './PedidosCorrecao'
import { atualizarMeusDados } from '../../dados/pedidos'
import { NOME_DO_PERFIL, type Perfil } from '../../dados/perfis'
import { PrivacidadeDoPedido } from '../privacidade/PrivacidadeDoPedido'
import { ABAS_ASSOCIADO, ABAS_SEM_CADASTRO } from './abasDoPerfil'
import {
  buscarMeusDados,
  cancelarTroca,
  minhasTrocas,
  NOME_DA_SITUACAO_TROCA,
  pedirTrocaDeIgreja,
  trocarMinhaSenha,
  type MeusDadosCompletos,
} from '../../dados/portal'
import { sairDosOutrosAparelhos } from '../../dados/autenticacao'
import { desligarOsOutros } from '../../estado/avisosNoAparelho'
import { useSessao } from '../../estado/contexto'
import { buscasDoBloco } from '../../estado/resumos'
import { useCarregar } from '../../estado/useCarregar'
import { useNaTrilha } from '../../estado/trilha'
import type { IgrejaAchada } from '../../dados/buscaDeIgreja'
import { CampoBuscaDeIgreja } from '../igrejas/BuscaDeIgreja'
import { useBuscaDeIgreja } from '../igrejas/useBuscaDeIgreja'
import { formatarData, formatarDataDeInstante, hojeIso } from '../../utilitarios/formatos'
import { O_DADO } from '../../utilitarios/correcao'
import { erroDaIdentidade, identidadeInicial, identidadeParaGravar, type Identidade } from '../../utilitarios/identidade'
import { formatarDesde } from '../../utilitarios/desdeDoTitulo'
import { prazoDoSelo, regularizacaoNoPerfil } from '../../utilitarios/ministroEmRegularizacao'
import { semInvisiveis, TAMANHO_DO_NOME, TAMANHO_DO_TELEFONE } from '../../utilitarios/textoLimpo'
import { funcaoSemRepetir } from '../../utilitarios/funcaoNoVinculo'
import { telefoneFormatado } from '../../utilitarios/whatsapp'

// /meu-perfil — telas novas (Fase 5.5): a ficha com abas (aprovada: "a ficha com todas as abas").
// Cada aba tem endereço próprio: /meu-perfil (Meus dados), /meu-perfil/comep, /igreja, /senha, /avisos e /correcoes.
// Cada parte busca o que é só dela (issue #181): a falha de uma busca avisa ali, com o "Tentar de novo", e não derruba as
// outras abas. A recarga que falha deixa a tela como estava, com a mensagem do que foi salvo.

const CORRECOES = '/meu-perfil/correcoes'
/** As abas que não usam o cadastro: abrem mesmo quando ele não chega. */
const SEM_O_CADASTRO = ['senha', 'seguranca', 'privacidade', 'avisos']

type Retorno = { sucesso?: string; erro?: string }
type Concluir = (r: { erro: string | null }, sucesso: string) => boolean

export function MeuPerfil() {
  const { estado, recarregarConta } = useSessao()
  const { aba = 'dados' } = useParams()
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
  return <Conteudo key={pessoaId} pessoaId={pessoaId} perfis={perfis} email={estado.sessao.email} aba={aba} />
}

function Conteudo({ pessoaId, perfis, email, aba }: { pessoaId: string; perfis: Perfil[]; email: string | null; aba: string }) {
  const { recarregarConta } = useSessao()
  const [retorno, setRetorno] = useState<Retorno>({})
  const [carga, recarregar, ajustar] = useCarregar(
    async () => {
      const { buscar, falta } = buscasDoBloco()
      const [dados, ficha, situacao, aLigar] = await Promise.all([
        buscarMeusDados(pessoaId),
        buscarFicha(pessoaId),
        buscar(true, 'a situação da contribuição', () => situacaoDe(pessoaId)),
        // o ministro aprovado com a igreja só escrita: o selo "Em regularização"
        buscar(true, 'a regularização da igreja', () => igrejaALigarDe(pessoaId)),
      ])
      if (dados.erro !== null) return dados
      if (ficha.erro !== null) return ficha
      return ok({ dados: dados.dados, ficha: ficha.dados, situacao, aLigar, falta: falta() })
    },
    { manterNaFalhaDaRecarga: true },
  )

  const formulario = useFormularioDosDados(pessoaId, (gravado) => {
    if (gravado) {
      ajustar((c) => ({ ...c, dados: { ...c.dados, ...gravado } }))
      recarregarConta({ manterNaFalha: true })
    }
    recarregar()
  })

  // a mensagem da foto, junto dela no alto; trocou de aba, não vale mais
  const [abaDaMensagem, setAbaDaMensagem] = useState(aba)
  const mensagem = abaDaMensagem === aba ? retorno : {}

  const concluir: Concluir = (r, sucesso) => {
    setRetorno(r.erro !== null ? { erro: r.erro } : { sucesso })
    setAbaDaMensagem(aba)
    if (r.erro === null) recarregar()
    return r.erro === null
  }

  // sem o cadastro, não se sabe se é associado: as abas saem pelo perfil
  const associado = carga.situacao === 'ok' ? carga.dados.ficha !== null : perfis.includes('ministro')

  return (
    <div className="tela-nova">
      <CabecalhoTela titulo="Meu perfil" visivel={false} />
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {({ dados, ficha, situacao, aLigar, falta }) => (
          <>
            <CabecalhoPerfil dados={dados} email={email} ficha={ficha} situacao={situacao} aLigar={aLigar} concluir={concluir} />
            <Mensagem sucesso={mensagem.sucesso} erro={mensagem.erro} />
            <ParteQueFaltou {...falta} recarregar={recarregar} />
            {aLigar && (
              <FaixaDeAviso area="eventos" icone="relogio">
                {regularizacaoNoPerfil(aLigar)}
              </FaixaDeAviso>
            )}
          </>
        )}
      </MostrarCarga>
      {carga.situacao !== 'carregando' && (
        <>
          <AbasDaTela rotulo="Partes do meu perfil" abas={associado ? ABAS_ASSOCIADO : ABAS_SEM_CADASTRO} />
          {SEM_O_CADASTRO.includes(aba) ? (
            aba === 'privacidade' ? (
              // quem ainda não é do COMEP: a aba mais curta, com o apagar (23.7)
              !associado && perfis.length === 0 ? (
                <PrivacidadeDoPedido pessoaId={pessoaId} />
              ) : (
                <MinhaPrivacidadeAba />
              )
            ) : aba === 'avisos' ? (
              <PreferenciasDeAvisos pessoaId={pessoaId} pastor={perfis.includes('presidente_igreja')} />
            ) : (
              // parte 13: a senha fica em Segurança (o endereço antigo, /meu-perfil/senha, continua valendo)
              <MinhaSeguranca trocarSenha={<TrocarSenha email={email} />} />
            )
          ) : (
            carga.situacao === 'ok' && (
              <AbaDoCadastro {...carga.dados} aba={aba} perfis={perfis} email={email} formulario={formulario} />
            )
          )}
        </>
      )}
    </div>
  )
}

/** As abas que mostram o cadastro da pessoa. Quem ainda não é associado só tem a "Meus dados". */
function AbaDoCadastro({
  aba,
  dados,
  ficha,
  situacao,
  perfis,
  email,
  formulario,
}: {
  aba: string
  dados: MeusDadosCompletos
  ficha: FichaAssociado | null
  situacao: SituacaoContribuicao | null
  perfis: Perfil[]
  email: string | null
  formulario: FormularioDosDados
}) {
  if (ficha && aba === 'comep') return <NoComep ficha={ficha} situacao={situacao} perfis={perfis} />
  if (ficha && aba === 'igreja') return <MinhaIgrejaEHistorico ficha={ficha} />
  if (ficha && aba === 'correcoes') return <MinhasCorrecoes dados={dados} ficha={ficha} />
  if (!ficha) return <AindaSemFicha dados={dados} email={email} formulario={formulario} />
  return (
    <>
      <MeusDados dados={dados} email={email} nomeTravado={ficha.associado.situacao === 'ativo'} temCorrecoes formulario={formulario} />
      <PendenciasCredencial pendencias={ficha.pendencias} propria verEm="/minha-credencial" />
    </>
  )
}

/**
 * "Meus dados" de quem ainda não é associado (13.15): primeiro o convite e o "Tenho um código", de quem já é associado e abriu
 * uma conta sozinho; ao lado, o resumo dos dados, que abre o formulário.
 */
function AindaSemFicha({ dados, email, formulario }: { dados: MeusDadosCompletos; email: string | null; formulario: FormularioDosDados }) {
  // a gravação a caminho, ou o que não deu certo, fica à vista também depois de trocar de aba e voltar
  const [mudando, setMudando] = useState(formulario.enviando || formulario.retorno.erro !== undefined)
  return (
    <>
      {mudando && <MeusDados dados={dados} email={email} nomeTravado={false} temCorrecoes={false} formulario={formulario} />}
      <div className={mudando ? undefined : 'acesso-colunas'}>
        <section className="bloco" aria-labelledby="titulo-ainda-nao">
          <h2 id="titulo-ainda-nao">Você ainda não é associado</h2>
          <p>Quer se associar? Faça ou acompanhe o seu pedido.</p>
          <Link to="/meu-pedido" className="link-forte">
            Ver o meu pedido →
          </Link>
          <div className="ja-e-associado">
            <p>
              <strong>Já é associado, e a sua ficha não aparece aqui?</strong> Peça um código à secretaria e use neste botão.
            </p>
            <BotaoTenhoUmCodigo />
          </div>
        </section>
        {!mudando && (
          <section className="bloco" aria-labelledby="titulo-resumo">
            <h2 id="titulo-resumo">Meus dados</h2>
            <dl className="definicoes">
              <dt>Nome</dt>
              <dd>{dados.nome}</dd>
              <dt>Telefone</dt>
              <dd>{dados.telefone ? telefoneFormatado(dados.telefone) : 'Não informado'}</dd>
              <dt>E-mail</dt>
              <dd>{email ?? 'Não informado'}</dd>
            </dl>
            <button type="button" className="botao botao-secundario botao-largo-celular acesso-botao" onClick={() => setMudando(true)}>
              Mudar os meus dados
            </button>
          </section>
        )}
      </div>
    </>
  )
}

// ---------------------------------------------------------------------
// O alto da ficha: a foto, o nome, a igreja e as etiquetas (em dia, título, nº)
// ---------------------------------------------------------------------

function CabecalhoPerfil({
  dados,
  email,
  ficha,
  situacao,
  aLigar,
  concluir,
}: {
  dados: MeusDadosCompletos
  email: string | null
  ficha: FichaAssociado | null
  situacao: SituacaoContribuicao | null
  /** a igreja que ele escreveu no pedido e a secretaria ainda não ligou (null quando não está em regularização) */
  aLigar: MinistroALigar | null
  concluir: Concluir
}) {
  const atual = ficha?.vinculos.find((v) => v.fim === null)
  const linhaIgreja = [atual?.funcao, atual?.igreja?.nome].filter(Boolean).join(' · ')
  return (
    <section className="bloco cabecalho-perfil" aria-label="Seus dados principais">
      <FotoDaPessoa caminho={dados.foto_caminho} nome={dados.nome} largura={72} />
      <div className="cabecalho-perfil-texto">
        <strong className="cabecalho-perfil-nome">{dados.nome}</strong>
        {linhaIgreja && <span className="cabecalho-perfil-igreja">{linhaIgreja}</span>}
        {!ficha && email && <span className="cabecalho-perfil-igreja">{email}</span>}
        {ficha && (
          <span className="chips">
            {situacao && (situacao.em_dia ? <Chip area="financas">Em dia</Chip> : <Chip area="pessoas">Em atraso</Chip>)}
            {ficha.associado.titulo && <Chip area="assembleias">{ficha.associado.titulo}</Chip>}
            <Chip area="pessoas">Nº {String(ficha.associado.numero_registro).padStart(4, '0')}</Chip>
            {aLigar && (
              <span title={prazoDoSelo(aLigar)}>
                <Chip area="eventos">Em regularização</Chip>
              </span>
            )}
          </span>
        )}
      </div>
      <BotaoFoto pessoaId={dados.id} propria temFoto={dados.foto_caminho !== null} concluir={concluir} />
    </section>
  )
}

// ---------------------------------------------------------------------
// Aba "Meus dados"
// ---------------------------------------------------------------------

type Digitado = Partial<Identidade & { nome: string; telefone: string }>
type DadosQueMudam = Partial<Pick<MeusDadosCompletos, 'nome' | 'telefone'> & IdentidadeGravada>
type EstadoDoFormulario = { digitado: Digitado; enviando: boolean; retorno: Retorno }
type FormularioDosDados = ReturnType<typeof useFormularioDosDados>

const EM_BRANCO: EstadoDoFormulario = { digitado: {}, enviando: false, retorno: {} }

/**
 * O formulário de "Meus dados" mora fora da aba: quem sai dela com a gravação a caminho volta e acha o que está indo, e a
 * resposta. Guarda só o que a pessoa escreveu; o resto mostra o dado de agora (portão da #181, I-1). Depois de gravar, com
 * acerto (o que foi gravado) ou com erro (null), o `aoResponder` confere no banco.
 */
function useFormularioDosDados(pessoaId: string, aoResponder: (gravado: DadosQueMudam | null) => void) {
  const [estado, mudar] = useState(EM_BRANCO)

  async function salvar(mudou: DadosQueMudam) {
    const enviado = estado.digitado
    mudar((antes) => ({ ...antes, enviando: true, retorno: {} }))
    const { nome, telefone, ...identidade } = mudou
    const { erro } = await atualizarMeusDados(pessoaId, nome, telefone, identidade)
    mudar(({ digitado }) =>
      erro !== null
        ? { digitado, enviando: false, retorno: { erro } }
        : {
            // o que ela escreveu enquanto gravava continua
            digitado: Object.fromEntries(Object.entries(digitado).filter(([campo, valor]) => enviado[campo as keyof Digitado] !== valor)),
            enviando: false,
            retorno: { sucesso: 'Seus dados foram salvos.' },
          },
    )
    aoResponder(erro === null ? mudou : null)
  }
  return { ...estado, mudar, salvar }
}

/** O que vai ao banco: só o que a pessoa mudou (o que está na tela pode não ser mais o gravado). */
function oQueMudou(digitado: Digitado, dados: MeusDadosCompletos): DadosQueMudam {
  const nome = digitado.nome === undefined ? dados.nome : semInvisiveis(digitado.nome)
  const telefone = digitado.telefone === undefined ? dados.telefone : semInvisiveis(digitado.telefone) || null
  return {
    ...(nome !== dados.nome && { nome }),
    ...(telefone !== dados.telefone && { telefone }),
    ...identidadeParaGravar({ ...identidadeInicial(dados), ...digitado }, dados, false),
  }
}

function MeusDados({
  dados,
  email,
  nomeTravado,
  temCorrecoes,
  formulario,
}: {
  dados: MeusDadosCompletos
  email: string | null
  /** associado ativo: o nome vai na credencial e só a secretaria corrige */
  nomeTravado: boolean
  /** quem tem cadastro de ministro tem a aba Correções (sem cadastro, nada está na credencial) */
  temCorrecoes: boolean
  formulario: FormularioDosDados
}) {
  const { digitado, enviando, retorno, mudar, salvar } = formulario
  const corrigirEm = temCorrecoes ? CORRECOES : undefined
  // o CPF e a filiação já gravados ficam travados: ali vale o banco, e não o que foi escrito
  const identidade = identidadeInicial(dados)
  for (const campo of ['cpf', 'nome_pai', 'nome_mae'] as const) if (dados[campo] === null) identidade[campo] = digitado[campo] ?? ''

  // saiu da aba: o que não foi salvo se perde, e a mensagem não vale mais (a gravação a caminho continua)
  useEffect(() => () => mudar((antes) => (antes.enviando ? antes : EM_BRANCO)), [mudar])

  const escrever = (novo: Digitado) => mudar((antes) => ({ ...antes, digitado: { ...antes.digitado, ...novo } }))
  const responder = (retorno: Retorno) => mudar((antes) => ({ ...antes, retorno }))

  function enviar() {
    const invalido = erroDaIdentidade(identidade, false)
    if (invalido) return responder({ erro: invalido })
    const mudou = oQueMudou(digitado, dados)
    if (Object.keys(mudou).length === 0) return responder({ sucesso: 'Você não mudou nada: não há o que salvar.' })
    void salvar(mudou)
  }

  return (
    <section className="aba-conteudo" aria-labelledby="titulo-meus-dados">
      <h2 id="titulo-meus-dados" className="somente-leitor">
        Meus dados
      </h2>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          enviar()
        }}
      >
        <div className="grade-form">
          <CampoDaPessoa
            rotulo="Nome completo"
            corrigirEm={corrigirEm}
            required
            maxLength={TAMANHO_DO_NOME}
            value={digitado.nome ?? dados.nome}
            disabled={nomeTravado}
            onChange={(e) => escrever({ nome: e.target.value })}
          />
          <label>
            E-mail de login
            <input type="email" value={email ?? ''} disabled />
          </label>
          <label>
            Telefone (WhatsApp)
            <input
              type="tel"
              maxLength={TAMANHO_DO_TELEFONE}
              value={digitado.telefone ?? dados.telefone ?? ''}
              onChange={(e) => escrever({ telefone: e.target.value })}
            />
          </label>
          <CamposIdentidade valor={identidade} gravada={dados} aoMudar={escrever} corrigirEm={corrigirEm} />
        </div>
        <p className="detalhe">
          Pela LGPD, você pode ver e corrigir os seus dados aqui.
          {temCorrecoes && (
            <>
              {' '}
              O que vai na credencial e já foi preenchido, a secretaria corrige: peça na aba{' '}
              <Link to={CORRECOES}>Correções</Link>.
            </>
          )}
        </p>
        <div className="acoes">
          <button type="submit" className="botao" disabled={enviando}>
            Salvar meus dados
          </button>
        </div>
        <MensagemNoCartao sucesso={retorno.sucesso} erro={retorno.erro} />
      </form>
    </section>
  )
}

// ---------------------------------------------------------------------
// Aba "No COMEP": a situação em detalhe
// ---------------------------------------------------------------------

async function buscarNoComep() {
  const { buscar, falta } = buscasDoBloco()
  const [valores, faltas, config] = await Promise.all([
    buscar(true, 'os valores da contribuição', listarValores),
    buscar(true, 'as faltas às assembleias', minhasFaltas),
    buscar(true, 'a validade da credencial', buscarConfigCredencial),
  ])
  return ok({ valores: valores?.vigentes ?? [], faltas, fimMandato: config?.fim_mandato ?? null, falta: falta() })
}

function NoComep(props: { ficha: FichaAssociado; situacao: SituacaoContribuicao | null; perfis: Perfil[] }) {
  const [carga, recarregar] = useCarregar(buscarNoComep)
  return (
    <MostrarCarga carga={carga} recarregar={recarregar}>
      {({ falta, ...resto }) => (
        <>
          <ParteQueFaltou {...falta} recarregar={recarregar} />
          <SituacaoNoComep {...props} {...resto} />
        </>
      )}
    </MostrarCarga>
  )
}

function SituacaoNoComep({
  ficha,
  valores,
  situacao,
  faltas,
  fimMandato,
  perfis,
}: {
  ficha: FichaAssociado
  valores: ValorContribuicao[]
  situacao: SituacaoContribuicao | null
  faltas: MinhasFaltas | null
  fimMandato: string | null
  perfis: Perfil[]
}) {
  const { associado } = ficha
  const valor = (tipo: ValorContribuicao['tipo']) =>
    valores.find((v) => v.categoria === associado.categoria_contribuicao && v.tipo === tipo)
  const mensal = valor('mensal')
  const anual = valor('anual')
  const tituloAtual = ficha.titulos[ficha.titulos.length - 1]

  return (
    <div className="duas-colunas">
      <section className="bloco" aria-labelledby="titulo-no-comep">
        <h2 id="titulo-no-comep">A sua situação no COMEP</h2>
        <dl className="definicoes definicoes-fortes">
          <dt>Nº de registro</dt>
          <dd>{String(associado.numero_registro).padStart(4, '0')}</dd>
          <dt>Situação</dt>
          <dd>
            {NOME_DA_SITUACAO[associado.situacao]}
            {situacao && (situacao.em_dia ? ' · em dia' : ' · contribuição em atraso')}
            {associado.jubilado && ' · jubilado'}
          </dd>
          <dt>Admissão</dt>
          <dd>
            {associado.admitido_em ? formatarData(associado.admitido_em) : 'Sem data'} ·{' '}
            {NOME_DA_FORMA_ADMISSAO[associado.forma_admissao].toLowerCase()}
          </dd>
          <dt>Título</dt>
          <dd>
            {associado.titulo ?? 'Não informado'}
            {tituloAtual?.desde && ` · desde ${formatarData(tituloAtual.desde).slice(-4)}`}
          </dd>
          <dt>Contribuição</dt>
          <dd>
            {NOME_DA_CATEGORIA[associado.categoria_contribuicao]}
            {mensal && anual && ` — ${formatarReais(mensal.valor)} por mês ou ${formatarReais(anual.valor)} por ano`}
          </dd>
          <dt>Credencial</dt>
          <dd>
            {ficha.pendencias.length > 0
              ? `falta completar (${ficha.pendencias.length})`
              : fimMandato
                ? `válida até ${formatarData(fimMandato)}`
                : 'completa'}
          </dd>
          {faltas && (
            <>
              <dt>Faltas às assembleias</dt>
              <dd>
                {faltas.faltas_seguidas === 0
                  ? 'nenhuma seguida'
                  : faltas.faltas_seguidas === 1
                    ? '1 falta sem justificativa aceita'
                    : `${faltas.faltas_seguidas} seguidas, sem justificativa aceita`}
              </dd>
            </>
          )}
          <dt>Perfis no sistema</dt>
          <dd>{perfis.length > 0 ? perfis.map((p) => NOME_DO_PERFIL[p]).join(', ') : 'nenhum'}</dd>
        </dl>
        {ficha.titulos.length > 1 && (
          <>
            <h3>Histórico de títulos</h3>
            <ol className="historico">
              {ficha.titulos.map((t) => (
                <li key={t.id}>
                  {t.titulo?.nome}
                  {t.desde && ` — desde ${formatarDesde(t.desde)}`}
                </li>
              ))}
            </ol>
          </>
        )}
      </section>
      <div className="coluna-atalhos">
        <Link to="/minhas-mensalidades" className="bloco atalho-bloco">
          <Ladrilho area="financas" icone="mensalidade" tamanho={40} />
          <span>
            <strong>Minhas mensalidades</strong>
            <span>
              {!situacao
                ? 'Ver as contribuições'
                : situacao.em_dia
                  ? 'Em dia'
                  : `Em atraso: ${plural(situacao.cobrancas_vencidas, 'contribuição vencida', 'contribuições vencidas')}`}
            </span>
          </span>
          <Icone nome="seta" />
        </Link>
        <Link to="/minha-credencial" className="bloco atalho-bloco">
          <Ladrilho area="pessoas" icone="credencial" tamanho={40} />
          <span>
            <strong>Minha credencial</strong>
            <span>{fimMandato ? `Válida até ${formatarData(fimMandato)}` : 'Digital e impressão'}</span>
          </span>
          <Icone nome="seta" />
        </Link>
        <p className="detalhe">
          Algum dado errado? Peça a correção na aba <Link to={CORRECOES}>Correções</Link>.
        </p>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------
// Aba "Minha igreja": as igrejas (histórico) e o pedido de troca
// ---------------------------------------------------------------------

/**
 * A aba "Minha igreja": a igreja de hoje e a troca (rodada 39, tela 9.26, parte 4, aprovada em 08/12/2026). Sai a lista
 * comprida para rolar: entra a mesma busca do "Quero me associar"; não achou, segue com o nome escrito.
 */
function MinhaIgrejaEHistorico({ ficha }: { ficha: FichaAssociado }) {
  const pessoaId = ficha.associado.pessoa_id
  const [cargaDasTrocas, recarregarTrocas] = useCarregar(() => minhasTrocas(pessoaId), { manterNaFalhaDaRecarga: true })
  const [igrejas, recarregarIgrejas] = useCarregar(igrejasParaEscolher)
  const atual = ficha.vinculos.find((v) => v.fim === null)
  const daLista = atual && igrejas.situacao === 'ok' ? igrejas.dados.find((i) => i.id === atual.igreja_id) : undefined
  // a trilha do alto: "Meu perfil › Minha igreja" (o desenho da rodada 39)
  useNaTrilha('Minha igreja')
  const busca = useBuscaDeIgreja()
  const [escolhida, setEscolhida] = useState<IgrejaAchada | null>(null)
  const [foraDaLista, setForaDaLista] = useState(false)
  const [nomeEscrito, setNomeEscrito] = useState<string | null>(null)
  const [troca, setTroca] = useState({ funcao: '', pastorPresidente: false, aPartirDe: hojeIso() })
  const [retorno, setRetorno] = useState<Retorno>({})
  const [enviando, setEnviando] = useState(false)
  const anteriores = [...ficha.vinculos].filter((v) => v !== atual).sort((a, b) => (b.inicio ?? '').localeCompare(a.inicio ?? ''))
  const nenhuma = busca.estado.tipo === 'pronto' && busca.estado.lista.every((i) => i.id === atual?.igreja_id)
  const segueComONome = !escolhida && (foraDaLista || nenhuma)
  const nome = (nomeEscrito ?? busca.texto).trim()

  async function pedir() {
    setRetorno({})
    if (!escolhida && !segueComONome) {
      return setRetorno({
        erro:
          busca.estado.tipo === 'pronto'
            ? 'Escolha a igreja nova na lista. Se ela não estiver, toque em "A igreja não está na lista".'
            : 'Procure a igreja nova: o nome, a sigla ou o CNPJ.',
      })
    }
    if (segueComONome && !nome) return setRetorno({ erro: 'Escreva o nome da igreja nova.' })
    setEnviando(true)
    const r = await pedirTrocaDeIgreja(pessoaId, {
      ...troca,
      igrejaId: escolhida?.id ?? '',
      igrejaInformada: escolhida ? '' : nome,
      observacao: '',
    })
    setEnviando(false)
    if (r.erro !== null) return setRetorno({ erro: r.erro })
    setRetorno({ sucesso: 'Pedido de troca de igreja enviado à secretaria.' })
    recarregarTrocas()
    busca.setTexto('')
    setEscolhida(null)
    setForaDaLista(false)
    setNomeEscrito(null)
  }

  async function cancelar(id: string) {
    setRetorno({})
    const r = await cancelarTroca(id)
    setRetorno(r.erro !== null ? { erro: r.erro } : { sucesso: 'Pedido de troca cancelado.' })
    if (r.erro === null) recarregarTrocas()
  }

  const seguir = (
    <div className="seguir-com-o-nome">
      <strong>Seguir com o nome que escrevi</strong>
      <label className="campo-pedido">
        <span className="campo-pedido-rotulo">Nome da igreja nova</span>
        <input maxLength={200} autoComplete="off" value={nomeEscrito ?? busca.texto} onChange={(e) => setNomeEscrito(e.target.value)} />
      </label>
    </div>
  )

  return (
    <div className="troca-de-igreja">
      <div className="troca-de-igreja-lado">
        <section className="bloco igreja-de-hoje" aria-label="A igreja de hoje">
          <Ladrilho area="pessoas" icone="igreja" tamanho={40} />
          {atual ? (
            <span className="igreja-de-hoje-texto">
              <span className="igreja-de-hoje-rotulo">Hoje</span>
              <strong>{atual.igreja?.nome}</strong>
              <span>
                {[daLista?.sigla, daLista?.bairro, atual.inicio ? `desde ${atual.inicio.slice(0, 4)}` : null]
                  .filter(Boolean)
                  .map((parte, i) => (
                    <span key={i}>
                      {i > 0 && ' · '}
                      {i === 0 && daLista?.sigla ? <strong>{parte}</strong> : parte}
                    </span>
                  ))}
              </span>
            </span>
          ) : (
            <span className="igreja-de-hoje-texto">
              <span className="igreja-de-hoje-rotulo">Hoje</span>
              <strong>Nenhuma igreja no cadastro.</strong>
            </span>
          )}
        </section>
        {atual && igrejas.situacao === 'erro' && (
          <ParteQueFaltou faltou={['a sigla e o bairro da igreja']} erro={igrejas.erro} recarregar={recarregarIgrejas} />
        )}
        {anteriores.length > 0 && (
          <section className="bloco" aria-labelledby="titulo-igrejas-anteriores">
            <h2 id="titulo-igrejas-anteriores" className="titulo-bloco-menor">
              Igrejas anteriores
            </h2>
            <ul className="lista-linhas" aria-label="Histórico de igrejas">
              {anteriores.map((v) => (
                <li key={v.id}>
                  <Ladrilho area="pessoas" icone="igreja" tamanho={36} />
                  <span className="linha-corpo">
                    <strong>{v.igreja?.nome}</strong>
                    <span>
                      {[funcaoSemRepetir(v.funcao, false), `${v.inicio ? formatarData(v.inicio) : '?'} a ${v.fim ? formatarData(v.fim) : '?'}`]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <section className="bloco troca-de-igreja-pedido" aria-labelledby="titulo-pedir-troca">
        <h2 id="titulo-pedir-troca">Pedir troca de igreja</h2>
        <MostrarCarga carga={cargaDasTrocas} recarregar={recarregarTrocas}>
          {(trocas) => {
            const pendente = trocas.find((t) => t.situacao === 'pendente')
            const ultimaDecidida = trocas.find((t) => t.situacao !== 'pendente')
            return pendente ? (
              <div className="aviso-campo">
                <p>
                  Pedido de troca para <strong>{pendente.igreja?.nome ?? pendente.igreja_informada}</strong>:{' '}
                  {NOME_DA_SITUACAO_TROCA.pendente.toLowerCase()}.
                </p>
                <BotaoConfirmar
                  texto="Cancelar o pedido de troca"
                  confirmar="Confirmar cancelamento"
                  aviso="Cancelar o pedido de troca de igreja?"
                  aoConfirmar={() => cancelar(pendente.id)}
                />
              </div>
            ) : (
              <>
                {ultimaDecidida?.situacao === 'recusado' && (
                  <p className="detalhe">
                    O último pedido de troca (para {ultimaDecidida.igreja?.nome ?? ultimaDecidida.igreja_informada}) foi recusado:{' '}
                    {ultimaDecidida.motivo_recusa}
                  </p>
                )}
                <form
                  className="troca-de-igreja-form"
                  onSubmit={(e) => {
                    e.preventDefault()
                    void pedir()
                  }}
                >
                  <CampoBuscaDeIgreja
                    busca={busca}
                    rotulo="Igreja nova"
                    escolhida={escolhida}
                    aoEscolher={(i) => {
                      setEscolhida(i)
                      setForaDaLista(false)
                    }}
                    semAIgreja={atual?.igreja_id ?? null}
                    depoisDeNenhuma={seguir}
                    embaixoDaLista={
                      foraDaLista ? (
                        seguir
                      ) : (
                        <button type="button" className="botao-texto alinhar-esquerda" onClick={() => setForaDaLista(true)}>
                          A igreja não está na lista
                        </button>
                      )
                    }
                  />
                  <div className="troca-de-igreja-campos">
                    <label className="campo-pedido">
                      <span className="campo-pedido-rotulo">Função na igreja nova</span>
                      <input list="sugestoes-funcao-perfil" maxLength={120} value={troca.funcao} onChange={(e) => setTroca({ ...troca, funcao: e.target.value })} />
                      <datalist id="sugestoes-funcao-perfil">
                        {SUGESTOES_FUNCAO.map((s) => (
                          <option key={s} value={s} />
                        ))}
                      </datalist>
                    </label>
                    <label className="campo-pedido">
                      <span className="campo-pedido-rotulo">A partir de</span>
                      <input type="date" value={troca.aPartirDe} onChange={(e) => setTroca({ ...troca, aPartirDe: e.target.value })} />
                    </label>
                  </div>
                  <label className="caixa-marcar">
                    <input
                      type="checkbox"
                      checked={troca.pastorPresidente}
                      onChange={(e) => setTroca({ ...troca, pastorPresidente: e.target.checked })}
                    />
                    Serei o presidente da igreja nova
                  </label>
                  <div className="troca-de-igreja-rodape">
                    <span className="so-computador">A secretaria aprova a troca.</span>
                    <button type="submit" className="botao botao-largo-celular" disabled={enviando}>
                      Enviar pedido de troca
                    </button>
                  </div>
                </form>
              </>
            )
          }}
        </MostrarCarga>
        <MensagemNoCartao sucesso={retorno.sucesso} erro={retorno.erro} />
      </section>
    </div>
  )
}

// ---------------------------------------------------------------------
// Aba "Senha"
// ---------------------------------------------------------------------

function TrocarSenha({ email }: { email: string | null }) {
  const [atual, setAtual] = useState('')
  const [senha, setSenha] = useState('')
  const [confirmacao, setConfirmacao] = useState('')
  const [retorno, setRetorno] = useState<Retorno>({})
  const [enviando, setEnviando] = useState(false)

  async function trocar() {
    setRetorno({})
    if (senha !== confirmacao) return setRetorno({ erro: 'As duas senhas não são iguais.' })
    setEnviando(true)
    const r = await trocarMinhaSenha(email ?? '', atual, senha)
    if (r.erro !== null) {
      setEnviando(false)
      return setRetorno({ erro: r.erro })
    }
    // #207: quem troca a senha sai dos outros aparelhos (este continua), e os avisos deles param (#101), como no "Sair de
    // todos os outros aparelhos". Se isso falhar, a senha nova vale do mesmo jeito: a tela só diz como tirá-los.
    const saida = await sairDosOutrosAparelhos()
    const desligou = saida.erro === null && (await desligarOsOutros())
    setEnviando(false)
    setAtual('')
    setSenha('')
    setConfirmacao('')
    if (saida.erro !== null) {
      setRetorno({ erro: `Senha trocada, mas não deu para confirmar a saída dos outros aparelhos agora. Toque em "${SAIR_DOS_OUTROS}", aqui na Segurança.` })
    } else if (!desligou) {
      setRetorno({ erro: `Senha trocada e os outros aparelhos saíram, mas não deu para desligar os avisos deles agora. Toque em "${SAIR_DOS_OUTROS}" para tentar de novo.` })
    } else {
      setRetorno({ sucesso: 'Senha trocada. Os outros aparelhos saíram e vão pedir a senha nova. Este continua conectado.' })
    }
  }

  return (
    <section className="aba-conteudo aba-estreita" aria-labelledby="titulo-senha">
      <h2 id="titulo-senha">Trocar a senha</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void trocar()
        }}
      >
        <label>
          Senha atual
          <input type="password" autoComplete="current-password" required value={atual} onChange={(e) => setAtual(e.target.value)} />
        </label>
        <label>
          Senha nova
          <input
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
          />
        </label>
        <label>
          Repita a senha nova
          <input
            type="password"
            autoComplete="new-password"
            required
            value={confirmacao}
            onChange={(e) => setConfirmacao(e.target.value)}
          />
        </label>
        <p className="detalhe">Use pelo menos 8 caracteres, com letras e números.</p>
        <div className="acoes">
          <button type="submit" className="botao" disabled={enviando}>
            Trocar a senha
          </button>
        </div>
        <MensagemNoCartao sucesso={retorno.sucesso} erro={retorno.erro} />
      </form>
    </section>
  )
}

// ---------------------------------------------------------------------
// Aba "Correções": escolher o dado (lista fechada), ver como está e dizer como deve ficar.
// Aceita pela secretaria, a correção entra sozinha no cadastro (parte 4 das telas novas, 18/11/2026). Desde a rodada 35
// (25/11/2026), o dado que exige prova só sai com o documento anexo, e o quadro ao lado diz que dado pede documento.
// ---------------------------------------------------------------------

function dadosCorrigiveis(dados: MeusDadosCompletos, ficha: FichaAssociado): DadoCorrigivel[] {
  const atual = ficha.vinculos.find((v) => v.fim === null)
  return [
    { campo: 'nome', atual: dados.nome },
    { campo: 'telefone', atual: dados.telefone ?? '' },
    { campo: 'cpf', atual: dados.cpf ?? '' },
    { campo: 'nome_mae', atual: dados.nome_mae ?? '' },
    { campo: 'nome_pai', atual: dados.nome_pai ?? '' },
    { campo: 'titulo', atual: ficha.associado.titulo ?? '' },
    { campo: 'funcao', atual: atual?.funcao ?? '' },
    { campo: 'igreja', atual: atual?.igreja?.nome ?? '' },
  ]
}

/** O título e a igreja certos se escolhem na lista, não se digitam. */
async function buscarListasDaCorrecao() {
  const { buscar, falta } = buscasDoBloco()
  const [titulos, igrejas] = await Promise.all([buscar(true, 'a lista de títulos', listarTitulos), buscar(true, 'a lista de igrejas', igrejasParaEscolher)])
  return ok({ titulos: titulos ?? [], igrejas: igrejas ?? [], falta: falta() })
}

function MinhasCorrecoes({ dados, ficha }: { dados: MeusDadosCompletos; ficha: FichaAssociado }) {
  const pessoaId = dados.id
  const [listas, recarregarListas] = useCarregar(buscarListasDaCorrecao)
  const [carga, recarregar] = useCarregar(() => listarPedidosCorrecao({ pessoaId }))
  const [retorno, setRetorno] = useState<Retorno>({})
  const lista = dadosCorrigiveis(dados, ficha)
  // o Cancelar limpa o pedido (o formulário volta ao começo)
  const [versao, setVersao] = useState(0)
  const [campo, setCampo] = useState(lista[0]?.campo ?? 'nome')
  const recomecar = () => {
    setVersao((v) => v + 1)
    setCampo(lista[0]?.campo ?? 'nome')
  }

  return (
    <div className="pedido-com-lado">
      <div className="pedido-coluna">
        {/* celular: o título do dado e os dois botões no alto (rodada 35, tela 2 no celular) */}
        <div className="so-celular conferir-topo-celular">
          <h2 className="titulo-celular">Corrigir {O_DADO[campo]}</h2>
          <div className="conferir-botoes-celular">
            <button type="button" className="botao botao-secundario" onClick={recomecar}>
              Cancelar
            </button>
            <button type="submit" form="form-minha-correcao" className="botao">
              Mandar o pedido
            </button>
          </div>
        </div>
        <section className="bloco" aria-labelledby="titulo-pedir-correcao">
          <h2 id="titulo-pedir-correcao" className="so-computador">
            Pedir a correção
          </h2>
          {listas.situacao === 'ok' && <ParteQueFaltou {...listas.dados.falta} recarregar={recarregarListas} />}
          <Mensagem sucesso={retorno.sucesso} erro={retorno.erro} />
          <FormCorrecao
            key={versao}
            id="form-minha-correcao"
            pessoaId={pessoaId}
            minhaPessoaId={pessoaId}
            rotulo="Pedir a correção"
            dados={lista}
            titulos={listas.situacao === 'ok' ? listas.dados.titulos : []}
            igrejas={listas.situacao === 'ok' ? listas.dados.igrejas : []}
            aoTrocarDeDado={setCampo}
            aoCancelar={recomecar}
            aoConcluir={(r, sucesso) => {
              setRetorno(r.erro !== null ? {} : { sucesso })
              if (r.erro === null) recarregar()
            }}
          />
        </section>
        <section className="bloco" aria-labelledby="titulo-meus-pedidos-correcao">
          <h2 id="titulo-meus-pedidos-correcao">Os meus pedidos</h2>
          <MostrarCarga carga={carga} recarregar={recarregar}>
            {(pedidos) =>
              pedidos.length === 0 ? (
                <p className="vazio">Nenhum pedido de correção.</p>
              ) : (
                <ul className="lista-linhas" aria-label="Meus pedidos de correção">
                  {pedidos.map((p) => (
                    <li key={p.id}>
                      <span className="linha-corpo">
                        <span className="linha-texto">
                          <ResumoDaCorrecao p={p} />
                        </span>
                        <span className="linha-selo">
                          <SeloDaCorrecao p={p} />
                          <span className="detalhe">pedido em {formatarDataDeInstante(p.criado_em)}</span>
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )
            }
          </MostrarCarga>
          <p className="detalhe">
            O telefone e o que ainda está vazio você também muda na aba <Link to="/meu-perfil">Meus dados</Link>.
          </p>
        </section>
      </div>
      <aside className="pedido-lado so-computador" aria-label="Que dado pede documento">
        <QueDadoPedeDocumento />
      </aside>
    </div>
  )
}
