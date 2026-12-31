// Resumos das telas novas (Fase 5.5): o "Precisa de você" do Início e a agenda dos próximos dias. Tudo vem das
// funções do sistema (src/dados). Os avisos do sino vêm da tabela de notificações (parte 11: useSino.ts).
// A parte que falha não derruba as outras: o resto aparece, e a tela diz o que não chegou (issue #179). O módulo que
// ainda está "Em breve" não é consultado: quem decide é o `pronto` do menu, e a consulta volta quando ele abrir.
import type { Area, NomeIcone } from '../componentes/Icone'
import { emBreve, ITENS_MENU, perfisEfetivos, podeVer } from '../componentes/menu'
import { prazosDosPerfis } from '../dados/acessos'
import { despesasAguardando } from '../dados/caixa'
import { falha, ok, type Resultado } from '../dados/cliente'
import { listarEsclarecimentos, mesesDoConselho } from '../dados/conselhoFiscal'
import { contarJustificativasPendentes, listarEncontros, minhaParticipacao, minhasFaltas, SIGLA_DO_TIPO } from '../dados/encontros'
import { listarEventos } from '../dados/eventos'
import { cobrancasEmAbertoDe, exercicioDe, informesPendentes, situacaoDe } from '../dados/financeiro'
import { contarCorrecoesPendentes, listarDuvidasQuemPreside, minhaIgreja } from '../dados/igrejas'
import { contarEmprestimosParaCuidar } from '../dados/patrimonio'
import { contarPedidosParaAnalisar } from '../dados/pedidos'
import { listarPedidosAge } from '../dados/pedidosAge'
import type { MinhaConta, Perfil } from '../dados/perfis'
import { trocasPendentes } from '../dados/portal'
import { listarVotacoes } from '../dados/votacoes'
import { erroDaLeitura } from '../utilitarios/carga'
import { diaMes, formatarData, horaCurta, hojeIso } from '../utilitarios/formatos'
import { leituraEmComum } from '../utilitarios/leituraEmComum'
import { avisosDosPerfis } from '../utilitarios/perfisAMao'
import { emAtraso, igrejaComArtigo } from '../utilitarios/quemPreside'
import { diasEntre, documentoDoItem, fraseParaMandar, listaCurta, NOME_DO_ITEM, pendenciaDaAtivacao, vencimentoMaisProximo } from '../utilitarios/regularizacao'

/** O que um bloco do Início mostra: o que chegou e, se uma parte falhou, o nome do que não chegou e o erro. */
export type Resumo<T> = { itens: T[]; faltou: string[]; erro: string }

/** As buscas de um bloco: a que falha não derruba as outras, e o nome do que ela traria vai para o `faltou`. */
export function buscasDoBloco() {
  const nomes: (string | null)[] = []
  let erro = ''
  return {
    /** Os dados; null se a busca falhou ou se não é para esta pessoa (`quando` falso: o banco nem é consultado). */
    async buscar<T>(quando: boolean, oQue: string, busca: () => Promise<Resultado<T>>): Promise<T | null> {
      if (!quando) return null
      const posicao = nomes.push(null) - 1
      const r = await busca().catch(() => falha<T>(null))
      if (r.erro === null) return r.dados
      nomes[posicao] = oQue
      erro = erroDaLeitura(r.erro)
      return null
    },
    /** O bloco, com o que faltou na ordem das buscas. Se nada chegou, é o erro: não há o que mostrar. */
    resumo<T>(itens: T[]): Resultado<Resumo<T>> {
      const faltou = nomes.filter((n) => n !== null)
      return nomes.length > 0 && faltou.length === nomes.length ? { dados: null, erro } : ok({ itens, faltou, erro })
    },
    /** O que faltou numa tela que aparece mesmo sem nada disso (Meu perfil, #181): vai direto para o `ParteQueFaltou`. */
    falta: () => ({ faltou: nomes.filter((n) => n !== null), erro }),
  }
}

/** O perfil vê o módulo, e ele já entrou no sistema. */
const vejo = (caminho: string, perfis: readonly Perfil[]) => {
  const item = ITENS_MENU.find((i) => i.caminho === caminho)
  return item ? podeVer(item, perfis) && !emBreve(caminho) : false
}

const tem = (perfis: readonly Perfil[], ...quais: Perfil[]) => quais.some((p) => perfis.includes(p))

const plural = (n: number, um: string, varios: string) => (n === 1 ? `1 ${um}` : `${n} ${varios}`)

const diasPara = (hoje: string, ate: string) => {
  const n = diasEntre(hoje, ate)
  return n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `em ${n} dias`
}

// ---------------------------------------------------------------------
// "Precisa de você" (diretoria) / "Para você" (ministro)
// ---------------------------------------------------------------------

export type ItemParaVoce = {
  chave: string
  area: Area
  icone: NomeIcone
  /** a parte em negrito */
  forte: string
  /** o resto (na linha de baixo, no notebook); null quando não dá para saber */
  texto: string | null
  /** o botão à direita */
  acao: string
  para: string
  /** botão vermelho (a primeira coisa a fazer) */
  principal?: boolean
  /** contagem da diretoria ("3 pedidos…"): uma linha só, com "Abrir" */
  contagem?: boolean
}

/** O que mais de um bloco do Início usa (#221): os blocos que abrem juntos recebem a mesma resposta. */
export const leiturasDoInicio = (pessoaId: string) => ({
  situacao: leituraEmComum(() => situacaoDe(pessoaId)),
  encontros: leituraEmComum(listarEncontros),
  eventos: leituraEmComum(listarEventos),
})
export type LeiturasDoInicio = ReturnType<typeof leiturasDoInicio>

/** Os blocos do Início leem juntos: o "Tentar de novo" de um muda a `versao`, e todos leem de novo (#231). */
export type BlocosDoInicio = { leituras: LeiturasDoInicio; versao: number; recarregar: () => void }

export async function paraVoce(conta: MinhaConta, leituras = leiturasDoInicio(conta.pessoaId)): Promise<Resultado<Resumo<ItemParaVoce>>> {
  const { perfis, pessoaId } = conta
  const ministro = perfisEfetivos(perfis).has('ministro')
  const cadastro = tem(perfis, 'secretaria', 'presidencia')
  const financas = tem(perfis, 'tesouraria', 'presidencia')
  const agora = new Date().toISOString()
  const hoje = hojeIso()
  const { buscar, resumo } = buscasDoBloco()

  const [
    votacoes,
    pedidosAge,
    faltas,
    encontros,
    situacao,
    abertas,
    eventos,
    inscricoes,
    trocas,
    correcoes,
    correcoesDaIgreja,
    justificativas,
    emprestimos,
    despesas,
    informes,
    mesesConselho,
    perguntasConselho,
    duvidasQuemPreside,
    prazos,
  ] = await Promise.all([
    buscar(vejo('/votacoes', perfis), 'as votações', listarVotacoes),
    buscar(vejo('/assembleias', perfis), 'os pedidos de AGE', listarPedidosAge),
    buscar(ministro && vejo('/assembleias', perfis), 'as suas faltas nas assembleias', minhasFaltas),
    buscar(ministro && vejo('/assembleias', perfis), 'as próximas assembleias', leituras.encontros),
    buscar(ministro, 'a situação da sua contribuição', leituras.situacao),
    buscar(ministro, 'a sua próxima contribuição', () => cobrancasEmAbertoDe(pessoaId)),
    buscar(ministro && vejo('/eventos', perfis), 'os eventos', leituras.eventos),
    buscar(cadastro, 'os pedidos de associação', contarPedidosParaAnalisar),
    buscar(cadastro, 'os pedidos de troca de igreja', trocasPendentes),
    buscar(cadastro, 'os pedidos de correção no cadastro', () => contarCorrecoesPendentes('ministros')),
    buscar(cadastro, 'as correções da igreja para conferir', () => contarCorrecoesPendentes('igrejas')),
    buscar(cadastro && vejo('/assembleias', perfis), 'as justificativas de falta', contarJustificativasPendentes),
    buscar(cadastro && vejo('/patrimonio', perfis), 'os empréstimos do patrimônio', () => contarEmprestimosParaCuidar(hoje)),
    buscar(tem(perfis, 'presidencia'), 'as despesas para autorizar', despesasAguardando),
    buscar(financas, 'os comprovantes de pagamento', informesPendentes),
    buscar(tem(perfis, 'conselho_fiscal'), 'os meses para o Conselho Fiscal analisar', () => mesesDoConselho(exercicioDe(hoje))),
    buscar(financas, 'as perguntas do Conselho Fiscal', () => listarEsclarecimentos()),
    buscar(cadastro, 'as dúvidas sobre quem preside as igrejas', () => listarDuvidasQuemPreside()),
    buscar(tem(perfis, 'presidencia'), 'as datas dos perfis de acesso', prazosDosPerfis),
  ])

  const itens: ItemParaVoce[] = []
  const contagem = (chave: string, area: Area, icone: NomeIcone, n: number, um: string, varios: string, para: string) => {
    if (n > 0) itens.push({ chave, area, icone, forte: String(n), texto: n === 1 ? um : varios, acao: 'Abrir', para, contagem: true })
  }

  // Quem preside a igreja? (#160, tela 9.31): uma igreja = um item, no alto da lista, porque tem prazo (em ordem de prazo)
  for (const d of duvidasQuemPreside ?? []) {
    const atraso = emAtraso(d.prazo, hoje)
    const dias = diasEntre(d.prazo, hoje)
    itens.push({
      chave: `quem-preside-${d.igreja_id}`,
      area: 'pessoas',
      icone: atraso ? 'alerta' : 'igreja',
      forte: `Quem preside ${igrejaComArtigo(d.igreja)}?`,
      texto: atraso
        ? `o prazo era ${formatarData(d.prazo)} (atrasado há ${plural(dias, 'dia', 'dias')}) · o acesso continua com ${d.quem_tem}`
        : `a ${d.parcial ? 'eleição parcial' : 'ata da diretoria'} conferida em ${formatarData(d.conferida_em)} não deixa claro · acertar até ${formatarData(d.prazo)}`,
      acao: 'Acertar',
      para: `/igrejas/${d.igreja_id}/diretoria`,
      principal: atraso,
    })
  }

  // Os perfis com data (#102, tela 32.3): quem deixou o cargo e quem vence nos próximos 7 dias
  for (const a of prazos ? avisosDosPerfis(prazos, pessoaId) : []) {
    itens.push({
      chave: `perfil-${a.id}`,
      area: a.deixou ? 'pessoas' : 'eventos',
      icone: a.deixou ? 'alerta' : 'relogio',
      forte: a.forte,
      texto: a.texto,
      acao: a.deixou ? 'Rever' : 'Mudar a data',
      para: `/acessos?perfil=${a.id}`,
      principal: a.deixou,
    })
  }

  // A diretoria: o que espera a decisão de alguém da secretaria, da presidência ou da tesouraria
  if (inscricoes !== null) {
    contagem('inscricoes', 'pessoas', 'inscricoes', inscricoes, 'pedido de associação para analisar', 'pedidos de associação para analisar', '/inscricoes')
  }
  if (despesas) {
    const n = despesas.length
    contagem('despesas', 'financas', 'financeiro', n, 'despesa esperando a sua autorização', 'despesas esperando a sua autorização', '/financeiro/despesas')
  }
  if (informes) {
    contagem('informes', 'financas', 'mensalidade', informes.length, 'comprovante de pagamento para conferir', 'comprovantes de pagamento para conferir', '/financeiro/comprovantes')
  }
  // O Conselho Fiscal (Fase 5.5, parte 10): os meses para analisar; para a tesouraria, as perguntas dele
  if (mesesConselho) {
    const n = mesesConselho.filter((m) => m.situacao === 'para_analisar' || m.situacao === 'mudou').length
    contagem('conselho-meses', 'financas', 'check', n, 'mês com as contas para analisar', 'meses com as contas para analisar', '/conselho-fiscal')
  }
  if (perguntasConselho) {
    const n = perguntasConselho.filter((e) => !e.respondido_em).length
    contagem('conselho-perguntas', 'financas', 'aviso', n, 'pergunta do Conselho Fiscal para responder', 'perguntas do Conselho Fiscal para responder', '/conselho-fiscal/esclarecimentos')
  }
  if (emprestimos) {
    contagem('emprestimos', 'financas', 'patrimonio', emprestimos.paraAprovar, 'pedido de empréstimo para aprovar', 'pedidos de empréstimo para aprovar', '/patrimonio/pedidos')
    contagem('devolucoes', 'financas', 'patrimonio', emprestimos.atrasados, 'empréstimo com a devolução atrasada', 'empréstimos com a devolução atrasada', '/patrimonio/pedidos')
  }
  if (trocas) {
    contagem('trocas', 'pessoas', 'igreja', trocas.length, 'pedido de troca de igreja para decidir', 'pedidos de troca de igreja para decidir', '/ministros/correcoes')
  }
  if (correcoes !== null) {
    contagem('correcoes', 'pessoas', 'ministros', correcoes, 'pedido de correção no cadastro', 'pedidos de correção no cadastro', '/ministros/correcoes')
  }
  if (correcoesDaIgreja !== null) {
    // a frase é a do painel de Igrejas (ListaIgrejas.tsx), que leva à mesma tela
    contagem('correcoes-igreja', 'eventos', 'igreja', correcoesDaIgreja, 'correção da igreja para conferir', 'correções da igreja para conferir', '/igrejas/conferir/correcoes')
  }
  if (justificativas !== null) {
    contagem('justificativas', 'assembleias', 'assembleia', justificativas, 'justificativa de falta para decidir', 'justificativas de falta para decidir', '/assembleias/faltas')
  }
  if (pedidosAge && cadastro) {
    for (const p of pedidosAge.filter((x) => x.situacao === 'atingido')) {
      itens.push({
        chave: `age-marcar-${p.id}`,
        area: 'assembleias',
        icone: 'pedido',
        forte: 'Marcar a AGE:',
        texto: `${p.titulo} atingiu as assinaturas`,
        acao: 'Marcar',
        para: `/assembleias/pedidos/${p.id}`,
      })
    }
  }

  // O associado: votar, assinar, confirmar presença, a contribuição e as inscrições abertas
  for (const v of (votacoes ?? []).filter((x) => x.posso_votar && !x.eu_votei && !x.fechada)) {
    itens.push({
      chave: `votacao-${v.id}`,
      area: 'assembleias',
      icone: 'votar',
      forte: v.tipo === 'enquete' ? 'Vote na enquete' : 'Vote',
      texto: `${v.titulo}${v.fecha_em ? ` · até ${diaMes(v.fecha_em)}, às ${horaCurta(v.fecha_em)}` : ''}`,
      acao: 'Votar',
      para: `/votacoes/${v.id}`,
      principal: true,
    })
  }
  for (const p of (pedidosAge ?? []).filter((x) => x.posso_assinar && !x.eu_assinei)) {
    itens.push({
      chave: `age-assinar-${p.id}`,
      area: 'assembleias',
      icone: 'pedido',
      forte: 'Falta a sua assinatura',
      texto: `Pedido de AGE: ${p.titulo} · até ${formatarData(p.prazo)}`,
      acao: 'Assinar',
      para: `/assembleias/pedidos/${p.id}`,
    })
  }
  if (faltas && faltas.faltas_seguidas >= faltas.faltas_aviso) {
    const n = faltas.faltas_seguidas
    itens.push({
      chave: 'faltas',
      area: 'pessoas',
      icone: 'alerta',
      forte: `Você tem ${plural(n, 'falta', 'faltas seguidas')} nas assembleias`,
      texto:
        n >= faltas.faltas_pauta
          ? 'Sem justificativa aceita, a diretoria pode homologar o desligamento (Art. 8º, IV). Abra a assembleia e use "Justificar a falta".'
          : `Com ${faltas.faltas_pauta} faltas seguidas sem justificativa, a diretoria homologa o desligamento (Art. 8º, IV). Abra a assembleia e use "Justificar a falta".`,
      acao: 'Justificar',
      para: '/assembleias',
    })
  }
  const proxima = (encontros ?? [])
    .filter((e) => e.situacao === 'convocado' && e.inicio >= agora)
    .sort((a, b) => a.inicio.localeCompare(b.inicio))[0]
  const participacao = proxima && (await buscar(true, 'a sua presença na assembleia', () => minhaParticipacao(proxima.id, pessoaId)))
  if (proxima && participacao) {
    const qual = proxima.tipo === 'reuniao_mensal' ? 'na reunião mensal' : `na ${SIGLA_DO_TIPO[proxima.tipo]}`
    const confirmou = Boolean(participacao.confirmou_em)
    itens.push({
      chave: `encontro-${proxima.id}`,
      area: 'assembleias',
      icone: 'assembleia',
      forte: confirmou ? `Presença confirmada ${qual}` : `Confirme a presença ${qual}`,
      texto: `${diaMes(proxima.inicio)}, às ${horaCurta(proxima.inicio)}${proxima.local ? `, ${proxima.local}` : ''}`,
      acao: confirmou ? 'Ver' : 'Confirmar',
      para: `/assembleias/${proxima.id}`,
    })
  }
  for (const e of (eventos ?? [])
    .filter((x) => x.situacao === 'publicado' && x.inscricao && x.inicio >= agora && (!x.inscricao_ate || x.inscricao_ate >= hoje))
    .sort((a, b) => a.inicio.localeCompare(b.inicio))
    .slice(0, 2)) {
    itens.push({
      chave: `evento-${e.id}`,
      area: 'eventos',
      icone: 'evento',
      forte: e.titulo,
      texto: `${diaMes(e.inicio)} · inscrições abertas`,
      acao: 'Ver',
      para: `/eventos/${e.id}`,
    })
  }
  // A regularização da igreja (Fase 5.5): suspensa, nos dias depois da ativação, vencendo nos próximos 60 dias ou em análise
  const igreja = await buscar(ministro, 'a situação da sua igreja', minhaIgreja)
  // os dias depois da ativação (a regra 1, confirmada em 27/11/2026): a igreja ainda não está suspensa
  const emRegularizacao = igreja ? pendenciaDaAtivacao(igreja.situacao) : null
  if (igreja?.cadastro === 'em_analise') {
    itens.push({ chave: 'igreja-analise', area: 'pessoas', icone: 'igreja', forte: igreja.nome, texto: 'a secretaria está conferindo o cadastro', acao: 'Acompanhar', para: '/cadastrar-minha-igreja' })
  } else if (igreja?.situacao.situacao === 'suspensa' && !igreja.situacao.perfil_bloqueado && igreja.situacao.prazo_ate) {
    itens.unshift({
      chave: 'igreja-suspensa',
      area: 'pessoas',
      icone: 'alerta',
      forte: 'A igreja está suspensa:',
      texto: fraseParaMandar(hoje, igreja.situacao.prazo_ate, listaCurta(igreja.situacao.vencidos)),
      acao: 'Mandar agora',
      para: '/minha-igreja',
      principal: true,
    })
  } else if (emRegularizacao) {
    itens.unshift({
      chave: 'igreja-em-regularizacao',
      area: 'eventos',
      icone: 'relogio',
      forte: 'A igreja está em regularização:',
      texto: `mande ${listaCurta(emRegularizacao.itens)} até ${formatarData(emRegularizacao.ate)}; depois, ela fica suspensa`,
      acao: 'Mandar agora',
      para: '/minha-igreja',
      principal: true,
    })
  } else if (igreja) {
    const vence = vencimentoMaisProximo(igreja.situacao)
    if (vence && diasEntre(hoje, vence.ate) <= 60) {
      itens.push({
        chave: 'igreja-vence',
        area: 'eventos',
        icone: 'relogio',
        forte: `${NOME_DO_ITEM[vence.item]}:`,
        // o alvará que venceu em 31/12 e está na tolerância de janeiro (regras de 26/11/2026): já venceu, falta o novo
        texto: igreja.situacao.pendencias.includes(vence.item)
          ? `venceu; mande o novo até ${formatarData(vence.ate)}`
          : `vence ${diasPara(hoje, vence.ate)} (${formatarData(vence.ate)})`,
        acao: 'Mandar o novo',
        para: vence.item === 'natureza_juridica' ? '/minha-igreja/documentos/cartao_cnpj/atualizar' : `/minha-igreja/documentos/${documentoDoItem(vence.item)}/atualizar`,
      })
    }
  }
  if (situacao && !situacao.jubilado) {
    if (situacao.em_dia) {
      const proximaCobranca = abertas?.find((c) => c.vencimento >= hoje)
      // as cobranças que não chegaram: a linha não afirma que não há nenhuma
      const semProxima = abertas ? 'Nenhuma contribuição em aberto' : null
      itens.push({
        chave: 'contribuicao',
        area: 'financas',
        icone: 'mensalidade',
        forte: 'Você está em dia.',
        texto: proximaCobranca ? `Próxima contribuição em ${formatarData(proximaCobranca.vencimento).slice(0, 5)}` : semProxima,
        acao: 'Ver',
        para: '/minhas-mensalidades',
      })
    } else {
      itens.push({
        chave: 'contribuicao',
        area: 'pessoas',
        icone: 'mensalidade',
        forte: 'Contribuição em atraso:',
        texto: plural(situacao.cobrancas_vencidas, 'cobrança vencida', 'cobranças vencidas'),
        acao: 'Pagar',
        para: '/minhas-mensalidades',
      })
    }
  }
  return resumo(itens)
}

// ---------------------------------------------------------------------
// Agenda dos próximos dias (Início da diretoria)
// ---------------------------------------------------------------------

export type ItemAgenda = { chave: string; area: Area; inicio: string; titulo: string; detalhe: string; para: string }

export async function agendaProxima(
  perfis: readonly Perfil[],
  leituras: Pick<LeiturasDoInicio, 'encontros' | 'eventos'> = { encontros: listarEncontros, eventos: listarEventos },
): Promise<Resultado<Resumo<ItemAgenda>>> {
  const agora = new Date()
  const inicioDoDia = new Date(agora.getTime() - 6 * 3_600_000).toISOString() // o que começou hoje ainda aparece
  const { buscar, resumo } = buscasDoBloco()
  const [encontros, eventos] = await Promise.all([
    buscar(vejo('/assembleias', perfis), 'as assembleias', leituras.encontros),
    buscar(vejo('/eventos', perfis), 'os eventos', leituras.eventos),
  ])
  const itens: ItemAgenda[] = [
    ...(encontros ?? [])
      .filter((e) => (e.situacao === 'agendado' || e.situacao === 'convocado') && e.inicio >= inicioDoDia)
      .map((e) => ({
        chave: `encontro-${e.id}`,
        area: 'assembleias' as const,
        inicio: e.inicio,
        titulo: `${e.titulo} · ${horaCurta(e.inicio)}`,
        detalhe: [e.local, e.situacao === 'convocado' ? 'convocada' : 'ainda sem convocação'].filter(Boolean).join(' · '),
        para: `/assembleias/${e.id}`,
      })),
    ...(eventos ?? [])
      .filter((e) => e.situacao === 'publicado' && e.inicio >= inicioDoDia)
      .map((e) => ({
        chave: `evento-${e.id}`,
        area: 'eventos' as const,
        inicio: e.inicio,
        titulo: `${e.titulo} · ${horaCurta(e.inicio)}`,
        detalhe: e.local ?? '',
        para: `/eventos/${e.id}`,
      })),
  ]
  return resumo(itens.sort((a, b) => a.inicio.localeCompare(b.inicio)).slice(0, 4))
}
