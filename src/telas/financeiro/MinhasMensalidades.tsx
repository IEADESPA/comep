import { useEffect, useRef, useState, type RefObject } from 'react'
import { Link } from 'react-router'
import { Aviso, BotaoConfirmarNaLinha, Carregando, Mensagem, MostrarCarga } from '../../componentes/Basicos'
import { Icone, Ladrilho, type Area } from '../../componentes/Icone'
import { CabecalhoTela, Chip } from '../../componentes/Telas'
import { ok } from '../../dados/cliente'
import { formatarReais, listarValores, NOME_DA_CATEGORIA, type ValorContribuicao } from '../../dados/configuracoes'
import {
  escolherPlano,
  estadoDaCobranca,
  estaEmAberto,
  exercicioDe,
  FORMAS_PAGAMENTO,
  informarPagamento,
  minhasCobrancas,
  nomeDaCobranca,
  nomeDoExercicio,
  planoDe,
  situacaoDe,
  type Cobranca,
} from '../../dados/financeiro'
import { recibosDe, type ReciboDoMinistro } from '../../dados/recibos'
import { meusReajustes } from '../../dados/reajuste'
import { useSessao } from '../../estado/contexto'
import { useCarregar } from '../../estado/useCarregar'
import { useTelaLarga } from '../../estado/useTelaLarga'
import { useUmaVez } from '../../estado/useUmaVez'
import { avisosDaMensalidade } from '../../utilitarios/avisosDaMensalidade'
import { eraDaCobranca, faixaDoAssociado, reajusteQueVale, type MeusReajustes } from '../../utilitarios/reajusteDasCobrancas'
import { diaMes, formatarData, formatarDataDeInstante, hojeIso } from '../../utilitarios/formatos'
import { numeroDoRecibo } from '../../utilitarios/recibo'
import { prepararComprovante } from '../../utilitarios/imagens'
import { semEnterSegurado } from '../../utilitarios/teclado'
import { avisoDaTroca, explicacaoDaTroca, isencaoDoPlano, vencidasQueFicam } from './planos'
import { plural } from './util'

const ROTULO_ESTADO = {
  paga: 'Paga',
  conferencia: 'Aguardando a tesouraria',
  vencida: 'Vencida',
  a_vencer: 'A vencer',
  cancelada: 'Cancelada',
} as const

const AREA_ESTADO: Record<keyof typeof ROTULO_ESTADO, Area> = {
  paga: 'financas',
  conferencia: 'eventos',
  vencida: 'pessoas',
  a_vencer: 'assembleias',
  cancelada: 'assembleias',
}

// Telas novas (Fase 5.5, aprovada) e o recibo (rodada 39, tela 10.11, parte 1, aprovada em 08/12/2026): o resumo
// (a situação, a próxima e os recibos do exercício) e a lista dos meses, cada mês pago com o botão Recibo; o que ainda
// espera a tesouraria diz que o recibo sai quando ela confirmar. Ao lado, o atalho "Como pagar" (rodada 38; issue #182), "Os
// seus recibos" e o plano (mensal ou anual).

/** /minhas-mensalidades — o associado vê as contribuições do exercício e informa pagamentos. */
export function MinhasMensalidades() {
  const { estado } = useSessao()
  if (estado.situacao !== 'logado' || estado.conta === null) return <Carregando />
  if (estado.conta.tipo !== 'ok') {
    return (
      <Aviso titulo="Cadastro não encontrado">
        <p>Saia e entre de novo.</p>
      </Aviso>
    )
  }
  return <Conteudo key={estado.conta.conta.pessoaId} pessoaId={estado.conta.conta.pessoaId} />
}

function Conteudo({ pessoaId }: { pessoaId: string }) {
  const hoje = hojeIso()
  const exercicio = exercicioDe(hoje)
  const larga = useTelaLarga()
  const [retorno, setRetorno] = useState<{ sucesso?: string; erro?: string }>({})
  // as contribuições marcadas no "Informar pagamento" (o botão "Enviar comprovante" de cada mês já marca)
  const [marcadas, setMarcadas] = useState<string[]>([])
  const formulario = useRef<HTMLHeadingElement>(null)
  const marcarParaPagar = (id: string) => {
    setMarcadas((atual) => (atual.includes(id) ? atual : [...atual, id]))
    irAoFormulario(formulario)
  }
  const [carga, recarregar] = useCarregar(async () => {
    const [cobrancas, situacao, plano, valores, recibos, reajustes] = await Promise.all([
      minhasCobrancas(pessoaId, exercicio),
      situacaoDe(pessoaId),
      planoDe(pessoaId, exercicio),
      listarValores(),
      recibosDe(pessoaId),
      meusReajustes(exercicio),
    ])
    if (cobrancas.erro !== null) return cobrancas
    if (situacao.erro !== null) return situacao
    if (plano.erro !== null) return plano
    if (valores.erro !== null) return valores
    if (recibos.erro !== null) return recibos
    if (reajustes.erro !== null) return reajustes
    return ok({
      cobrancas: cobrancas.dados,
      situacao: situacao.dados,
      plano: plano.dados,
      valores: valores.dados,
      recibos: recibos.dados,
      reajustes: reajustes.dados,
    })
  }, { manterNaFalhaDaRecarga: true }) // a recarga que falha não leva embora a tela, com o "Pagamento informado"

  function concluir(r: { erro: string | null }, sucesso: string) {
    setRetorno(r.erro !== null ? { erro: r.erro } : { sucesso })
    if (r.erro === null) recarregar()
    return r.erro === null
  }

  return (
    <div className="tela-nova">
      {/* no celular, só o título (como no desenho aprovado) */}
      <CabecalhoTela titulo="Minhas mensalidades" sub={larga ? `Exercício de ${nomeDoExercicio(exercicio)} · hoje, ${formatarData(hoje)}` : undefined} />
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {({ cobrancas, situacao, plano, valores, recibos, reajustes }) => {
          if (!situacao) {
            return (
              <Aviso titulo="Você ainda não é associado">
                <p>As contribuições começam depois da aprovação do pedido de associação.</p>
              </Aviso>
            )
          }
          if (situacao.jubilado && situacao.em_dia) {
            return (
              <Aviso titulo="Você é jubilado">
                <p>Associado jubilado é isento da contribuição.</p>
              </Aviso>
            )
          }
          const valor = (tipo: 'mensal' | 'anual') =>
            valores.vigentes.find((v: ValorContribuicao) => v.categoria === situacao.categoria_contribuicao && v.tipo === tipo)
          // os valores aprovados da categoria (os que se cobram), também os de antes
          const aprovados = (tipo?: string) =>
            valores.historico.filter(
              (v) => v.categoria === situacao.categoria_contribuicao && v.tipo === tipo && v.aprovado_em_assembleia && v.ata?.trim(),
            )
          const isencao = (doPlano: 'mensal' | 'anual') => isencaoDoPlano(doPlano, valor('mensal')?.valor, valor('anual')?.valor)
          const isento = isencao(plano)
          const visiveis = cobrancas.filter((c) => c.situacao !== 'cancelada')
          // troca no meio do exercício (14/11/2026): o banco confere; aqui só se esconde o que não tem como trocar
          const doExercicio = cobrancas.filter((c) => c.exercicio === exercicio && (c.tipo === 'mensal' || c.tipo === 'anual'))
          const informada = (c: (typeof cobrancas)[number]) => c.informes.some((i) => i.situacao === 'pendente')
          const algumaPaga = doExercicio.some((c) => c.situacao === 'paga' || informada(c))
          const mesAtual = `${hoje.slice(0, 7)}-01`
          // a troca para a anuidade de R$ 0,00 não apaga o que já venceu (issue #172)
          const ficam = vencidasQueFicam(
            doExercicio.filter((c) => c.tipo === 'mensal' && c.situacao === 'aberta' && !informada(c)),
            aprovados('anual'),
            hoje,
          )
          const podeTrocar =
            doExercicio.length === 0 ||
            (plano === 'mensal'
              ? doExercicio.some(
                  (c) => c.tipo === 'mensal' && c.situacao === 'aberta' && !informada(c) && !ficam.includes(c) && (!algumaPaga || c.competencia >= mesAtual),
                )
              : !doExercicio.some((c) => c.tipo === 'anual' && (c.situacao === 'paga' || informada(c))))

          const abertas = visiveis
            .filter((c) => estaEmAberto(c, hoje))
            .sort((a, b) => a.vencimento.localeCompare(b.vencimento))
          const proxima = abertas[0]
          const proximaVencida = proxima !== undefined && estadoDaCobranca(proxima, hoje) === 'vencida'

          // o recibo que vale de cada contribuição paga, e quantos saíram neste exercício
          const reciboDa = new Map(recibos.filter((r) => r.situacao === 'valido').map((r) => [r.cobranca_id, r]))
          const recibosDoExercicio = recibos.filter((r) => r.situacao === 'valido' && r.exercicio === exercicio).length
          const esperando = visiveis.filter((c) => estadoDaCobranca(c, hoje) === 'conferencia')

          const cartaoDoPlano = (
            <section className="bloco mensalidades-plano" aria-labelledby="titulo-plano">
              <h2 id="titulo-plano" className="rotulo">
                Plano
              </h2>
              <Plano
                plano={plano}
                podeTrocar={podeTrocar}
                proporcional={algumaPaga}
                ficam={ficam}
                explicacao={(tipo) => explicacaoDaTroca(tipo, isencao(tipo), algumaPaga)}
                aoTrocar={async (tipo) =>
                  concluir(await escolherPlano(pessoaId, exercicio, tipo), avisoDaTroca(tipo, isencao(tipo), algumaPaga))
                }
              />
              <Mensagem sucesso={retorno.sucesso} erro={retorno.erro} />
              <p className="detalhe">
                Categoria: {NOME_DA_CATEGORIA[situacao.categoria_contribuicao]}
                {valor('mensal') && valor('anual') &&
                  ` — ${formatarReais(valor('mensal')!.valor)} por mês ou ${formatarReais(valor('anual')!.valor)} por ano`}
              </p>
            </section>
          )

          // o reajuste da assembleia no meio do exercício (#136, a 10.13 da rodada 42): a faixa e o aviso do sino
          const ultimoReajuste = reajusteQueVale(reajustes.ultimo, aprovados(reajustes.ultimo?.tipo))
          return (
            <>
              {ultimoReajuste && (
                <p className="reajuste-aviso reajuste-faixa">
                  <span className="reajuste-aviso-icone" aria-hidden="true">
                    <Icone nome="mensalidade" tamanho={18} />
                  </span>
                  <span className="reajuste-faixa-texto">
                    {faixaDoAssociado(ultimoReajuste).map((t, i) => (typeof t === 'string' ? <span key={i}>{t}</span> : <strong key={i}>{t.forte}</strong>))}
                  </span>
                </p>
              )}
              <div className="resumo-mensalidades">
                <section className="bloco" aria-labelledby="titulo-situacao-fin">
                  <h2 id="titulo-situacao-fin" className="rotulo">
                    Situação
                  </h2>
                  {situacao.em_dia ? (
                    <Chip area="financas">Em dia</Chip>
                  ) : (
                    <>
                      <Chip area="pessoas">Em atraso</Chip>
                      <p className="detalhe">
                        {plural(situacao.cobrancas_vencidas, 'contribuição vencida', 'contribuições vencidas')},{' '}
                        {formatarReais(situacao.valor_vencido)}. Quem está em atraso não vota nem é votado (Art. 11).
                      </p>
                    </>
                  )}
                </section>

                <section className="bloco" aria-labelledby="titulo-proxima">
                  <h2 id="titulo-proxima" className="rotulo">
                    {proximaVencida ? 'Vencida' : 'Próxima'}
                  </h2>
                  {proxima ? (
                    <>
                      <strong className="numero-grande">{formatarReais(proxima.valor)}</strong>
                      <span className="detalhe">
                        {proximaVencida ? 'venceu' : 'vence'} em {diaMes(`${proxima.vencimento}T12:00:00Z`)}
                      </span>
                    </>
                  ) : (
                    <span className="detalhe">Nada em aberto agora.</span>
                  )}
                </section>

                <section className="bloco" aria-labelledby="titulo-recibos">
                  <h2 id="titulo-recibos" className="rotulo">
                    Recibos
                  </h2>
                  <strong className="numero-grande">{recibosDoExercicio}</strong>
                  <span className="detalhe">neste exercício</span>
                </section>
              </div>

              <div className="mensalidades-colunas">
                <section className="bloco mensalidades-lista" aria-labelledby="titulo-contribuicoes">
                  <h2 id="titulo-contribuicoes">Contribuições do exercício</h2>
                  {visiveis.length === 0 ? (
                    <p className="vazio">
                      {isento
                        ? `Nada a pagar: a ${isento} da sua categoria é de R$ 0,00.`
                        : 'As cobranças deste exercício ainda não foram geradas pela tesouraria.'}
                    </p>
                  ) : (
                    <ul className="lista-meses" aria-label="Contribuições do exercício">
                      {visiveis.map((c) => (
                        <LinhaCobranca
                          key={c.id}
                          cobranca={c}
                          recibo={reciboDa.get(c.id) ?? null}
                          hoje={hoje}
                          pagar={estadoDaCobranca(c, hoje) === 'vencida' || c.id === proxima?.id}
                          aoPagar={() => marcarParaPagar(c.id)}
                          era={eraDaCobranca(reajustes, c.id)}
                        />
                      ))}
                    </ul>
                  )}
                </section>

                <div className="mensalidades-lado">
                  <Link to="/minhas-mensalidades/como-pagar" className="bloco atalho-bloco">
                    <Ladrilho area="financas" icone="mensalidade" tamanho={38} />
                    <span>
                      <strong>Como pagar</strong>
                      <span>PIX, depósito ou em dinheiro</span>
                    </span>
                    <Icone nome="seta" />
                  </Link>
                  {ultimoReajuste?.aviso && <AvisoNoSino reajuste={ultimoReajuste} />}
                  <section className="bloco so-computador recibo-cartao-lado" aria-labelledby="titulo-os-seus-recibos">
                    <h2 id="titulo-os-seus-recibos">Os seus recibos</h2>
                    <ul className="linhas-com-icone">
                      <li>
                        <Icone nome="check" tamanho={18} />
                        <span>
                          Todo pagamento que a tesouraria <strong>confirma</strong> ganha um recibo, com número: em dinheiro, na
                          hora; pelo PIX, quando ela confere o comprovante.
                        </span>
                      </li>
                      <li>
                        <Icone nome="baixar" tamanho={18} />
                        <span>Abra, baixe em PDF ou imprima quando quiser. Eles ficam guardados aqui.</span>
                      </li>
                      <li>
                        <Icone nome="sino" tamanho={18} />
                        <span>Saiu um recibo novo? O aviso chega no sino.</span>
                      </li>
                    </ul>
                  </section>
                  {esperando.length > 0 && (
                    <p className="pedido-nota-com-icone so-computador">
                      <Icone nome="relogio" tamanho={16} />
                      <span>{notaDoQueEspera(esperando)}</span>
                    </p>
                  )}
                  {cartaoDoPlano}
                </div>
              </div>

              <InformarPagamento
                pessoaId={pessoaId}
                cobrancas={abertas}
                escolhidas={marcadas}
                setEscolhidas={setMarcadas}
                titulo={formulario}
                aoInformar={recarregar}
              />
            </>
          )
        }}
      </MostrarCarga>
    </div>
  )
}

/** Rola até o "Informar pagamento" e põe o foco no título dele (o teclado e o leitor de tela seguem dali). */
function irAoFormulario(titulo: RefObject<HTMLHeadingElement | null>) {
  titulo.current?.focus({ preventScroll: true })
  const semAnimacao = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  titulo.current?.scrollIntoView({ behavior: semAnimacao ? 'auto' : 'smooth', block: 'start' })
}

/** O aviso que chegou no sino com o reajuste (o mesmo texto, com o dia e a hora), ao lado da lista no computador. */
function AvisoNoSino({ reajuste }: { reajuste: NonNullable<MeusReajustes['ultimo']> }) {
  const quando = reajuste.avisado_em
  const hora = quando
    ? new Date(quando).toLocaleTimeString('pt-BR', { timeZone: 'America/Belem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).replace(':', 'h')
    : null
  return (
    <section className="bloco so-computador reajuste-sino" aria-labelledby="titulo-aviso-no-sino">
      <Ladrilho area="eventos" icone="sino" tamanho={34} />
      <span>
        <h2 id="titulo-aviso-no-sino">O aviso no sino</h2>
        <q>{reajuste.aviso}</q>
        {quando && (
          <span className="detalhe">
            {formatarDataDeInstante(quando)}, {hora}
          </span>
        )}
      </span>
    </section>
  )
}

/** "Junho ainda não tem recibo: o PIX foi informado e espera a tesouraria conferir." */
function notaDoQueEspera(esperando: Cobranca[]): string {
  const nomes = esperando.map((c) => nomeDaCobranca(c))
  const quais = nomes.length === 1 ? nomes[0] : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`
  const informe = esperando[0].informes.find((i) => i.situacao === 'pendente')
  const oQue = informe?.forma === 'PIX' ? 'o PIX foi informado' : 'o pagamento foi informado'
  return `${quais} ainda não ${nomes.length === 1 ? 'tem' : 'têm'} recibo: ${oQue} e espera a tesouraria conferir.`
}

/** A forma e o dia, no detalhe da linha: "PIX em 08/04", "em dinheiro em 10/05". */
const formaEDia = (forma: string | null, dia: string) => `${forma?.toLowerCase() === 'dinheiro' ? 'em dinheiro' : (forma ?? 'pago')} em ${dia}`

function detalheDaLinha(c: Cobranca, estado: ReturnType<typeof estadoDaCobranca>, recibo: ReciboDoMinistro | null): string {
  if (estado === 'paga') {
    const pago = formaEDia(c.forma_pagamento, diaMes(`${c.pago_em}T12:00:00Z`))
    return recibo ? `${pago} · recibo nº ${numeroDoRecibo(recibo)}` : pago
  }
  if (estado === 'conferencia') {
    const informe = c.informes.find((i) => i.situacao === 'pendente')
    const informado = informe ? `${informe.forma} informado em ${diaMes(informe.criado_em)}` : 'Pagamento informado'
    return `${informado} · o recibo sai quando a tesouraria confirmar`
  }
  if (estado === 'cancelada') return 'cancelada pela tesouraria'
  return `${estado === 'vencida' ? 'venceu' : 'vence'} em ${formatarData(c.vencimento)}`
}

/**
 * Um mês da lista. No computador: o nome e o detalhe, o valor, a situação e a ação (Recibo ou Pagar). No celular: o nome
 * e a situação, o valor com o detalhe e, embaixo, "Ver o recibo nº …" ou "Pagar". O nome e o valor vêm primeiro no
 * texto da linha ("Abril de 2027 — R$ 20,00"), para o leitor de tela.
 */
function LinhaCobranca({
  cobranca: c,
  recibo,
  hoje,
  pagar,
  aoPagar,
  era = null,
}: {
  cobranca: Cobranca
  recibo: ReciboDoMinistro | null
  hoje: string
  /** a vencida ou a próxima a vencer: "Pagar" leva ao "Informar pagamento" */
  pagar: boolean
  aoPagar: () => void
  /** "era R$ 20,00": o valor antes do reajuste da assembleia (#136), na que está em aberto */
  era?: string | null
}) {
  const estado = estadoDaCobranca(c, hoje)
  const aberta = estado === 'vencida' || estado === 'a_vencer'
  const avisos = aberta ? avisosDaMensalidade(c) : []
  return (
    <li className="linha-mes" aria-label={nomeDaCobranca(c)}>
      <strong className="linha-mes-nome">{nomeDaCobranca(c)}</strong>
      <span className="somente-leitor"> — </span>
      <span className="linha-mes-valor so-computador">{formatarReais(c.valor)}</span>
      <span className="linha-mes-situacao">
        <Chip area={AREA_ESTADO[estado]}>{ROTULO_ESTADO[estado]}</Chip>
      </span>
      <span className="linha-mes-detalhe">
        <span className="so-celular">{formatarReais(c.valor)} · </span>
        {aberta && era && `${era} · `}
        {detalheDaLinha(c, estado, recibo)}
      </span>
      <span className="linha-mes-acao">
        {recibo ? (
          <Link
            to={`/minhas-mensalidades/recibos/${recibo.id}`}
            className="linha-mes-recibo"
            aria-label={`Ver o recibo nº ${numeroDoRecibo(recibo)}`}
          >
            <Icone nome="documento" tamanho={17} />
            <span className="so-computador">Recibo</span>
            <span className="so-celular">Ver o recibo nº {numeroDoRecibo(recibo)}</span>
            <Icone nome="seta" tamanho={15} />
          </Link>
        ) : (
          aberta &&
          pagar && (
            <button type="button" className="botao-link" onClick={aoPagar}>
              Pagar
            </button>
          )
        )}
      </span>
      {avisos.map((aviso) => (
        <span key={aviso} className="linha-mes-aviso">
          {aviso}
        </span>
      ))}
    </li>
  )
}

function Plano({
  plano,
  podeTrocar,
  proporcional,
  ficam,
  explicacao,
  aoTrocar,
}: {
  plano: 'mensal' | 'anual'
  podeTrocar: boolean
  /** já há pagamento no exercício: o anual vale deste mês até março */
  proporcional: boolean
  /** as mensalidades vencidas que a troca para a anuidade de R$ 0,00 deixa em aberto (issue #172) */
  ficam: Cobranca[]
  /** o que a troca faz, à vista antes de confirmar */
  explicacao: (tipo: 'mensal' | 'anual') => string
  aoTrocar: (tipo: 'mensal' | 'anual') => Promise<boolean>
}) {
  const [, umaVez] = useUmaVez()
  const outro = plano === 'mensal' ? 'anual' : 'mensal'
  return (
    <>
      <strong className="plano-nome">{plano === 'mensal' ? 'Mensal' : 'Anual (anuidade)'}</strong>
      {podeTrocar && plano === 'mensal' && ficam.length > 0 && (
        <p className="detalhe">
          A troca não apaga o que já venceu: {plural(ficam.length, 'mensalidade', 'mensalidades')} (
          {formatarReais(ficam.reduce((t, c) => t + Number(c.valor), 0))}) {ficam.length === 1 ? 'continua' : 'continuam'} em aberto.
        </p>
      )}
      {podeTrocar ? (
        <div className="plano-troca">
          <p className="detalhe">{explicacao(outro)}</p>
          {/* sem desligar enquanto envia: o botão desligado perde o foco, e o `umaVez` já não deixa repetir */}
          <BotaoConfirmarNaLinha
            texto={
              outro === 'anual'
                ? proporcional
                  ? 'Prefiro pagar o restante do exercício de uma vez'
                  : 'Prefiro pagar o ano inteiro (anuidade)'
                : 'Prefiro pagar por mês'
            }
            confirmar={`Confirmar — mudar para o plano ${outro}`}
            aoConfirmar={() => void umaVez(() => aoTrocar(outro))}
          />
        </div>
      ) : (
        <p className="detalhe">
          {plano === 'anual'
            ? 'A anuidade já foi paga (ou informada): o plano só muda no próximo exercício.'
            : 'Não há mensalidades em aberto deste mês até março para trocar.'}
        </p>
      )}
    </>
  )
}

function InformarPagamento({
  pessoaId,
  cobrancas,
  escolhidas,
  setEscolhidas,
  titulo,
  aoInformar,
}: {
  pessoaId: string
  cobrancas: Cobranca[]
  escolhidas: string[]
  setEscolhidas: (f: (atual: string[]) => string[]) => void
  titulo: RefObject<HTMLHeadingElement | null>
  aoInformar: () => void
}) {
  const [data, setData] = useState(hojeIso())
  const [forma, setForma] = useState<string>('PIX')
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [observacao, setObservacao] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [informado, setInformado] = useState(false)
  const [enviando, umaVez] = useUmaVez()
  const [versaoArquivo, setVersaoArquivo] = useState(0)
  // quem vem do "Como pagar" já abre no formulário
  useEffect(() => {
    if (window.location.hash === '#informar') irAoFormulario(titulo)
  }, [titulo])

  if (cobrancas.length === 0 && !informado) return null
  // a marca de uma que saiu da lista (a troca de plano cancela as mensalidades) não conta
  const marcadas = cobrancas.filter((c) => escolhidas.includes(c.id))
  const total = marcadas.reduce((t, c) => t + Number(c.valor), 0)

  async function enviar() {
    setErro(null)
    if (marcadas.length === 0) return setErro('Marque o que você pagou.')
    if (forma !== 'Dinheiro' && !arquivo) return setErro('Envie o comprovante (foto ou PDF) do PIX, depósito ou transferência.')
    let comprovante: { blob: Blob; extensao: string } | null = null
    if (arquivo) {
      const pronto = await prepararComprovante(arquivo)
      if ('erro' in pronto) return setErro(pronto.erro)
      comprovante = pronto
    }
    const r = await informarPagamento({ pessoaId, cobrancas: marcadas.map((c) => c.id), data, forma, comprovante, observacao })
    if (r.erro !== null) return setErro(r.erro)
    setEscolhidas(() => [])
    setArquivo(null)
    setVersaoArquivo((v) => v + 1)
    setObservacao('')
    setInformado(true)
    // o botão de enviar fica desligado, ou sai junto com o formulário: o foco vai para o título, perto da mensagem
    titulo.current?.focus({ preventScroll: true })
    aoInformar()
  }

  // junto do formulário, até a pessoa marcar outra (a última informada também: sem mais nada em aberto, ela fica sozinha)
  const aviso = <Mensagem sucesso={informado && marcadas.length === 0 ? 'Pagamento informado. A tesouraria vai conferir.' : null} erro={erro} />
  const cabeca = (
    <h2 id="titulo-informar" ref={titulo} tabIndex={-1}>
      Informar pagamento
    </h2>
  )
  if (cobrancas.length === 0) {
    return (
      <section className="bloco" id="informar" aria-labelledby="titulo-informar">
        {cabeca}
        {aviso}
      </section>
    )
  }

  return (
    <section className="bloco" id="informar" aria-labelledby="titulo-informar">
      {cabeca}
      <p className="detalhe">Pagou pelo PIX, depósito ou transferência? Marque o que pagou e envie o comprovante: a tesouraria confere.</p>
      <form
        onKeyDown={semEnterSegurado}
        onSubmit={(e) => {
          e.preventDefault()
          void umaVez(enviar)
        }}
      >
        <fieldset>
          <legend>O que você pagou</legend>
          {cobrancas.map((c) => (
            <label key={c.id} className="caixa-marcar">
              <input
                type="checkbox"
                checked={escolhidas.includes(c.id)}
                onChange={(e) =>
                  setEscolhidas((atual) => (e.target.checked ? [...atual, c.id] : atual.filter((id) => id !== c.id)))
                }
              />
              {nomeDaCobranca(c)} — {formatarReais(c.valor)}
            </label>
          ))}
        </fieldset>
        <div className="grade-form">
          <label>
            Data do pagamento
            <input type="date" required max={hojeIso()} value={data} onChange={(e) => setData(e.target.value)} />
          </label>
          <label>
            Forma
            <select value={forma} onChange={(e) => setForma(e.target.value)}>
              {FORMAS_PAGAMENTO.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>
          <label className="largura-total">
            Comprovante {forma === 'Dinheiro' ? '(opcional)' : '*'}
            <input
              key={versaoArquivo}
              type="file"
              accept="image/*,application/pdf"
              onChange={(e) => setArquivo(e.target.files?.[0] ?? null)}
            />
          </label>
          <label className="largura-total">
            Observação
            <input maxLength={1000} value={observacao} onChange={(e) => setObservacao(e.target.value)} />
          </label>
        </div>
        {total > 0 && <p>Total: {formatarReais(total)}</p>}
        {aviso}
        <div className="acoes">
          <button type="submit" className="botao" disabled={enviando}>
            {enviando ? 'Enviando…' : 'Informar pagamento'}
          </button>
        </div>
      </form>
    </section>
  )
}
