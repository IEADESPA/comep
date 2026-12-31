import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { Aviso, Carregando, Mensagem, MostrarCarga, MostrarResumo } from '../../componentes/Basicos'
import { Icone, Ladrilho } from '../../componentes/Icone'
import { AbasDaTela, CabecalhoTela, Chip, Selo, type Aba, type TipoSelo } from '../../componentes/Telas'
import { buscarIgreja, type Igreja } from '../../dados/cadastros'
import { ok } from '../../dados/cliente'
import { listarItens, type ItemLista } from '../../dados/configuracoes'
import { anexosDosPedidos, avisosDasCorrecoesDaIgreja, type AnexoDoPedido, type AvisoDaCorrecao } from '../../dados/correcoes'
import { minhasIgrejasParaEditar, type IgrejaParaEditar } from '../../dados/igrejaEdita'
import {
  cargosTirados,
  DOCUMENTOS_DA_REGULARIDADE,
  listarDiretoriaIgreja,
  listarDocumentosIgreja,
  listarPedidosCorrecao,
  mandatoDoEstatuto,
  minhaIgreja,
  type CampoCorrecaoIgreja,
  type MinhaIgrejaResumo,
  type PedidoCorrecao,
  type TipoDocumentoIgreja,
} from '../../dados/igrejas'
import { listarEmprestimos, type Emprestimo, type SituacaoEmprestimo } from '../../dados/patrimonio'
import { atualizarContatoIgreja, ministrosDaMinhaIgreja, type MinistroDaMinhaIgreja } from '../../dados/portal'
import { minhasIgrejasDosRecibos, type IgrejaDosRecibos } from '../../dados/recibos'
import { useSessao } from '../../estado/contexto'
import { agendaProxima } from '../../estado/resumos'
import { useCarregar } from '../../estado/useCarregar'
import { salvarNomesConhecidos } from '../../dados/buscaDeIgreja'
import { nomesMudaram } from '../../utilitarios/nomesConhecidos'
import { CampoNomesConhecidos, ParaQueServemOsNomes } from '../igrejas/NomesConhecidos'
import { diaEMes, formatarCnpj, formatarData, formatarDataDeInstante, hojeIso, quandoNoSino } from '../../utilitarios/formatos'
import { SeloNivel, type Concluir } from '../igrejas/componentes'
import { FiliaisDaIgreja } from '../igrejas/Filiais'
import { PedidosDaIgreja, PedirCorrecaoDaIgreja } from './CorrecaoDaIgreja'
import { DiretoriaDaMinhaIgreja } from './DiretoriaDaIgreja'
import { CartoesDocumentos, IgrejaSuspensa, PaginaDocumento, type DadosDaMinhaIgreja } from './DocumentosDaIgreja'
import { MinistrosEditaveis } from './MinistrosEditaveis'
import { naParteDosRecibos, telaDaIgrejaSuspensa } from '../../utilitarios/recibo'
import { AbaRecibos, CAMINHO_DOS_RECIBOS, QuemVeOsRecibosDaIgreja, ReciboDaIgrejaAberto } from './RecibosDaIgreja'

/**
 * /minha-igreja — o pastor presidente representa a igreja diante do COMEP (14/11/2026).
 * Telas novas (Fase 5.5): as abas Dados, Documentos (em cartões, com a validade; o cartão abre a página do documento),
 * Diretoria, Ministros, Filiais e Agenda, cada uma com endereço próprio. Suspensa, a igreja mostra só o caminho de
 * volta, com a contagem dos 30 dias (rodada 12).
 * Rodadas 33, 35 e 36 (25/11/2026): o "Pedir correção" do nome e do CNPJ abre o pedido com o cartão CNPJ anexo
 * (/minha-igreja/correcao/:campo); a aba Ministros vira a lista à esquerda e o ministro à direita, onde quem preside
 * muda direto o título, a função e o ponto. O secretário com o acesso vê só a aba Ministros.
 * Rodada 43 (09/12/2026): a aba Recibos (os recibos em nome da igreja e quem vê); a tesouraria da igreja, com o acesso
 * "Recibos" que quem preside deu, vê só a aba Recibos. Com a igreja suspensa, quem preside ainda abre os recibos, o
 * "Quem vê" e o recibo do aviso do sino (o portão de 10/12/2026).
 */

const abasDaIgreja = (ministros: number): readonly Aba[] => [
  { para: '/minha-igreja', nome: 'Dados', tambem: '/minha-igreja/correcao' },
  { para: '/minha-igreja/documentos', nome: 'Documentos', curto: 'Docs' },
  { para: '/minha-igreja/diretoria', nome: 'Diretoria' },
  { para: '/minha-igreja/ministros', nome: `Ministros (${ministros})` },
  { para: '/minha-igreja/filiais', nome: 'Filiais' },
  { para: '/minha-igreja/agenda', nome: 'Agenda' },
  { para: CAMINHO_DOS_RECIBOS, nome: 'Recibos' },
]

type CargaMinhaIgreja = {
  minha: MinhaIgrejaResumo | null
  base: Omit<DadosDaMinhaIgreja, 'ministros'> | null
  regular: {
    ministros: MinistroDaMinhaIgreja[]
    bairros: ItemLista[]
    pedidos: PedidoCorrecao[]
    /** os anexos dos pedidos da igreja (a lista "Os pedidos de correção da igreja" diz "com a ata") */
    anexos: AnexoDoPedido[]
    /** o "No sino" da aba Dados (rodada 33): os meus avisos das respostas às correções desta igreja */
    avisos: AvisoDaCorrecao[]
    /** o mandato máximo da diretoria pelo estatuto da igreja (rodada 40; só avisa) */
    maxAnos: number | null
  } | null
  /** a igreja em que eu tenho o acesso de secretário (sem presidir nenhuma) */
  secretario: IgrejaParaEditar | null
  /** a igreja em que eu tenho o acesso "Recibos", a tesouraria da igreja (sem presidir nenhuma; rodada 43) */
  tesouraria: IgrejaDosRecibos | null
}

const opcoesDe = (ministros: MinistroDaMinhaIgreja[]) => ministros.map((m) => ({ pessoa_id: m.pessoa_id, nome: m.nome, numero: m.numero_registro }))

const CAMPOS_DA_IGREJA: Record<string, CampoCorrecaoIgreja> = { nome: 'igreja_nome', cnpj: 'igreja_cnpj' }

export function MinhaIgreja() {
  const { aba = 'dados', tipo, parte = 'atual', campo, pessoaId = '', reciboId = '', passo } = useParams()
  const location = useLocation()
  const { estado } = useSessao()
  const meuNome = estado.situacao === 'logado' && estado.conta?.tipo === 'ok' ? estado.conta.conta.nome : ''
  const naRecibos = naParteDosRecibos(location.pathname)
  const naQuemVe = location.pathname === `${CAMINHO_DOS_RECIBOS}/quem-ve`
  const [retorno, setRetorno] = useState<{ sucesso?: string; erro?: string; caminho?: string }>({})
  const [carga, recarregar] = useCarregar(async () => {
    const [minha, editaveis, recibos] = await Promise.all([minhaIgreja(), minhasIgrejasParaEditar(), minhasIgrejasDosRecibos()])
    if (minha.erro !== null) return minha
    const secretario = editaveis.erro === null ? (editaveis.dados.find((e) => e.papel === 'secretario') ?? null) : null
    // sem a função (o banco ainda sem a rodada 43), a tela abre sem os recibos
    const tesouraria = recibos.erro === null ? (recibos.dados.find((e) => e.papel === 'recibos') ?? null) : null
    const vazio: CargaMinhaIgreja = { minha: minha.dados, base: null, regular: null, secretario, tesouraria }
    if (!minha.dados || minha.dados.cadastro !== 'completo') return ok<CargaMinhaIgreja>(vazio)
    const id = minha.dados.igreja_id
    const [igreja, documentos, diretoria, tirados] = await Promise.all([buscarIgreja(id), listarDocumentosIgreja(id), listarDiretoriaIgreja(id), cargosTirados(id)])
    if (igreja.erro !== null) return igreja
    if (documentos.erro !== null) return documentos
    if (diretoria.erro !== null) return diretoria
    if (!igreja.dados) return ok<CargaMinhaIgreja>(vazio)
    // sem os tirados, a página abre com o histórico de antes: só faltam as linhas deles
    const base = {
      igreja: igreja.dados,
      situacao: minha.dados.situacao,
      documentos: documentos.dados,
      diretoria: diretoria.dados,
      tirados: tirados.erro === null ? tirados.dados : [],
    }
    // suspensa, só o caminho de volta (o banco não abre o resto)
    if (minha.dados.situacao.situacao !== 'regular') return ok<CargaMinhaIgreja>({ minha: minha.dados, base, regular: null, secretario, tesouraria })
    const [ministros, bairros, pedidos, avisos, estatuto] = await Promise.all([
      ministrosDaMinhaIgreja(),
      listarItens('bairros'),
      listarPedidosCorrecao(),
      avisosDasCorrecoesDaIgreja(id),
      mandatoDoEstatuto(id),
    ])
    if (ministros.erro !== null) return ministros
    if (bairros.erro !== null) return bairros
    if (pedidos.erro !== null) return pedidos
    const daIgreja = pedidos.dados.filter((p) => p.pessoa_id === null).map((p) => p.id)
    const anexos = daIgreja.length > 0 ? await anexosDosPedidos(daIgreja) : ok<AnexoDoPedido[]>([])
    return ok<CargaMinhaIgreja>({
      minha: minha.dados,
      base,
      regular: {
        ministros: ministros.dados,
        bairros: bairros.dados,
        pedidos: pedidos.dados,
        anexos: anexos.erro === null ? anexos.dados : [],
        // sem os avisos, a aba Dados abre sem o painel (o sino do topo continua com eles)
        avisos: avisos.erro === null ? avisos.dados : [],
        // sem o limite do estatuto, a ata vai sem o aviso (ele não barra)
        maxAnos: estatuto.erro === null ? estatuto.dados : null,
      },
      secretario,
      tesouraria,
    })
  })
  const concluir: Concluir = (r, sucesso) => {
    setRetorno(r.erro !== null ? { erro: r.erro, caminho: location.pathname } : { sucesso, caminho: location.pathname })
    if (r.erro === null) recarregar()
  }
  const daNavegacao = (location.state as { mensagem?: string } | null)?.mensagem
  const mensagem = retorno.caminho === location.pathname ? retorno : { sucesso: daNavegacao }
  const tipoDoc = DOCUMENTOS_DA_REGULARIDADE.includes(tipo as TipoDocumentoIgreja) ? (tipo as TipoDocumentoIgreja) : null

  return (
    <div className="tela-nova">
      <CabecalhoTela titulo="Minha igreja" visivel={false} />
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {({ minha, base, regular, secretario, tesouraria }) => {
          // o secretário com o acesso (rodada 36): só a aba Ministros; a tesouraria da igreja (rodada 43): só a aba Recibos
          if ((!minha || !base) && (secretario || tesouraria)) {
            return (
              <IgrejaComAcesso
                secretario={secretario}
                tesouraria={tesouraria}
                rota={pessoaId}
                reciboId={naQuemVe ? '' : reciboId}
                naRecibos={naRecibos}
                naQuemVe={naQuemVe}
                meuNome={meuNome}
                mensagem={mensagem}
              />
            )
          }
          if (!minha || !base) {
            return minha?.cadastro === 'em_analise' ? (
              <Aviso titulo="A sua igreja está em análise">
                <p>
                  A secretaria está conferindo o cadastro, item por item. <Link to="/cadastrar-minha-igreja">Acompanhar</Link>
                </p>
              </Aviso>
            ) : (
              <Aviso titulo="Nenhuma igreja encontrada">
                <p>
                  Este painel é do presidente da igreja. Se você preside uma igreja e ela não aparece aqui, peça à secretaria para marcar
                  você como presidente da igreja na sua ficha.
                </p>
              </Aviso>
            )
          }
          if (minha.situacao.situacao === 'suspensa') {
            // os recibos são documentos da igreja: suspensa, quem preside ainda abre a aba Recibos, o "Quem vê" (vê e tira o
            // acesso) e o recibo do aviso do sino; o resto mostra o caminho de volta (o portão de 10/12/2026)
            if (telaDaIgrejaSuspensa(location.pathname) === 'recibos') {
              return <RecibosDaIgrejaSuspensa igreja={base.igreja} reciboId={reciboId} naQuemVe={naQuemVe} meuNome={meuNome} mensagem={mensagem} />
            }
            return (
              <>
                <Mensagem sucesso={mensagem.sucesso} erro={mensagem.erro} />
                <IgrejaSuspensa dados={{ ...base, ministros: [] }} concluir={concluir} />
              </>
            )
          }
          if (!regular) {
            return (
              <Aviso titulo="A igreja não está regular">
                <p>Fale com a secretaria do COMEP.</p>
              </Aviso>
            )
          }
          const dados: DadosDaMinhaIgreja = { ...base, ministros: opcoesDe(regular.ministros) }
          if (tipoDoc) {
            return (
              <>
                <Mensagem sucesso={mensagem.sucesso} erro={mensagem.erro} />
                <PaginaDocumento tipo={tipoDoc} parte={parte} dados={dados} concluir={concluir} />
              </>
            )
          }
          // mudar a diretoria (rodada 40): a página toma a tela, com a seta de voltar
          if (passo) {
            return (
              <>
                <Mensagem sucesso={mensagem.sucesso} erro={mensagem.erro} />
                <DiretoriaDaMinhaIgreja dados={dados} passo={passo} maxAnos={regular.maxAnos} concluir={concluir} />
              </>
            )
          }
          const { igreja } = base
          const daIgreja = { id: igreja.id, nome: igreja.nome, papel: 'preside' as const }
          // o recibo aberto toma a tela (sem o alto da igreja e as abas), como no desenho (rodada 43)
          if (naRecibos && reciboId) return <ReciboDaIgrejaAberto key={reciboId} id={reciboId} />
          const campoDaIgreja = campo ? (CAMPOS_DA_IGREJA[campo] ?? null) : null
          const naCorrecao = location.pathname.startsWith('/minha-igreja/correcao/')
          const naLista = location.pathname.startsWith('/minha-igreja/ministros')
          return (
            <>
              {/* no celular, o pedido e o ministro aberto tomam a tela toda, com a seta de voltar (rodadas 35 e 36) */}
              {/* no celular, os recibos também (rodada 43): o título com a seta de voltar */}
              <div className={naCorrecao || (naLista && pessoaId) || naRecibos ? 'topo-e-abas so-computador' : 'topo-e-abas'}>
                <TopoDaIgreja igreja={igreja} ministros={regular.ministros} />
                <AbasDaTela rotulo="Partes da minha igreja" abas={abasDaIgreja(regular.ministros.length)} />
              </div>
              <Mensagem sucesso={mensagem.sucesso} erro={mensagem.erro} />
              {naCorrecao ? (
                campoDaIgreja ? (
                  <PedirCorrecaoDaIgreja igreja={igreja} campo={campoDaIgreja} aoMandar={recarregar} />
                ) : (
                  <Aviso titulo="Este dado não se corrige por aqui">
                    <p>
                      Pela igreja, a correção é do nome ou do CNPJ. <Link to="/minha-igreja">Voltar aos dados da igreja</Link>
                    </p>
                  </Aviso>
                )
              ) : naQuemVe ? (
                <QuemVeOsRecibosDaIgreja igreja={daIgreja} meuNome={meuNome} />
              ) : naRecibos ? (
                <AbaRecibos igreja={daIgreja} meuNome={meuNome} />
              ) : aba === 'documentos' ? (
                <CartoesDocumentos dados={dados} concluir={concluir} />
              ) : aba === 'diretoria' ? (
                <DiretoriaDaMinhaIgreja dados={dados} passo={undefined} maxAnos={regular.maxAnos} concluir={concluir} />
              ) : naLista ? (
                <MinistrosEditaveis
                  igrejaId={igreja.id}
                  papel="preside"
                  rota={pessoaId}
                  pedidos={regular.pedidos}
                  telefones={new Map(regular.ministros.map((m) => [m.pessoa_id, m.telefone]))}
                  aoMudar={recarregar}
                />
              ) : aba === 'filiais' ? (
                <FiliaisDaIgreja igrejaId={igreja.id} ministros={dados.ministros} bairros={regular.bairros} podeMudar />
              ) : aba === 'agenda' ? (
                <AgendaDaIgreja igreja={igreja} />
              ) : (
                <div className={regular.avisos.length > 0 ? 'dados-com-sino' : undefined}>
                  <div className="dados-com-sino-principal">
                    <DadosDaIgreja igreja={igreja} bairros={regular.bairros} pedidos={regular.pedidos} concluir={concluir} />
                    <PedidosDaIgreja igrejaId={igreja.id} pedidos={regular.pedidos} anexos={regular.anexos} />
                  </div>
                  {regular.avisos.length > 0 && <NoSino avisos={regular.avisos} />}
                </div>
              )}
            </>
          )
        }}
      </MostrarCarga>
    </div>
  )
}

function TopoDaIgreja({ igreja, ministros }: { igreja: Igreja; ministros: MinistroDaMinhaIgreja[] }) {
  const emDia = ministros.filter((m) => m.em_dia).length
  const linha = [igreja.denominacao?.nome, igreja.bairro?.nome, igreja.cnpj ? `CNPJ ${formatarCnpj(igreja.cnpj)}` : null]
    .filter(Boolean)
    .join(' · ')
  return (
    <section className="bloco topo-igreja" aria-labelledby="titulo-dados-igreja">
      <Ladrilho area="pessoas" icone="igreja" tamanho={52} />
      <div className="topo-igreja-texto">
        <h2 id="titulo-dados-igreja">{igreja.nome}</h2>
        {linha && <span className="detalhe">{linha}</span>}
        <span className="chips">
          <SeloNivel nivel="regular" />
          <Chip area="pessoas">
            {ministros.length} {ministros.length === 1 ? 'ministro associado' : 'ministros associados'}
          </Chip>
          <Chip area="financas">{emDia} em dia</Chip>
        </span>
      </div>
      <Link to="/minha-igreja" className="botao botao-secundario so-computador">
        Alterar o contato
      </Link>
    </section>
  )
}

// ---------------------------------------------------------------------
// Aba "Dados"
// ---------------------------------------------------------------------

/**
 * "No sino" (rodada 33, a tela da resposta): as respostas da secretaria às correções da igreja, ao lado dos dados no
 * computador e no alto no celular (só a mais nova). O aviso não lido fica destacado, com o ponto vermelho.
 */
function NoSino({ avisos }: { avisos: AvisoDaCorrecao[] }) {
  return (
    <section className="bloco no-sino" aria-labelledby="titulo-no-sino">
      <h2 id="titulo-no-sino">No sino</h2>
      <ul className="no-sino-lista">
        {avisos.slice(0, 2).map((a, i) => (
          <li key={`${a.quando}-${i}`} className={a.lida ? 'no-sino-aviso' : 'no-sino-aviso no-sino-novo'}>
            <Icone nome="sino" tamanho={18} />
            <span className="no-sino-corpo">
              <strong>{a.titulo}</strong>
              <span>{a.texto}</span>
              <span className="detalhe">{quandoNoSino(a.quando)}</span>
            </span>
            {!a.lida && <span className="ponto-nao-lido" role="img" aria-label="não lido" />}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** O formulário do contato: os campos ficam na grade, ao lado do Nome e do CNPJ, e entram nele pelo atributo `form`. */
const FORM_CONTATO = 'form-contato-igreja'

/** O nome do "Pedir correção" para o leitor de tela (os dois links dizem só "Pedir correção" na tela). */
const PEDIR_CORRECAO_DO: Record<CampoCorrecaoIgreja, string> = {
  igreja_nome: 'Pedir correção do nome da igreja',
  igreja_cnpj: 'Pedir correção do CNPJ da igreja',
}

function DadosDaIgreja({
  igreja,
  bairros,
  pedidos,
  concluir,
}: {
  igreja: Igreja
  bairros: ItemLista[]
  /** os pedidos que quem preside pode ver: daqui saem os da igreja que ainda esperam a secretaria */
  pedidos: PedidoCorrecao[]
  concluir: (r: { erro: string | null }, sucesso: string) => void
}) {
  const daIgreja = (campo: CampoCorrecaoIgreja) => pedidos.filter((p) => p.pessoa_id === null && p.igreja_id === igreja.id && p.campo === campo)
  const esperando = (campo: CampoCorrecaoIgreja) => daIgreja(campo).some((p) => p.situacao === 'pendente')
  // "Corrigido em": a última correção aceita deste dado, nos últimos 30 dias (rodada 33)
  const limite = diaHaTrintaDias()
  const corrigidoEm = (campo: CampoCorrecaoIgreja) => {
    const aceitos = daIgreja(campo)
      .filter((p) => p.situacao === 'atendido' && p.respondido_em && p.respondido_em.slice(0, 10) >= limite)
      .sort((a, b) => (b.respondido_em ?? '').localeCompare(a.respondido_em ?? ''))
    return aceitos[0] ? formatarDataDeInstante(aceitos[0].respondido_em) : null
  }
  const [endereco, setEndereco] = useState(igreja.endereco ?? '')
  const [bairroId, setBairroId] = useState(igreja.bairro_id ?? '')
  const [telefone, setTelefone] = useState(igreja.telefone ?? '')
  const [sigla, setSigla] = useState(igreja.sigla ?? '')
  const [nomes, setNomes] = useState<string[]>(igreja.nomes_conhecidos ?? [])
  const [extra, setExtra] = useState({
    cep: igreja.cep ?? '',
    email: igreja.email ?? '',
    site: igreja.site ?? '',
    convencao: igreja.convencao ?? '',
    membros: igreja.membros ? String(igreja.membros) : '',
  })
  const [enviando, setEnviando] = useState(false)
  const campoExtra = (nome: keyof typeof extra) => ({
    value: extra[nome],
    onChange: (e: { target: { value: string } }) => setExtra((x) => ({ ...x, [nome]: e.target.value })),
  })

  return (
    <section className="aba-conteudo" aria-labelledby="titulo-contato-igreja">
      <h3 id="titulo-contato-igreja" className="somente-leitor">
        Dados e contato da igreja
      </h3>
      {/* O Nome e o CNPJ (com o "Pedir correção", que abre a página do pedido) ficam na mesma grade do contato; cada campo
          do contato entra no formulário dele pelo atributo `form`. */}
      <div className="grade-form dados-da-igreja">
        <CampoDaIgreja campo="igreja_nome" rotulo="Nome" atual={igreja.nome} esperando={esperando('igreja_nome')} corrigidoEm={corrigidoEm('igreja_nome')} />
        <label>
          Sigla (vai na credencial)
          <input
            form={FORM_CONTATO}
            maxLength={20}
            autoCapitalize="characters"
            placeholder="Ex.: IEADESPA"
            value={sigla}
            onChange={(e) => setSigla(e.target.value)}
          />
        </label>
        <label>
          <span className="rotulo-com-cadeado">
            <Icone nome="cadeado" tamanho={16} /> Denominação
          </span>
          <input value={igreja.denominacao?.nome ?? 'Não informada'} disabled />
        </label>
        <CampoDaIgreja
          campo="igreja_cnpj"
          rotulo="CNPJ"
          atual={formatarCnpj(igreja.cnpj)}
          esperando={esperando('igreja_cnpj')}
          corrigidoEm={corrigidoEm('igreja_cnpj')}
        />
        <CampoNomesConhecidos nomes={nomes} aoMudar={setNomes} form={FORM_CONTATO} />
        <label className="largura-total">
          Endereço
          <input form={FORM_CONTATO} value={endereco} onChange={(e) => setEndereco(e.target.value)} />
        </label>
        <label>
          Bairro
          <select form={FORM_CONTATO} value={bairroId} onChange={(e) => setBairroId(e.target.value)}>
            <option value="">— Não informado —</option>
            {bairros.map((b) => (
              <option key={b.id} value={b.id}>
                {b.nome}
              </option>
            ))}
            {igreja.bairro_id && !bairros.some((b) => b.id === igreja.bairro_id) && (
              <option value={igreja.bairro_id}>{igreja.bairro?.nome} (arquivado)</option>
            )}
          </select>
        </label>
        <label>
          Telefone da igreja
          <input form={FORM_CONTATO} type="tel" value={telefone} onChange={(e) => setTelefone(e.target.value)} />
        </label>
        <label>
          CEP
          <input form={FORM_CONTATO} inputMode="numeric" {...campoExtra('cep')} />
        </label>
        <label>
          E-mail da igreja
          <input form={FORM_CONTATO} type="email" {...campoExtra('email')} />
        </label>
        <label>
          Site da igreja
          <input form={FORM_CONTATO} placeholder="Ex.: minhaigreja.com.br" {...campoExtra('site')} />
        </label>
        <label>
          Membros (aproximado)
          <input form={FORM_CONTATO} inputMode="numeric" maxLength={7} {...campoExtra('membros')} />
        </label>
        <label className="largura-total">
          Convenção estadual ou nacional (se tiver)
          <input form={FORM_CONTATO} {...campoExtra('convencao')} />
        </label>
      </div>
      <form
        id={FORM_CONTATO}
        onSubmit={async (e) => {
          e.preventDefault()
          setEnviando(true)
          const r = await atualizarContatoIgreja(igreja.id, { endereco, bairro_id: bairroId, telefone, sigla, ...extra })
          // os nomes conhecidos vão pela função própria (quem preside muda sem a secretaria conferir; fica na auditoria)
          const nomesSalvos = r.erro === null && nomesMudaram(igreja.nomes_conhecidos ?? [], nomes) ? await salvarNomesConhecidos(igreja.id, nomes) : r
          concluir(nomesSalvos, 'Contato da igreja atualizado.')
          setEnviando(false)
        }}
      >
        <p className="detalhe">
          Nome, CNPJ e denominação (com cadeado) são atualizados pela secretaria. Para corrigir o nome ou o CNPJ, use o
          "Pedir correção", com o cartão CNPJ anexo. O COMEP representa e apoia as igrejas da cidade: quanto mais ministros associados e em dia, mais
          a igreja é representada no Conselho.
        </p>
        <div className="acoes">
          <button type="submit" className="botao" disabled={enviando}>
            Salvar contato da igreja
          </button>
        </div>
      </form>
      <ParaQueServemOsNomes />
    </section>
  )
}

/**
 * O Nome e o CNPJ da igreja: com cadeado (a secretaria atualiza) e, ao lado do rótulo, o "Pedir correção", que abre o
 * pedido com o cartão CNPJ anexo (rodada 35). Com um pedido esperando, o link vira "Esperando a secretaria" (o banco
 * aceita um só pedido por dado); corrigido nos últimos 30 dias, "Corrigido em dd/mm/aaaa" (rodada 33), que também
 * leva ao pedido, se precisar de outra correção.
 */
function CampoDaIgreja({
  campo,
  rotulo,
  atual,
  esperando,
  corrigidoEm,
}: {
  campo: CampoCorrecaoIgreja
  rotulo: string
  /** como está hoje, já formatado ('' = não informado) */
  atual: string
  esperando: boolean
  /** o dia em que a secretaria aceitou a última correção deste dado (só nos últimos 30 dias) */
  corrigidoEm: string | null
}) {
  const id = `campo-${campo}`
  const para = `/minha-igreja/correcao/${campo === 'igreja_cnpj' ? 'cnpj' : 'nome'}`
  return (
    <div className="campo-com-link" role="group" aria-labelledby={`${id}-rotulo`}>
      <span className="rotulo-com-link">
        <span id={`${id}-rotulo`} className="rotulo-com-cadeado rotulo-campo">
          <Icone nome="cadeado" tamanho={16} /> {rotulo}
        </span>
        {esperando ? (
          <span className="marca-correcao area-eventos">
            <Icone nome="relogio" tamanho={14} traco={2.4} />
            Esperando a secretaria
          </span>
        ) : corrigidoEm ? (
          <Link to={para} className="marca-correcao area-financas" aria-label={`${rotulo}: corrigido em ${corrigidoEm}. Pedir outra correção`}>
            Corrigido em {corrigidoEm}
          </Link>
        ) : (
          <Link to={para} className="botao-link link-pequeno" aria-label={PEDIR_CORRECAO_DO[campo]}>
            Pedir correção
          </Link>
        )}
      </span>
      <input aria-labelledby={`${id}-rotulo`} value={atual || 'Não informado'} disabled />
    </div>
  )
}

// ---------------------------------------------------------------------
// Quem tem um acesso sem presidir: o secretário (rodada 36) vê só a aba Ministros; a tesouraria da igreja (rodada 43),
// só a aba Recibos
// ---------------------------------------------------------------------

function IgrejaComAcesso({
  secretario,
  tesouraria,
  rota,
  reciboId,
  naRecibos,
  naQuemVe,
  meuNome,
  mensagem,
}: {
  secretario: IgrejaParaEditar | null
  tesouraria: IgrejaDosRecibos | null
  rota: string
  reciboId: string
  naRecibos: boolean
  naQuemVe: boolean
  meuNome: string
  mensagem: { sucesso?: string; erro?: string }
}) {
  // a aba aberta: os recibos (se tem o acesso), ou os ministros (o secretário); sem endereço, a do acesso que tem
  const recibos = tesouraria && (naRecibos || !secretario) ? tesouraria : null
  if (recibos && reciboId) return <ReciboDaIgrejaAberto key={reciboId} id={reciboId} />
  const abas: Aba[] = [
    ...(secretario ? [{ para: '/minha-igreja/ministros', nome: 'Ministros', tambem: recibos ? undefined : '/minha-igreja' }] : []),
    ...(tesouraria ? [{ para: CAMINHO_DOS_RECIBOS, nome: 'Recibos' }] : []),
  ]
  const igreja = recibos ?? null
  return (
    <>
      <div className={rota || recibos ? 'topo-e-abas so-computador' : 'topo-e-abas'}>
        {igreja ? (
          <TopoDaTesouraria igreja={igreja} />
        ) : (
          <section className="bloco topo-igreja" aria-labelledby="titulo-dados-igreja">
            <Ladrilho area="pessoas" icone="igreja" tamanho={52} />
            <div className="topo-igreja-texto">
              <h2 id="titulo-dados-igreja">{secretario?.nome}</h2>
              <span className="detalhe">você tem o acesso de secretário desta igreja</span>
            </div>
          </section>
        )}
        <AbasDaTela rotulo="Partes da minha igreja" abas={abas} />
      </div>
      <Mensagem sucesso={mensagem.sucesso} erro={mensagem.erro} />
      {recibos ? (
        naQuemVe ? (
          <QuemVeOsRecibosDaIgreja igreja={{ id: recibos.igreja_id, nome: recibos.nome, papel: 'recibos' }} meuNome={meuNome} />
        ) : (
          <AbaRecibos
            igreja={{ id: recibos.igreja_id, nome: recibos.nome, papel: 'recibos', ate: recibos.ate, dadoPorNome: recibos.dado_por_nome }}
            meuNome={meuNome}
          />
        )
      ) : secretario ? (
        <MinistrosEditaveis igrejaId={secretario.igreja_id} papel="secretario" rota={rota} pedidos={[]} />
      ) : null}
    </>
  )
}

/** O alto da igreja para a tesouraria da igreja: o nome, a denominação, o bairro, o CNPJ e a situação. */
function TopoDaTesouraria({ igreja }: { igreja: IgrejaDosRecibos }) {
  const linha = [igreja.denominacao, igreja.bairro, igreja.cnpj ? `CNPJ ${formatarCnpj(igreja.cnpj)}` : null].filter(Boolean).join(' · ')
  return (
    <section className="bloco topo-igreja" aria-labelledby="titulo-dados-igreja">
      <Ladrilho area="pessoas" icone="igreja" tamanho={52} />
      <div className="topo-igreja-texto">
        <h2 id="titulo-dados-igreja">{igreja.nome}</h2>
        {linha && <span className="detalhe">{linha}</span>}
        {igreja.situacao === 'regular' && (
          <span className="chips">
            <SeloNivel nivel="regular" />
          </span>
        )}
      </div>
    </section>
  )
}

/**
 * Os recibos da igreja suspensa, para quem preside (o portão de 10/12/2026): sem as abas (com ela suspensa, o resto de
 * Minha igreja é o caminho de volta); no computador, o alto da igreja como o da tesouraria da igreja. No "Quem vê",
 * sem o "Dar o acesso", que o banco recusa com a igreja suspensa (a reconferência). Exportada para o teste da tela.
 */
export function RecibosDaIgrejaSuspensa({
  igreja,
  reciboId,
  naQuemVe,
  meuNome,
  mensagem,
}: {
  igreja: Igreja
  reciboId: string
  naQuemVe: boolean
  meuNome: string
  mensagem: { sucesso?: string; erro?: string }
}) {
  if (reciboId) return <ReciboDaIgrejaAberto key={reciboId} id={reciboId} />
  const daIgreja = { id: igreja.id, nome: igreja.nome, papel: 'preside' as const, suspensa: true }
  const alto: IgrejaDosRecibos = {
    igreja_id: igreja.id,
    nome: igreja.nome,
    cnpj: igreja.cnpj,
    bairro: igreja.bairro?.nome ?? null,
    denominacao: igreja.denominacao?.nome ?? null,
    situacao: 'suspensa',
    papel: 'preside',
    ate: null,
    dado_por_nome: null,
  }
  return (
    <>
      <div className="topo-e-abas so-computador">
        <TopoDaTesouraria igreja={alto} />
      </div>
      <Mensagem sucesso={mensagem.sucesso} erro={mensagem.erro} />
      {naQuemVe ? <QuemVeOsRecibosDaIgreja igreja={daIgreja} meuNome={meuNome} /> : <AbaRecibos igreja={daIgreja} meuNome={meuNome} />}
    </>
  )
}

// ---------------------------------------------------------------------
// Aba "Agenda": os empréstimos do patrimônio da igreja e a agenda do COMEP
// ---------------------------------------------------------------------

const SELO_EMPRESTIMO: Record<SituacaoEmprestimo, { tipo: TipoSelo; texto: string }> = {
  solicitado: { tipo: 'analise', texto: 'Esperando aprovação' },
  aprovado: { tipo: 'aprovado', texto: 'Aprovado' },
  retirado: { tipo: 'aprovado', texto: 'Retirado' },
  devolvido: { tipo: 'aprovado', texto: 'Devolvido' },
  recusado: { tipo: 'recusado', texto: 'Recusado' },
  cancelado: { tipo: 'recusado', texto: 'Cancelado' },
}

function periodo(e: Pick<Emprestimo, 'retirada' | 'devolucao'>) {
  const de = formatarData(e.retirada).slice(0, 5)
  const ate = formatarData(e.devolucao).slice(0, 5)
  return de === ate ? de : `${de} a ${ate}`
}

/** O empréstimo devolvido há mais de 30 dias sai da lista. */
function diaHaTrintaDias(): string {
  return new Date(Date.now() - 30 * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'America/Belem' })
}

function AgendaDaIgreja({ igreja }: { igreja: Igreja }) {
  const { estado } = useSessao()
  const perfis = estado.situacao === 'logado' && estado.conta?.tipo === 'ok' ? estado.conta.conta.perfis : []
  const [emprestimos] = useCarregar(listarEmprestimos)
  const [agenda, recarregarAgenda] = useCarregar(() => agendaProxima(perfis), { manterNaFalhaDaRecarga: true })
  const limite = diaHaTrintaDias()

  return (
    <div className="duas-colunas duas-iguais">
      <section className="bloco" aria-labelledby="titulo-emprestimos-igreja">
        <div className="cabecalho-bloco">
          <h3 id="titulo-emprestimos-igreja">Empréstimos do patrimônio</h3>
          <Link to="/patrimonio" className="botao botao-secundario">
            Pedir emprestado
          </Link>
        </div>
        {emprestimos.situacao !== 'ok' ? (
          emprestimos.situacao === 'carregando' ? (
            <Carregando />
          ) : (
            <p className="vazio">Não foi possível carregar os empréstimos.</p>
          )
        ) : (
          (() => {
            const daIgreja = emprestimos.dados
              .filter((e) => e.igreja_id === igreja.id && e.devolucao >= limite)
              .sort((a, b) => a.retirada.localeCompare(b.retirada))
            return daIgreja.length === 0 ? (
              <p className="vazio">Nenhum empréstimo agora. O que a igreja pedir aparece aqui.</p>
            ) : (
              <ul className="lista-linhas" aria-label="Empréstimos da igreja">
                {daIgreja.map((e) => (
                  <li key={e.id}>
                    <Ladrilho area="financas" icone="patrimonio" tamanho={36} />
                    <Link to={`/patrimonio/emprestimos/${e.id}`} className="linha-corpo linha-link">
                      <strong>
                        {e.itens.map((i) => `${i.quantidade} × ${i.item?.nome ?? 'item'}`).join(', ')} · {periodo(e)}
                      </strong>
                      <span className="linha-selo">
                        <Selo tipo={SELO_EMPRESTIMO[e.situacao].tipo}>{SELO_EMPRESTIMO[e.situacao].texto}</Selo>
                        {e.situacao === 'retirado' && e.devolucao < hojeIso() && <span className="texto-atencao">devolução atrasada</span>}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )
          })()
        )}
      </section>
      <section className="bloco" aria-labelledby="titulo-agenda-comep">
        <h3 id="titulo-agenda-comep">Agenda do COMEP</h3>
        <MostrarResumo carga={agenda} recarregar={recarregarAgenda} vazio={<p className="vazio">Nada marcado para os próximos dias.</p>}>
          {(itens) => (
            <ul className="agenda-lista" aria-label="Agenda do COMEP">
              {itens.map((a) => {
                const { dia, mes } = diaEMes(a.inicio)
                return (
                  <li key={a.chave}>
                    <Link to={a.para} className="agenda-item">
                      <span className={`data-caixa area-${a.area}`} aria-hidden="true">
                        <strong>{dia}</strong>
                        <span>{mes}</span>
                      </span>
                      <span className="agenda-corpo">
                        <span className="somente-leitor">{`${dia}/${mes}: `}</span>
                        <strong>{a.titulo}</strong>
                        {a.detalhe && <span>{a.detalhe}</span>}
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </MostrarResumo>
      </section>
    </div>
  )
}
