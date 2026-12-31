// Os nomes em português de tudo o que a auditoria registra: as áreas (as tabelas), os campos (as colunas) e os códigos. É o
// que deixa a tela Auditoria sem nada técnico (#180). Os códigos que as outras telas já traduzem vêm dos dicionários delas.
// Tabela, coluna ou código novo sem nome aqui faz o testes/banco/auditoria_nomes.test.ts falhar.
import { NOME_DA_FORMA_ADMISSAO, NOME_DA_SITUACAO } from './associados'
import { NOME_DA_TRADICAO } from './cadastros'
import { NOME_DA_SITUACAO_LANCAMENTO } from './caixa'
import { NOME_DO_REGISTRO, NOME_DO_TIPO_COMISSAO } from './comissoes'
import { NOME_DA_CATEGORIA } from './configuracoes'
import { NOME_DO_CARGO } from './diretoria'
import { COMO_MARCOU, NOME_DA_MAIORIA, NOME_DA_SITUACAO_ENCONTRO, NOME_DO_INCISO, NOME_DO_TIPO } from './encontros'
import { NOME_DA_SITUACAO_EVENTO, NOME_DA_SITUACAO_INSCRICAO, NOME_DO_TIPO_EVENTO } from './eventos'
import {
  NOME_DA_NATUREZA,
  NOME_DA_SITUACAO_PEDIDO as SITUACAO_DA_CORRECAO,
  NOME_DO_CAMPO as CAMPO_DA_CORRECAO,
  NOME_DO_DOCUMENTO as DOCUMENTO_DA_IGREJA,
  NOME_DO_ITEM_ANALISE,
  NOME_DO_TIPO_FILIAL,
} from './igrejas'
import { NOME_DO_TIPO_AVISO } from './notificacoes'
import { NOME_DA_FORMA_AQUISICAO, NOME_DA_SITUACAO_EMPRESTIMO } from './patrimonio'
import { ITENS_DO_PEDIDO, NOME_DA_SITUACAO_PEDIDO } from './pedidos'
import { NOME_DO_PERFIL } from './perfis'
import { NOME_DA_SITUACAO_TROCA } from './portal'
import { NOME_DA_SITUACAO_BALANCO, NOME_DO_PARECER } from './prestacao'
import { NOME_DE_QUEM_VOTA, NOME_DO_TIPO_VOTACAO } from './votacoes'
import { NOME_DO_DOCUMENTO } from '../utilitarios/correcao'
import {
  COMO_FOI_CANCELADA,
  FINALIDADE_DO_CODIGO,
  PLANO,
  SITUACAO_DA_CONTRIBUICAO,
  SITUACAO_DA_JUSTIFICATIVA,
  SITUACAO_DO_CARGO,
  SITUACAO_DO_ITEM,
  SITUACAO_DO_PAGAMENTO,
  SITUACAO_DO_PEDIDO_DE_AGE,
} from './nomesDosCodigos'
import { numeroDoRecibo } from '../utilitarios/recibo'

export type Linha = Record<string, unknown>

/**
 * Um texto com lacunas: `{coluna}` é o valor do campo, e o trecho entre colchetes some quando o valor falta. `{da:coluna}` e
 * `{a:coluna}` põem o artigo do nome da igreja ("da Igreja …", "o Ministério …"). Pode depender da linha.
 */
export type Modelo = string | ((linha: Linha) => string)

export type AreaDaAuditoria = {
  /** a etiqueta "Onde": o módulo, como no menu */
  onde: string
  /** o nome da área, na busca por assunto */
  nome: string
  /** o registro no meio da frase, com o artigo: "o cadastro de Pr. Paulo" */
  coisa: Modelo
  /** a frase da criação; `{}` é a coisa. Sem ela, vale o `quando`, ou "Registrou {}" */
  criar?: Modelo
  /**
   * As mudanças com frase própria, na ordem em que valem: 'situacao=paga' (o campo passou a ser isso), 'pago_em' (o campo
   * foi preenchido), 'suspenso_em=' (o campo foi esvaziado). `{}` é a coisa ("d{}" vira "da mensalidade").
   */
  quando?: Record<string, string>
  /** uma linha só no sistema (as regras): a frase diz só o campo */
  unica?: true
}

const daPessoa = '[ de {pessoa_id}]'
const daSituacao = (verbos: Record<string, string>) => Object.fromEntries(Object.entries(verbos).map(([s, v]) => [`situacao=${s}`, v]))

export const AREAS: Record<string, AreaDaAuditoria> = {
  // ---------- as pessoas e os ministros ----------
  pessoas: { onde: 'Ministros', nome: 'Cadastro das pessoas', coisa: 'o cadastro[ de {nome}]', criar: 'Criou {}', quando: { usuario_id: 'Deu acesso ao sistema[ a {nome}]' } },
  associados: {
    onde: 'Ministros',
    nome: 'Associados',
    coisa: `a associação${daPessoa}`,
    criar: 'Registrou[ {pessoa_id}] como associado[ nº {numero_registro}]',
    quando: daSituacao({ desligado: `Registrou o desligamento${daPessoa}`, falecido: `Registrou o falecimento${daPessoa}`, ativo: 'Reativou {}' }),
  },
  titulos_pessoa: { onde: 'Ministros', nome: 'Títulos dos ministros', coisa: `o título[ {titulo_id}]${daPessoa}`, quando: { suspenso_em: 'Suspendeu {}', 'suspenso_em=': 'Devolveu {}' } },
  vinculos_igreja: { onde: 'Ministros', nome: 'Igrejas dos ministros', coisa: `a ligação${daPessoa}[ com {a:igreja_id}]`, criar: 'Ligou[ {pessoa_id}] a uma igreja[: {igreja_id}]', quando: { fim: 'Encerrou {}' } },
  ministros_a_ligar: { onde: 'Ministros', nome: 'Ministros sem igreja ligada', coisa: `a espera${daPessoa} por uma igreja`, quando: { ligado_em: 'Ligou[ {pessoa_id}] a uma igreja[: {igreja_id}]' } },
  desligamentos: { onde: 'Ministros', nome: 'Desligamentos', coisa: 'o desligamento[ de {associado_id}]' },
  notas_da_secretaria: {
    onde: 'Ministros',
    nome: 'Recados e anotações da secretaria',
    coisa: (l) => (l.tipo === 'recado' ? 'o recado[ a {pessoa_id}]' : 'a anotação interna[ sobre {pessoa_id}]'),
    criar: 'Escreveu {}',
  },
  pedidos_correcao: {
    onde: 'Ministros',
    nome: 'Pedidos de correção',
    coisa: (l) => `o pedido de correção[ ({campo})]${l.pessoa_id ? daPessoa : '[ {da:igreja_id}]'}`,
    criar: 'Fez {}',
    quando: daSituacao({ atendido: 'Atendeu {}', recusado: 'Recusou {}' }),
  },
  pedidos_correcao_anexos: { onde: 'Ministros', nome: 'Documentos dos pedidos de correção', coisa: 'o documento[ ({documento})] de um pedido de correção', criar: 'Enviou {}', quando: { apagado_em: 'Apagou o arquivo d{}, no prazo' } },
  codigos_acesso: { onde: 'Ministros', nome: 'Códigos de acesso', coisa: `o código de acesso${daPessoa}`, criar: 'Gerou {}', quando: { usado_em: 'Usou {}' } },
  tentativas_cpf: { onde: 'Ministros', nome: 'Tentativas de gravar o CPF', coisa: `uma tentativa de gravar o CPF${daPessoa}` },
  ligacoes_cadastro: { onde: 'Ministros', nome: 'Contas ligadas a um cadastro', coisa: `a ligação de uma conta ao cadastro${daPessoa}`, criar: 'Preparou {}', quando: { ligado_em: 'Concluiu {}' } },
  tentativas_codigo: { onde: 'Ministros', nome: 'Tentativas de usar um código', coisa: 'uma tentativa de usar um código' },
  numeracao_associados: { onde: 'Ministros', nome: 'Numeração dos associados', coisa: 'a numeração dos associados' },

  // ---------- as inscrições ----------
  pedidos_associacao: {
    onde: 'Inscrições',
    nome: 'Pedidos de associação',
    coisa: `o pedido de associação${daPessoa}`,
    criar: 'Começou {}',
    quando: {
      ...daSituacao({
        pendencia: 'Pediu correção n{}',
        aguardando_assembleia: 'Encaminhou {} para a assembleia',
        aprovado: 'Aprovou {}',
        recusado: 'Recusou {}',
        desistiu: 'Registrou a desistência d{}',
        enviado: 'Enviou {}',
      }),
      enviado_em: 'Enviou {}',
      conferindo_por: 'Abriu {} para conferir',
      'conferindo_por=': 'Terminou de conferir {}',
    },
  },
  pedidos_associacao_itens: {
    onde: 'Inscrições',
    nome: 'Conferência dos pedidos de associação',
    coisa: 'a conferência[ de “{item}”][ no pedido de {pedido_id}]',
    quando: daSituacao({ aprovado: 'Aprovou[ “{item}”][ no pedido de {pedido_id}]', recusado: 'Pediu para corrigir[ “{item}”][ no pedido de {pedido_id}]' }),
  },

  // ---------- as igrejas ----------
  igrejas: { onde: 'Igrejas', nome: 'Cadastro das igrejas', coisa: 'a ficha[ {da:nome}]', criar: 'Cadastrou[ {a:nome}]', quando: { ativada_em: 'Ativou[ {a:nome}]' } },
  igreja_documentos: { onde: 'Igrejas', nome: 'Documentos das igrejas', coisa: 'o documento[ “{tipo}”][ {da:igreja_id}]', criar: 'Enviou {}', quando: daSituacao({ conferido: 'Conferiu {}', recusado: 'Recusou {}' }) },
  igreja_documento_partes: { onde: 'Igrejas', nome: 'Arquivos dos documentos das igrejas', coisa: 'um arquivo de documento da igreja', criar: 'Enviou {}' },
  igreja_diretoria: {
    onde: 'Igrejas',
    nome: 'Diretoria das igrejas',
    coisa: 'o cargo[ de {cargo}][ ({nome})][ na diretoria {da:igreja_id}]',
    quando: { 'conferencia=conferido': 'Conferiu {}', 'conferencia=recusado': 'Não aceitou {}', encerrado_em: 'Encerrou {}' },
  },
  igreja_analise_itens: {
    onde: 'Igrejas',
    nome: 'Análise das igrejas novas',
    coisa: 'a conferência[ de “{item}”][ {da:igreja_id}]',
    quando: daSituacao({ aprovado: 'Aprovou[ “{item}”][ {da:igreja_id}]', recusado: 'Pediu para corrigir[ “{item}”][ {da:igreja_id}]' }),
  },
  igreja_filiais: { onde: 'Igrejas', nome: 'Pontos de encontro das igrejas', coisa: 'o ponto de encontro[ {nome}][ {da:igreja_id}]', criar: 'Cadastrou {}' },
  igreja_editores: {
    onde: 'Igrejas',
    nome: 'Acesso aos ministros da igreja',
    coisa: 'o acesso aos ministros[ {da:igreja_id}], dado[ a {pessoa_id}]',
    criar: 'Deu[ a {pessoa_id}] o acesso aos ministros[ {da:igreja_id}]',
    quando: { retirado_em: `Tirou${daPessoa} o acesso aos ministros[ {da:igreja_id}]` },
  },
  igreja_acessos_recibos: {
    onde: 'Igrejas',
    nome: 'Acesso aos recibos da igreja',
    coisa: 'o acesso aos recibos[ {da:igreja_id}], dado[ a {pessoa_id}]',
    criar: 'Deu[ a {pessoa_id}] o acesso aos recibos[ {da:igreja_id}]',
    quando: { retirado_em: `Tirou${daPessoa} o acesso aos recibos[ {da:igreja_id}]` },
  },
  duvidas_quem_preside: {
    onde: 'Igrejas',
    nome: 'Quem preside as igrejas',
    coisa: 'a dúvida sobre quem preside[ {a:igreja_id}]',
    criar: 'Abriu {}',
    quando: { 'acerto=continua': 'Acertou {}: continua quem tinha o acesso', 'acerto=mudou': 'Acertou {}: mudou quem preside', documento_id: 'Atualizou {} com a ata mais nova' },
  },
  mudancas_igreja: { onde: 'Igrejas', nome: 'Mudanças feitas pelas igrejas', coisa: 'a mudança da igreja[ nos dados de {pessoa_id}][ ({campo})]', quando: { desfeita_em: 'Desfez {}' } },
  pedidos_troca_igreja: {
    onde: 'Igrejas',
    nome: 'Pedidos de troca de igreja',
    coisa: `o pedido de troca de igreja${daPessoa}`,
    criar: 'Fez {}',
    quando: daSituacao({ aprovado: 'Aprovou {}', recusado: 'Recusou {}', cancelado: 'Cancelou {}' }),
  },

  // ---------- o financeiro ----------
  cobrancas: {
    onde: 'Financeiro',
    nome: 'Mensalidades e anuidades',
    coisa: (l) => `${l.tipo === 'anual' ? 'a anuidade[ de {exercicio}]' : l.tipo === 'inscricao' ? 'a taxa de inscrição' : 'a mensalidade[ de {competencia}]'}${daPessoa}`,
    criar: 'Gerou {}',
    quando: daSituacao({ paga: 'Confirmou o pagamento d{}', cancelada: 'Cancelou {}', aberta: 'Reabriu {}' }),
  },
  informes_pagamento: {
    onde: 'Financeiro',
    nome: 'Pagamentos informados',
    coisa: `o pagamento[ de {valor}] informado[ por {pessoa_id}]`,
    criar: 'Informou um pagamento[ de {valor}]',
    quando: daSituacao({ confirmado: 'Confirmou {}', recusado: 'Não confirmou {}', cancelado: 'Cancelou {}' }),
  },
  recibos: { onde: 'Financeiro', nome: 'Recibos', coisa: (l) => `o recibo${l.numero && l.ano ? ` nº ${numeroDoRecibo(l as { numero: number; ano: number })}` : ''}[ de {nome}]`, criar: 'Emitiu {}', quando: daSituacao({ cancelado: 'Cancelou {}' }) },
  planos_contribuicao: { onde: 'Financeiro', nome: 'Planos de contribuição', coisa: `o plano de contribuição${daPessoa}` },
  geracoes_isentas: { onde: 'Financeiro', nome: 'Meses isentos por R$ 0,00', coisa: 'o primeiro dia com isentos[ de {exercicio}]' },
  isencoes: { onde: 'Financeiro', nome: 'Quem não paga mensalidade', coisa: 'o período sem mensalidade[ de {pessoa_id}]' },
  reajustes_cobrancas: { onde: 'Financeiro', nome: 'Reajustes das mensalidades', coisa: 'o reajuste das mensalidades[ de {exercicio}]', criar: 'Aplicou {}' },
  cobrancas_reajustadas: { onde: 'Financeiro', nome: 'Mensalidades reajustadas', coisa: 'o reajuste de uma contribuição', criar: 'Reajustou uma contribuição[ de {valor_antes}][ para {valor_depois}]' },
  lancamentos: {
    onde: 'Financeiro',
    nome: 'Lançamentos do caixa',
    coisa: (l) => `${l.tipo === 'saida' ? 'a despesa' : 'a entrada'}[ “{descricao}”][ ({valor})]`,
    criar: 'Lançou {}',
    quando: { 'situacao=recusado': 'Recusou {}', 'situacao=cancelado': 'Cancelou {}', 'situacao=efetivado': 'Autorizou {}' },
  },
  contas_financeiras: { onde: 'Financeiro', nome: 'Contas do caixa', coisa: 'a conta[ {nome}]', criar: 'Criou {}' },
  categorias_financeiras: { onde: 'Financeiro', nome: 'Categorias do caixa', coisa: 'a categoria[ {nome}]', criar: 'Criou {}' },
  orcamentos: {
    onde: 'Financeiro',
    nome: 'Orçamentos',
    coisa: 'o orçamento[ de {exercicio}]',
    criar: 'Criou {}',
    quando: { aprovado_em_assembleia: 'Registrou a aprovação d{} pela assembleia', enviado_em: 'Mandou {} para a assembleia', 'enviado_em=': 'Voltou {} para o rascunho' },
  },
  orcamento_itens: { onde: 'Financeiro', nome: 'Itens do orçamento', coisa: 'o valor[ de {categoria_id}] no orçamento' },
  plano_atividades: { onde: 'Financeiro', nome: 'Plano anual de trabalho', coisa: 'a atividade[ “{titulo}”] do plano anual', criar: 'Criou {}' },
  balancos: {
    onde: 'Financeiro',
    nome: 'Balanços anuais',
    coisa: 'o balanço[ de {exercicio}]',
    criar: 'Fechou {}',
    quando: daSituacao({
      analise_diretoria: 'Mandou {} para a diretoria',
      aguardando_parecer: 'Mandou {} para o Conselho Fiscal',
      aguardando_assembleia: 'Mandou {} para a assembleia',
      aprovado: 'Registrou a aprovação d{} pela assembleia',
      devolvido: 'Devolveu {} à tesouraria',
    }),
  },
  balanco_eventos: { onde: 'Financeiro', nome: 'Histórico dos balanços', coisa: 'um passo do balanço anual[: {acao}]' },
  numeracao_recibos: { onde: 'Financeiro', nome: 'Numeração dos recibos', coisa: 'a numeração dos recibos[ de {ano}]' },
  conselho_meses: { onde: 'Conselho Fiscal', nome: 'Contas aprovadas por mês', coisa: 'a aprovação das contas[ de {competencia}]', criar: (l) => `Aprovou as contas[ de {competencia}]${l.ressalva ? ', com ressalva' : ''}` },
  conselho_assinaturas: { onde: 'Conselho Fiscal', nome: 'Assinaturas do Conselho Fiscal', coisa: `a assinatura${daPessoa}`, criar: (l) => (l.mes_id ? 'Assinou a aprovação das contas de um mês' : 'Assinou o parecer das contas do ano') },
  esclarecimentos: { onde: 'Conselho Fiscal', nome: 'Esclarecimentos do Conselho Fiscal', coisa: 'o pedido de esclarecimento[ sobre {competencia}]', criar: 'Fez {}', quando: { respondido_em: 'Respondeu {}' } },

  // ---------- as assembleias, a diretoria, as comissões e as votações ----------
  encontros: {
    onde: 'Assembleias',
    nome: 'Assembleias e reuniões',
    coisa: 'o encontro[ “{titulo}”]',
    criar: 'Marcou {}',
    quando: {
      ...daSituacao({ convocado: 'Convocou {}', realizado: 'Encerrou {}', cancelado: 'Cancelou {}' }),
      instalada_em: 'Instalou {}',
      presenca_encerrada_em: 'Encerrou a lista de presença d{}',
      roteiro_atual: 'Mudou o item em andamento d{}',
    },
  },
  encontro_pauta: { onde: 'Assembleias', nome: 'Pauta das assembleias', coisa: 'o item[ “{titulo}”] da pauta', criar: 'Incluiu {}' },
  encontro_presencas: { onde: 'Assembleias', nome: 'Presenças', coisa: `a presença${daPessoa}[ em “{encontro_id}”]`, quando: { presente_em: 'Marcou {}', 'presente_em=': 'Desmarcou {}', confirmou_em: `Confirmou a participação${daPessoa}[ em “{encontro_id}”]`, 'confirmou_em=': `Desfez a confirmação${daPessoa}[ em “{encontro_id}”]` } },
  encontro_convidados: { onde: 'Assembleias', nome: 'Convidados', coisa: 'o convidado[ {nome}]' },
  encontro_portarias: { onde: 'Assembleias', nome: 'Código da portaria', coisa: 'o código da portaria[ de “{encontro_id}”]', criar: 'Gerou {}' },
  justificativas_falta: { onde: 'Assembleias', nome: 'Justificativas de falta', coisa: `a justificativa de falta${daPessoa}`, criar: 'Enviou {}', quando: daSituacao({ aceita: 'Aceitou {}', recusada: 'Recusou {}' }) },
  deliberacoes: { onde: 'Assembleias', nome: 'Decisões das assembleias', coisa: 'a decisão de um item da pauta[ de “{encontro_id}”]' },
  resolucoes: { onde: 'Assembleias', nome: 'Resoluções', coisa: 'a resolução[ nº {numero}][ de {ano}]', criar: 'Protocolou {}', quando: { anulada_em: 'Anulou {}' } },
  atas: { onde: 'Assembleias', nome: 'Atas', coisa: 'a ata[ de “{encontro_id}”]', criar: 'Escreveu {}', quando: { assinada_presidente_em: 'Assinou {}, pela presidência', assinada_secretario_em: 'Assinou {}, pela secretaria' } },
  pedidos_age: { onde: 'Assembleias', nome: 'Pedidos de assembleia', coisa: 'o pedido de assembleia[ “{titulo}”]', criar: 'Abriu {}', quando: daSituacao({ atingido: 'Completou as assinaturas d{}', atendido: 'Atendeu {}', cancelado: 'Cancelou {}' }) },
  pedido_age_assinaturas: { onde: 'Assembleias', nome: 'Assinaturas dos pedidos de assembleia', coisa: `a assinatura${daPessoa} no pedido de assembleia`, criar: 'Assinou o pedido de assembleia', quando: { retirada_em: 'Retirou {}', 'retirada_em=': 'Assinou de novo o pedido de assembleia' } },
  mandatos: { onde: 'Diretoria', nome: 'Mandatos', coisa: `o mandato${daPessoa}[ como {cargo}]`, quando: { encerrado_em: 'Encerrou {}' } },
  mandatos_encerrados_vistos: { onde: 'Perfis de acesso', nome: 'Saídas de cargo já vistas', coisa: 'a saída de um cargo, para rever os perfis dados à mão' },
  comissoes: { onde: 'Comissões', nome: 'Comissões', coisa: 'a comissão[ {nome}]', criar: 'Criou {}', quando: { encerrada_em: 'Encerrou {}' } },
  comissao_membros: { onde: 'Comissões', nome: 'Membros das comissões', coisa: `a participação${daPessoa}[ na comissão {comissao_id}]`, quando: { ate: `Registrou a saída${daPessoa}[ da comissão {comissao_id}]` } },
  comissao_registros: { onde: 'Comissões', nome: 'Registros das comissões', coisa: 'o registro[ “{titulo}”][ da comissão {comissao_id}]', criar: 'Escreveu {}' },
  votacoes: { onde: 'Votações', nome: 'Votações e enquetes', coisa: 'a votação[ “{titulo}”]', criar: 'Criou {}', quando: daSituacao({ aberta: 'Abriu {}', encerrada: 'Encerrou {}', cancelada: 'Cancelou {}' }) },
  votacao_opcoes: { onde: 'Votações', nome: 'Opções das votações', coisa: 'a opção[ “{texto}”][ da votação “{votacao_id}”]', criar: 'Criou {}' },
  votacao_votantes: { onde: 'Votações', nome: 'Quem votou', coisa: `o voto${daPessoa}[ em “{votacao_id}”]`, criar: 'Votou[ em “{votacao_id}”]' },

  // ---------- os eventos, o patrimônio e o mural ----------
  eventos: {
    onde: 'Eventos',
    nome: 'Eventos e projetos',
    coisa: (l) => `${l.tipo === 'projeto' ? 'o projeto' : 'o evento'}[ “{titulo}”]`,
    criar: 'Criou {}',
    quando: { ...daSituacao({ publicado: 'Publicou {}', realizado: 'Encerrou {}', cancelado: 'Cancelou {}' }), orcamento_aprovado_em: 'Registrou a aprovação do orçamento d{}' },
  },
  evento_inscricoes: { onde: 'Eventos', nome: 'Inscrições nos eventos', coisa: 'a inscrição[ nº {numero}][ em “{evento_id}”]', criar: 'Fez {}', quando: { 'situacao=cancelada': 'Cancelou {}', pago_em: 'Registrou o pagamento d{}' } },
  patrimonio_itens: { onde: 'Patrimônio', nome: 'Bens do patrimônio', coisa: 'o bem[ “{nome}”]', criar: 'Cadastrou {}' },
  patrimonio_baixas: { onde: 'Patrimônio', nome: 'Baixas do patrimônio', coisa: 'a baixa[ de “{item_id}”]' },
  emprestimos: {
    onde: 'Patrimônio',
    nome: 'Empréstimos do patrimônio',
    coisa: (l) => (l.evento_id ? 'a reserva[ para “{evento_id}”]' : 'o empréstimo[ para {a:igreja_id}]'),
    criar: (l) => (l.evento_id ? 'Fez {}' : 'Pediu {}'),
    quando: daSituacao({ aprovado: 'Aprovou {}', recusado: 'Recusou {}', cancelado: 'Cancelou {}', retirado: 'Registrou a retirada d{}', devolvido: 'Registrou a devolução d{}' }),
  },
  emprestimo_itens: { onde: 'Patrimônio', nome: 'Itens dos empréstimos', coisa: 'o item[ “{item_id}”] do empréstimo', criar: 'Incluiu {}', quando: { devolvida: 'Registrou a devolução d{}' } },
  avisos: { onde: 'Mural de avisos', nome: 'Avisos do mural', coisa: 'o aviso[ “{titulo}”]', criar: 'Publicou {}' },

  // ---------- as credenciais ----------
  credenciais: { onde: 'Credenciais', nome: 'Credenciais emitidas', coisa: `a credencial${daPessoa}`, criar: 'Emitiu {}', quando: { substituida_em: 'Substituiu {}', renovada_em: 'Renovou {}' } },
  credencial_modelos: {
    onde: 'Credenciais',
    nome: 'Modelos da credencial',
    coisa: 'o modelo[ “{nome}”] da credencial',
    criar: 'Criou {}',
    quando: { exclusivo_pago_em: 'Registrou o pagamento d{}', 'exclusivo_pago_em=': 'Desfez o pagamento d{}', 'em_uso=true': 'Pôs em uso {}', 'em_uso=false': 'Tirou de uso {}' },
  },
  modelos_credencial: { onde: 'Credenciais', nome: 'Desenhos da credencial', coisa: 'um desenho da credencial[ ({descricao})]', criar: 'Gravou {}' },
  config_credencial: { onde: 'Credenciais', nome: 'Regras da credencial', coisa: 'as regras da credencial', unica: true },

  // ---------- a administração ----------
  perfis_acesso: {
    onde: 'Perfis de acesso',
    nome: 'Perfis de acesso',
    coisa: `o perfil[ {perfil}]${daPessoa}`,
    criar: 'Deu o perfil[ {perfil}][ a {pessoa_id}][, até {valido_ate}]',
    quando: { arquivado_em: 'Tirou {}', 'arquivado_em=': 'Devolveu o perfil[ {perfil}][ a {pessoa_id}]', valido_ate: 'Mudou a data d{} para {valido_ate}' },
  },
  digitais: {
    onde: 'Perfis de acesso',
    nome: 'A digital',
    coisa: `a digital${daPessoa}[ no aparelho “{aparelho}”]`,
    criar: 'Cadastrou {}',
    quando: { arquivado_em: 'Tirou {}' },
  },
  config_digital: { onde: 'Perfis de acesso', nome: 'A digital obrigatória', coisa: 'a digital obrigatória', unica: true, quando: { ligada_em: 'Ligou {}', 'ligada_em=': 'Desligou {}' } },
  dados_pagamento: { onde: 'Configurações', nome: 'Dados para pagar', coisa: 'os dados para pagar', unica: true },
  dados_comep: { onde: 'Configurações', nome: 'Dados do COMEP', coisa: 'o COMEP' },
  valores_contribuicao: { onde: 'Configurações', nome: 'Valores da contribuição', coisa: 'o valor da contribuição[ ({categoria}, {tipo})]', criar: 'Lançou {}[: {valor}]', quando: { assembleia_informada_em: 'Informou a assembleia que aprovou {}' } },
  config_financeiro: { onde: 'Configurações', nome: 'Vencimentos', coisa: 'os vencimentos', unica: true, quando: { cobranca_automatica_desde: 'Liberou a cobrança automática' } },
  config_assembleias: { onde: 'Configurações', nome: 'Regras das assembleias', coisa: 'as regras das assembleias', unica: true },
  config_igrejas: { onde: 'Configurações', nome: 'Prazos da regularização das igrejas', coisa: 'os prazos da regularização', unica: true },
  config_carga_inicial: { onde: 'Configurações', nome: 'Datas do cadastro inicial', coisa: 'as datas do cadastro inicial', unica: true },
  config_patrimonio: { onde: 'Configurações', nome: 'Regras dos empréstimos', coisa: 'as regras dos empréstimos', unica: true },
  titulos_ministeriais: { onde: 'Configurações', nome: 'Lista de títulos', coisa: 'o título[ {nome}] da lista', criar: 'Criou {}' },
  denominacoes: { onde: 'Configurações', nome: 'Denominações', coisa: 'a denominação[ {nome}]', criar: 'Criou {}' },
  bairros: { onde: 'Configurações', nome: 'Bairros', coisa: 'o bairro[ {nome}]', criar: 'Criou {}' },
  ambiente: { onde: 'Configurações', nome: 'Banco de teste', coisa: 'a marca do banco de teste', unica: true },

  // ---------- a privacidade e os avisos ----------
  termos_uso: { onde: 'Privacidade', nome: 'Termo de uso de dados', coisa: 'a versão[ {versao}] do termo de uso de dados', criar: 'Escreveu {}', quando: { publicado_em: 'Publicou {}' } },
  termo_aceites: { onde: 'Privacidade', nome: 'Aceites do termo', coisa: `o aceite do termo de uso de dados${daPessoa}`, criar: 'Aceitou o termo de uso de dados' },
  termo_adiamentos: { onde: 'Privacidade', nome: 'Adiamentos do termo', coisa: `o adiamento do termo de uso de dados${daPessoa}`, criar: 'Deixou para depois o termo de uso de dados' },
  privacidade_escolhas: { onde: 'Privacidade', nome: 'Escolhas de avisos e aparições', coisa: `as escolhas de avisos e aparições${daPessoa}` },
  pedidos_titular: {
    onde: 'Privacidade',
    nome: 'Pedidos sobre os próprios dados',
    coisa: `o pedido[ ({tipo})]${daPessoa}`,
    criar: 'Fez {}',
    quando: daSituacao({ atendido: 'Atendeu {}', recusado: 'Não atendeu {}', desistiu: 'Desistiu d{}' }),
  },
  limpeza_config: { onde: 'Privacidade', nome: 'Limpeza dos dados de quem saiu', coisa: 'a limpeza dos dados de quem saiu', unica: true },
  limpezas_dados: { onde: 'Privacidade', nome: 'Dados apagados a pedido', coisa: `os dados${daPessoa}`, criar: 'Apagou, a pedido, {}' },
  limpeza_guardas: {
    onde: 'Privacidade',
    nome: 'Dados guardados por um motivo da lei',
    coisa: `a guarda dos dados${daPessoa}`,
    criar: (l) => (l.pedido_id ? `Conferiu e soltou a exclusão recusada${daPessoa}` : 'Abriu {}'),
    quando: { arquivado_em: 'Encerrou {}' },
  },
  notificacoes: { onde: 'Avisos', nome: 'Avisos no sino', coisa: 'o aviso[ “{titulo}”][ a {pessoa_id}]', criar: 'Mandou {}', quando: { lida_em: 'Leu o aviso[ “{titulo}”]', push_enviado_em: 'Mandou ao celular {}' } },
  notificacao_preferencias: { onde: 'Avisos', nome: 'O que chega no celular', coisa: `as escolhas de avisos no celular${daPessoa}` },
  inscricoes_push: { onde: 'Avisos', nome: 'Aparelhos que recebem avisos', coisa: `os avisos no aparelho${daPessoa}`, criar: 'Ligou {}', quando: { arquivado_em: 'Desligou {}', 'arquivado_em=': 'Ligou de novo {}' } },
  config_notificacoes: { onde: 'Avisos', nome: 'Avisos do dia', coisa: 'o dia dos últimos avisos', unica: true, quando: { ultimo_dia_gerado: 'Gerou os avisos[ de {ultimo_dia_gerado}]' } },
}

/** Os módulos da etiqueta "Onde", em ordem alfabética. */
export const MODULOS_DA_AUDITORIA = [...new Set(Object.values(AREAS).map((a) => a.onde))].sort((a, b) => a.localeCompare(b, 'pt-BR'))

// ---------- Os campos ----------

/**
 * O nome de cada campo, com o artigo ("Mudou o telefone…"; no painel, "Telefone"). A chave é a coluna; quando o mesmo nome
 * de coluna quer dizer coisas diferentes, a chave 'tabela.coluna' vale primeiro.
 */
export const CAMPOS: Record<string, string> = {
  // o que se repete em muitas áreas
  nome: 'o nome', titulo: 'o título', texto: 'o texto', descricao: 'a descrição', tipo: 'o tipo', situacao: 'a situação', ordem: 'a ordem', valor: 'o valor',
  numero: 'o número', ano: 'o ano', data: 'a data', inicio: 'o início', fim: 'o fim', desde: 'a data de início', ate: 'o prazo final', item: 'o item', observacao: 'a observação',
  observacoes: 'as observações', motivo: 'o motivo', categoria: 'a categoria', quantidade: 'a quantidade', origem: 'a origem', papel: 'o papel', documento: 'o documento', local: 'o local',
  pix_tipo: 'o tipo da chave PIX', pix_chave: 'a chave PIX', pix_nome: 'o nome de quem está a chave PIX', banco: 'o banco', agencia: 'a agência', conta: 'a conta',
  gerado_em: 'o primeiro dia com isentos', finalidade: 'a finalidade', cargo: 'o cargo', prazo: 'o prazo', resposta: 'a resposta', resumo: 'o resumo', codigo: 'o código', exercicio: 'o exercício', competencia: 'o mês',
  telefone: 'o telefone', email: 'o e-mail', endereco: 'o endereço', cep: 'o CEP', sigla: 'a sigla', cnpj: 'o CNPJ', funcao: 'a função', aparelho: 'o aparelho', motivo_recusa: 'o motivo da recusa',
  motivo_cancelamento: 'o motivo do cancelamento', motivo_encerramento: 'o motivo do encerramento', pastor_presidente: 'a marca de presidente da igreja', ata: 'a ata',
  // a quem ou a que o registro se refere
  pessoa_id: 'a pessoa', igreja_id: 'a igreja', associado_id: 'o associado', encontro_id: 'o encontro', evento_id: 'o evento', titulo_id: 'o título ministerial', bairro_id: 'o bairro',
  denominacao_id: 'a denominação', categoria_id: 'a categoria', conta_id: 'a conta', comissao_id: 'a comissão', item_id: 'o bem', filial_id: 'o ponto de encontro', votacao_id: 'a votação',
  autor_id: 'o autor', responsavel_id: 'o responsável', solicitante_id: 'a pessoa que pediu', igreja_pedida_id: 'a igreja pedida', titulo_pedido_id: 'o título pedido', pedido_id: 'o pedido',
  conta_banco_id: 'a conta do banco', conta_dinheiro_id: 'a conta do dinheiro', exclusivo_igreja_id: 'a igreja do modelo', orcamento_encontro_id: 'a assembleia do orçamento',
  desligamento_pessoa_id: 'o associado do desligamento', jubilacao_pessoa_id: 'o associado da jubilação',
  conta_pessoa_id: 'o cadastro da conta', em_maos: 'a marca de entrega em mãos',
  // as pessoas e os ministros
  cpf: 'o CPF', nome_mae: 'o nome da mãe', nome_pai: 'o nome do pai', foto_caminho: 'a foto', numero_registro: 'o número de registro', forma_admissao: 'a forma de entrada',
  admitido_em: 'a data de admissão', assembleia_data: 'a data da assembleia', assembleia_ata: 'a ata da assembleia', jubilado: 'a marca de jubilado', suspenso_em: 'a suspensão do título',
  'titulos_pessoa.desde': 'a data da consagração', igreja_informada: 'a igreja escrita', ligado_em: 'a data da ligação', inciso: 'o motivo no estatuto', encontrado: 'a marca de CPF já usado por outra pessoa',
  campo: 'o dado', valor_atual: 'o dado de antes', valor_pedido: 'o dado pedido', respondido_em: 'a data da resposta', nome_arquivo: 'o nome do arquivo', apagar_em: 'o dia de apagar o arquivo',
  apagado_em: 'a data em que o arquivo foi apagado', expira_em: 'a validade', usado_em: 'a data de uso',
  // as inscrições
  titulo_desde: 'a data do título', denominacao_informada: 'a denominação escrita', comprovante_caminho: 'o comprovante', declara_principios_fe: 'a declaração dos princípios de fé',
  declara_estatuto: 'a declaração de conhecer o estatuto', consente_lgpd: 'a autorização do uso dos dados', declaracoes_em: 'a data das declarações', enviado_em: 'a data do envio',
  mensagem_pendencia: 'a correção pedida', aceite_diretor_em: 'a data da conferência da diretoria', decisao_em: 'a data da decisão', conferindo_desde: 'o começo da conferência',
  igreja_bairro: 'o bairro da igreja', conferido_em: 'a data da conferência',
  // as igrejas
  bairro: 'o bairro escrito', presidente_nome: 'o nome do presidente', cadastro: 'o tipo de cadastro', natureza_juridica: 'a natureza jurídica', natureza_prazo: 'o prazo da natureza jurídica',
  natureza_desde: 'a data da natureza jurídica', natureza: 'a natureza jurídica', fundada_em: 'o ano de fundação', membros: 'o número de membros', site: 'o site', convencao: 'a convenção',
  ativada_em: 'a data de ativação', nomes_conhecidos: 'os outros nomes da igreja', mandato_max_anos: 'o mandato máximo da diretoria', arquivo_caminho: 'o arquivo', valido_de: 'o começo da validade',
  conferir_quem_preside_em: 'o dia da posse, em que o sistema confere quem preside',
  valido_ate: 'a validade', muda_natureza: 'a marca de mudança da natureza', canal: 'o caminho do envio', motivo_conferencia: 'o motivo da conferência', encerrado_em: 'a data de encerramento',
  acrescentado_em: 'a data do acréscimo', acrescentada_em: 'a data do acréscimo', conferencia: 'a conferência', confirmou_estatuto: 'a confirmação do estatuto', retirado_em: 'a data da retirada',
  latitude: 'a localização (latitude)', longitude: 'a localização (longitude)', tamanho: 'o tamanho do arquivo', antes: 'o antes', depois: 'o depois', desfeita_em: 'a data em que foi desfeita',
  motivo_desfazer: 'o motivo de desfazer', decidido_em: 'a data da decisão', a_partir_de: 'a data de início',
  quem_tem_id: 'a pessoa com o acesso de presidente', eleito_nome: 'o nome do eleito', eleito_id: 'o eleito', posse: 'a posse', acerto: 'o acerto', motivo_acerto: 'a forma como conferiu',
  acertada_em: 'a data do acerto',
  // o financeiro
  vencimento: 'o vencimento', pago_em: 'a data do pagamento', valor_pago: 'o valor pago', forma_pagamento: 'a forma de pagamento', confirmado_em: 'a data da confirmação', cancelada_como: 'a forma do cancelamento',
  meses_do_anual: 'os meses da anuidade', data_pagamento: 'a data do pagamento', forma: 'a forma de pagamento', analisado_em: 'a data da análise', recebido_por_nome: 'a pessoa que recebeu', recebido_por_papel: 'o cargo de quem recebeu',
  cancelado_em: 'a data do cancelamento', cancelado_por_nome: 'a pessoa que cancelou', igreja_cnpj: 'o CNPJ da igreja', comep_cnpj: 'o CNPJ do COMEP', vigente_desde: 'a data em que passa a valer', aprovado_em_assembleia: 'a data da assembleia',
  cobrancas: 'a quantidade de contribuições', associados: 'a quantidade de associados', diferenca: 'a diferença', valor_antes: 'o valor de antes', valor_depois: 'o valor de depois',
  anual_novo: 'a anuidade nova', autorizado_em: 'a data da autorização', saldo_inicial: 'o saldo inicial', saldo_inicial_em: 'a data do saldo inicial', plano_trabalho: 'o plano de trabalho', mes: 'o mês',
  responsavel: 'o responsável', nota_tesouraria: 'a nota da tesouraria', fechado_em: 'a data do fechamento', analise_diretoria: 'a análise da diretoria', parecer: 'o parecer', parecer_texto: 'o texto do parecer',
  parecer_em: 'a data do parecer', aprovado_assembleia: 'a aprovação da assembleia', motivo_devolucao: 'o motivo da devolução', acao: 'o passo', ultimo: 'o último número', decisao: 'a decisão',
  ressalva: 'a ressalva', entradas: 'as entradas', saidas: 'as saídas', lancamentos: 'a quantidade de lançamentos', saldo_inicio: 'o saldo no começo', saldo_fim: 'o saldo no fim', sem_movimento: 'a marca de mês sem movimento',
  assinado_em: 'a data da assinatura', pergunta: 'a pergunta', perguntado_em: 'a data da pergunta', resposta_arquivo: 'o arquivo da resposta',
  // as assembleias, a diretoria, as comissões e as votações
  edital: 'o edital', fundamento: 'o fundamento', convocado_em: 'a data da convocação', presenca_encerrada_em: 'o fim da lista de presença', instalada_em: 'a hora da instalação', chamada: 'a chamada',
  aptos_na_instalacao: 'os associados aptos na instalação', presentes_aptos_na_instalacao: 'os aptos presentes na instalação', presentes_na_instalacao: 'os presentes na instalação',
  segunda_chamada_minutos: 'o tempo até a segunda chamada', roteiro_abertura: 'a abertura do roteiro', deliberativo: 'a marca de item que vai a votação', maioria: 'a maioria pedida', incluido_em: 'a data da inclusão',
  confirmou_em: 'a data da confirmação', presente_em: 'a hora da presença', 'encontro_presencas.forma': 'a forma da marcação', quem_e: 'a apresentação', chegou_em: 'a hora da chegada', enviada_em: 'a data do envio',
  decidida_em: 'a data da decisão', motivo_decisao: 'o motivo da decisão', votantes: 'a quantidade de votantes', a_favor: 'os votos a favor', contra: 'os votos contra', abstencoes: 'as abstenções',
  aprovada: 'a aprovação', desligamento_inciso: 'o motivo do desligamento', protocolada_em: 'a data do protocolo', anulada_em: 'a data da anulação', motivo_anulacao: 'o motivo da anulação',
  assinada_presidente_em: 'a assinatura da presidência', assinada_secretario_em: 'a assinatura da secretaria', assinada_presidente_cargo: 'o cargo de quem assinou pela presidência',
  assinada_secretario_cargo: 'o cargo de quem assinou pela secretaria', justificativa: 'a justificativa', pauta: 'a pauta', atingido_em: 'a data em que completou as assinaturas', retirada_em: 'a retirada da assinatura',
  area: 'a área', encerrada_em: 'a data de encerramento', coordenador: 'a marca de coordenador', 'comissao_membros.ate': 'a data de saída', 'isencoes.ate': 'o dia em que voltou a pagar', quem_vota: 'a regra de quem vota', secreta: 'a marca de voto secreto', max_escolhas: 'o número de escolhas',
  parcial_visivel: 'a marca de parcial à vista', fecha_em: 'o fim da votação', aberta_em: 'a data de abertura', aptos: 'a quantidade de aptos', votou_em: 'a hora do voto',
  // os eventos, o patrimônio e o mural
  orcamento: 'o orçamento', orcamento_aprovado_em: 'a data da aprovação do orçamento', orcamento_definido_em: 'a data do orçamento', inscricao: 'a marca de inscrição aberta', inscricao_publica: 'a marca de inscrição pelo site',
  inscricao_ate: 'o prazo da inscrição', vagas: 'as vagas', taxa: 'a taxa', publicado_em: 'a data da publicação', igreja: 'a igreja', cancelada_em: 'a data do cancelamento', aceite_em: 'a data do aceite',
  aceite_texto: 'o texto do aceite', emprestavel: 'a marca de bem que se empresta', forma_aquisicao: 'a forma de aquisição', adquirido_em: 'a data da aquisição', valor_unitario: 'o valor de cada um',
  local_guarda: 'o local onde fica', retirada: 'o dia da retirada', devolucao: 'o dia da devolução', termo_texto: 'o termo de compromisso', termo_aceito_em: 'o aceite do termo de compromisso',
  retirado_por_nome: 'a pessoa que retirou', devolvido_em: 'a data da devolução', observacao_devolucao: 'a observação da devolução', devolvida: 'a quantidade devolvida', no_site: 'a marca de aviso no site', fixado: 'a marca de aviso fixado',
  // as credenciais
  foto_publica: 'a foto na página de conferir', substituida_em: 'a data da substituição', motivo_substituicao: 'o motivo da substituição', valida_ate: 'a validade', renovada_em: 'a data da renovação',
  prioridade: 'a ordem', regra: 'a regra de quem recebe', em_uso: 'a marca de modelo em uso', exclusivo_valor: 'o valor do modelo exclusivo', exclusivo_pago_em: 'a data do pagamento', modelo: 'o desenho',
  fim_mandato: 'o fim do mandato da diretoria', texto_verso: 'o texto do verso da credencial',
  // a administração
  perfil: 'o perfil', 'perfis_acesso.valido_ate': 'a data em que o perfil acaba', motivo_data: 'o motivo da data', motivo_retirada: 'o motivo da retirada', endereco_sede: 'o endereço da sede', whatsapp: 'o WhatsApp', instagram: 'o Instagram', facebook: 'o Facebook', youtube: 'o YouTube',
  reunioes_mensais: 'o dia das reuniões mensais', assembleia_informada_em: 'a data em que a assembleia foi informada', dia_vencimento_mensal: 'o dia de vencimento da mensalidade', dia_vencimento_anual: 'o dia de vencimento da anuidade',
  prazo_taxa_inscricao: 'o prazo da taxa de inscrição', cobranca_automatica_desde: 'a data da cobrança automática', antecedencia_dias: 'a antecedência da convocação', meses_ago: 'os meses da assembleia ordinária',
  dia_minimo_ago: 'o primeiro dia da assembleia ordinária', minutos_segunda_chamada: 'o tempo até a segunda chamada', faltas_aviso: 'as faltas para avisar o associado', faltas_pauta: 'as faltas para o desligamento',
  anos_mandato: 'o mandato da diretoria', membros_conselho_fiscal: 'o número de membros do Conselho Fiscal', prazo_pedido_age_dias: 'o prazo do pedido de assembleia', transicao_ate: 'o fim da transição',
  dias_para_mandar: 'o prazo para mandar os documentos', dias_cartao_cnpj: 'o prazo do Cartão CNPJ', readequacao_ate: 'o fim da readequação', dias_tolerancia_alvara: 'a tolerância do alvará',
  dias_apos_recusa: 'o prazo depois da recusa', dias_natureza: 'o prazo da associação privada', dias_readequacao: 'o prazo da igreja sem registro', termina_em: 'o fim do cadastro inicial',
  prazo_ligar_igreja: 'o prazo para ligar a igreja', 'config_patrimonio.antecedencia_dias': 'a antecedência do pedido', prazo_maximo_dias: 'o prazo do empréstimo', exige_em_dia: 'a exigência de estar em dia',
  texto_termo: 'o termo de compromisso', tradicao: 'a tradição', logotipo: 'o logotipo', logotipo_em: 'a data do logotipo', de_teste: 'a marca de banco de teste',
  // a privacidade e os avisos
  versao: 'a versão', partes: 'o texto do termo', mudancas: 'o que mudou no termo', minuta: 'a marca de rascunho', vale_a_partir: 'a data em que passa a valer', aceito_em: 'a data do aceite',
  dado_sensivel: 'a autorização do dado sobre a fé', primeiro_em: 'a primeira vez', receber_whatsapp: 'os avisos pelo WhatsApp', aparecer_aniversariantes: 'a presença na lista de aniversariantes',
  responder_ate: 'o prazo da resposta', urgente: 'a marca de urgente', quando: 'a data do aviso', lida_em: 'a data da leitura', push_enviado_em: 'o envio ao celular', ativou_em: 'a data em que ligou os avisos',
  recusou_em: 'a data em que não quis os avisos', tipos_desligados: 'os avisos desligados', silencio_noite: 'o silêncio à noite', ultimo_envio_em: 'o último aviso enviado', motivo_arquivo: 'o motivo de parar',
  ultimo_dia_gerado: 'o dia dos últimos avisos', ligada: 'a limpeza ligada', por_dia: 'o máximo de pessoas por dia', marca: 'o banco em que ligou', ligada_em: 'a data em que ligou',
  desistiu_em: 'a data em que voltou atrás', como_desistiu: 'a forma como a pessoa pediu para voltar atrás', situacao_antes: 'a situação de antes',
  volta_confirmada_em: 'a confirmação da volta com a pessoa',
  // a digital ou o rosto do aparelho
  'config_digital.ligada_em': 'a data em que passou a valer', prazo_ate: 'o prazo para cadastrar', mudada_por: 'o nome de quem ligou ou desligou', falhou_em: 'a data do último erro', falha: 'o último erro', 'digitais.motivo_arquivo': 'o motivo',
}

/**
 * Os campos que não aparecem: o que só liga uma tabela a outra, os controles do sistema, o que a auditoria já guarda mascarado e
 * quem fez cada passo (o "Quem" já diz). A marca de arquivado vira a frase ("Arquivou…").
 */
export const SO_DO_SISTEMA = new Set([
  'id', 'criado_por', 'criado_em', 'atualizado_em', 'arquivado_em', 'por', 'usuario_id', 'auth', 'p256dh', 'endpoint', 'segredo', 'impressao', 'balde', 'caminho', 'chave', 'link',
  'falhas', 'push_tentativas', 'conta_no_atingimento', 'atingido_por', 'valor_anterior', 'valor_novo', 'opcoes', 'roteiro_atual', 'evento_inscricoes.origem', 'sistema',
  'transferencia_id', 'cobranca_id', 'lancamento_id', 'exclusivo_lancamento_id', 'vinculo_id', 'titulo_pessoa_id', 'termo_id', 'versao_id', 'modelo_id', 'documento_id', 'recompoe_id', 'substitui_id',
  'diretoria_id', 'deliberacao_id', 'pauta_id', 'reajuste_id', 'orcamento_id', 'balanco_id', 'chave_id', 'mes_id', 'emprestimo_id', 'pedidos_associacao.associado_id', 'balancos.resumo',
  'saida_mandato_id', 'saida_revista', 'data_antes_da_saida', 'guardada_desde', 'tirado_pela_assembleia_em', 'mandatos_encerrados_vistos.mandato_id',
  'pedidos_correcao_anexos.pedido_id', 'pedido_age_assinaturas.pedido_id', 'notas_da_secretaria.pedido_id', 'ministros_a_ligar.pedido_id',
  'codigo_id', 'ligacoes_cadastro.divergencias',
  'limpezas_dados.pedido_id', 'pedidos_titular.pedido_associacao_id', 'limpezas_dados.o_que', 'limpeza_guardas.pedido_id',
])
export const escondido = (tabela: string, coluna: string) => SO_DO_SISTEMA.has(coluna) || SO_DO_SISTEMA.has(`${tabela}.${coluna}`) || coluna.endsWith('_por')

/** O nome do campo com o artigo; vazio quando ele não aparece. */
export const nomeDoCampo = (tabela: string, coluna: string): string | null =>
  escondido(tabela, coluna) ? null : (CAMPOS[`${tabela}.${coluna}`] ?? CAMPOS[coluna] ?? null)

// ---------- Os códigos ----------

const doItem = Object.fromEntries(ITENS_DO_PEDIDO.map((i) => [i.chave, i.nome]))
const TIPO_DO_LANCAMENTO = { entrada: 'Entrada', saida: 'Saída' }

/** O que cada código quer dizer, por 'tabela.coluna' (ou só pela coluna, quando é sempre o mesmo). */
export const CODIGOS: Record<string, Record<string, string>> = {
  perfil: NOME_DO_PERFIL,
  maioria: NOME_DA_MAIORIA,
  parecer: NOME_DO_PARECER,
  forma_admissao: NOME_DA_FORMA_ADMISSAO,
  forma_aquisicao: NOME_DA_FORMA_AQUISICAO,
  tradicao: NOME_DA_TRADICAO,
  natureza: NOME_DA_NATUREZA,
  natureza_juridica: NOME_DA_NATUREZA,
  quem_vota: NOME_DE_QUEM_VOTA,
  cancelada_como: COMO_FOI_CANCELADA,
  conferencia: SITUACAO_DO_CARGO,
  inciso: NOME_DO_INCISO,
  desligamento_inciso: NOME_DO_INCISO,
  cadastro: { completo: 'Com registro (CNPJ)', sem_registro: 'Sem registro', em_analise: 'Em análise' },
  canal: { igrejas: 'Pela ficha da igreja, no COMEP', portal: 'Pela Minha igreja' },
  chamada: { primeira: 'Primeira chamada', segunda: 'Segunda chamada' },
  decisao: { aprovado: 'Aprovado', aprovado_com_ressalva: 'Aprovado com ressalva' },
  motivo_arquivo: {
    saiu: 'A pessoa desligou os avisos ou saiu',
    expirou: 'O navegador encerrou a inscrição',
    outra_pessoa: 'Outra pessoa entrou no aparelho',
    falhou: 'Os envios falharam',
    limite: 'Passou do limite de aparelhos',
    endereco_recusado: 'O navegador recusou o endereço',
  },
  'associados.situacao': NOME_DA_SITUACAO,
  'balancos.situacao': NOME_DA_SITUACAO_BALANCO,
  'categorias_financeiras.tipo': TIPO_DO_LANCAMENTO,
  'dados_pagamento.pix_tipo': { cnpj: 'CNPJ', email: 'E-mail', telefone: 'Telefone', aleatoria: 'Aleatória' },
  'cobrancas.categoria': NOME_DA_CATEGORIA,
  'cobrancas.situacao': SITUACAO_DA_CONTRIBUICAO,
  'cobrancas.tipo': PLANO,
  'codigos_acesso.finalidade': FINALIDADE_DO_CODIGO,
  'comissao_registros.tipo': NOME_DO_REGISTRO,
  'comissoes.tipo': NOME_DO_TIPO_COMISSAO,
  'contas_financeiras.tipo': { caixa: 'Dinheiro em caixa', banco: 'Banco' },
  'duvidas_quem_preside.acerto': { continua: 'Continua com quem tinha o acesso', mudou: 'Mudou quem preside' },
  'credencial_modelos.tipo': { padrao: 'Padrão', grupo: 'De um grupo', exclusivo: 'Exclusivo de uma igreja', readequacao: 'De readequação' },
  'emprestimos.situacao': NOME_DA_SITUACAO_EMPRESTIMO,
  'encontro_pauta.origem': { edital: 'Na convocação', periodo: 'Depois da convocação' },
  'encontro_presencas.forma': COMO_MARCOU,
  'encontros.situacao': NOME_DA_SITUACAO_ENCONTRO,
  'encontros.tipo': NOME_DO_TIPO,
  'evento_inscricoes.situacao': NOME_DA_SITUACAO_INSCRICAO,
  'eventos.situacao': NOME_DA_SITUACAO_EVENTO,
  'eventos.tipo': NOME_DO_TIPO_EVENTO,
  'igreja_analise_itens.item': NOME_DO_ITEM_ANALISE,
  'igreja_analise_itens.situacao': SITUACAO_DO_ITEM,
  'igreja_documentos.situacao': { pendente: 'Esperando a conferência', conferido: 'Conferido', recusado: 'Recusado' },
  'igreja_documentos.tipo': DOCUMENTO_DA_IGREJA,
  'igreja_filiais.tipo': NOME_DO_TIPO_FILIAL,
  'informes_pagamento.situacao': SITUACAO_DO_PAGAMENTO,
  'justificativas_falta.situacao': SITUACAO_DA_JUSTIFICATIVA,
  'lancamentos.situacao': NOME_DA_SITUACAO_LANCAMENTO,
  'lancamentos.tipo': TIPO_DO_LANCAMENTO,
  'mandatos.cargo': NOME_DO_CARGO,
  'mudancas_igreja.campo': {
    titulo: 'Título',
    suspensao: 'Suspensão do título',
    devolucao: 'Devolução do título',
    consagracao: 'Data da consagração',
    funcao: 'Função',
    desvinculo: 'Saída da igreja',
  },
  'mudancas_igreja.papel': { preside: 'Preside a igreja', secretario: 'Secretário da igreja, com acesso' },
  'notas_da_secretaria.tipo': { recado: 'Recado', anotacao: 'Anotação interna' },
  'notificacoes.tipo': { ...NOME_DO_TIPO_AVISO, pedido: 'Pedido de associação', recado: 'Recado do COMEP' },
  'notificacao_preferencias.tipos_desligados': NOME_DO_TIPO_AVISO,
  'pedidos_age.situacao': SITUACAO_DO_PEDIDO_DE_AGE,
  'pedidos_associacao.situacao': NOME_DA_SITUACAO_PEDIDO,
  'pedidos_associacao_itens.item': doItem,
  'pedidos_associacao_itens.situacao': SITUACAO_DO_ITEM,
  'pedidos_correcao.campo': CAMPO_DA_CORRECAO,
  'pedidos_correcao.situacao': SITUACAO_DA_CORRECAO,
  'pedidos_correcao_anexos.documento': NOME_DO_DOCUMENTO,
  'pedidos_correcao_anexos.papel': { prova: 'A prova do dado', ata: 'A ata que mudou o estatuto' },
  'pedidos_titular.situacao_antes': NOME_DA_SITUACAO_PEDIDO,
  'pedidos_titular.situacao': { pendente: 'Esperando a secretaria', atendido: 'Atendido', recusado: 'Não atendido', desistiu: 'A pessoa desistiu do pedido' },
  'pedidos_titular.tipo': { exclusao: 'Exclusão dos dados', retirada: 'Retirada do consentimento' },
  'pedidos_troca_igreja.situacao': NOME_DA_SITUACAO_TROCA,
  'planos_contribuicao.tipo': PLANO,
  'reajustes_cobrancas.papel': { tesouraria: 'Tesouraria', presidência: 'Presidência' },
  'recibos.origem': { contribuicao: 'Contribuição', modelo_exclusivo: 'Modelo exclusivo da credencial' },
  'recibos.situacao': { valido: 'Válido', cancelado: 'Cancelado' },
  'recibos.tipo': PLANO,
  'valores_contribuicao.categoria': NOME_DA_CATEGORIA,
  'valores_contribuicao.tipo': PLANO,
  'votacao_opcoes.papel': { a_favor: 'A favor', contra: 'Contra', abstencao: 'Abstenção' },
  'votacoes.situacao': { rascunho: 'Rascunho', aberta: 'Aberta', encerrada: 'Encerrada', cancelada: 'Cancelada' },
  'votacoes.tipo': NOME_DO_TIPO_VOTACAO,
}

/** Os códigos de um campo; null quando ele não é de código. */
export const codigosDe = (tabela: string, coluna: string): Record<string, string> | null => CODIGOS[`${tabela}.${coluna}`] ?? CODIGOS[coluna] ?? null

// ---------- Como se escreve cada valor ----------

export const EM_REAIS = new Set([
  'valor', 'valor_pago', 'valor_antes', 'valor_depois', 'anual_novo', 'diferenca', 'exclusivo_valor', 'entradas', 'saidas', 'saldo_inicial', 'saldo_inicio', 'saldo_fim', 'orcamento', 'taxa', 'valor_unitario',
])
export const UNIDADE: Record<string, readonly [string, string]> = Object.fromEntries([
  ...['antecedencia_dias', 'prazo_maximo_dias', 'prazo_pedido_age_dias', 'prazo_taxa_inscricao', 'dias_para_mandar', 'dias_cartao_cnpj', 'dias_tolerancia_alvara', 'dias_apos_recusa', 'dias_natureza', 'dias_readequacao'].map((c) => [c, ['dia', 'dias'] as const]),
  ...['minutos_segunda_chamada', 'segunda_chamada_minutos'].map((c) => [c, ['minuto', 'minutos'] as const]),
  ...['anos_mandato', 'mandato_max_anos'].map((c) => [c, ['ano', 'anos'] as const]),
])
/** Os campos que guardam o endereço de um arquivo: aparece que há um arquivo, e não o endereço. */
export const ARQUIVOS = new Set(['foto_caminho', 'foto_publica', 'comprovante_caminho', 'arquivo_caminho', 'resposta_arquivo', 'logotipo'])

/**
 * De onde vem o nome de cada ligação. Em `pedidos_associacao` e `associados`, o nome é o da pessoa. O que não está aqui nem nos
 * escondidos não tem nome para mostrar.
 */
export const LIGACOES: Record<string, string> = {
  pessoa_id: 'pessoas', autor_id: 'pessoas', responsavel_id: 'pessoas', solicitante_id: 'pessoas', desligamento_pessoa_id: 'pessoas', jubilacao_pessoa_id: 'pessoas',
  quem_tem_id: 'pessoas', eleito_id: 'pessoas', conta_pessoa_id: 'pessoas',
  igreja_id: 'igrejas', igreja_pedida_id: 'igrejas', exclusivo_igreja_id: 'igrejas',
  titulo_id: 'titulos_ministeriais', titulo_pedido_id: 'titulos_ministeriais', bairro_id: 'bairros', denominacao_id: 'denominacoes', categoria_id: 'categorias_financeiras',
  conta_id: 'contas_financeiras', conta_banco_id: 'contas_financeiras', conta_dinheiro_id: 'contas_financeiras', comissao_id: 'comissoes', item_id: 'patrimonio_itens', filial_id: 'igreja_filiais',
  encontro_id: 'encontros', orcamento_encontro_id: 'encontros', evento_id: 'eventos', votacao_id: 'votacoes', associado_id: 'associados', 'pedidos_associacao_itens.pedido_id': 'pedidos_associacao',
}
export const ligacaoDe = (tabela: string, coluna: string): string | null => (escondido(tabela, coluna) ? null : (LIGACOES[`${tabela}.${coluna}`] ?? LIGACOES[coluna] ?? null))

/** Os campos em que alguém escreve um nome, sem ligar ao cadastro, e os títulos: a busca olha dentro deles. */
export const NOMES_ESCRITOS = [
  'nome', 'titulo', 'descricao', 'presidente_nome', 'nomes_conhecidos', 'recebido_por_nome', 'cancelado_por_nome', 'retirado_por_nome', 'responsavel', 'igreja', 'igreja_informada',
]

/** As áreas das ligações e dos nomes escritos que só poucas têm: a busca nem abre o registro das outras, e fica rápida. */
export const SO_NAS_AREAS: Record<string, string[]> = {
  autor_id: ['avisos', 'comissao_registros', 'pedidos_age'], responsavel_id: ['eventos', 'igreja_filiais'], solicitante_id: ['emprestimos'], associado_id: ['desligamentos'],
  desligamento_pessoa_id: ['deliberacoes', 'encontro_pauta'], jubilacao_pessoa_id: ['encontro_pauta'], pedido_id: ['pedidos_associacao_itens'], igreja_pedida_id: ['pedidos_correcao'],
  conta_pessoa_id: ['ligacoes_cadastro'], exclusivo_igreja_id: ['credencial_modelos'], presidente_nome: ['igrejas'], nomes_conhecidos: ['igrejas'], recebido_por_nome: ['recibos'], cancelado_por_nome: ['recibos'],
  retirado_por_nome: ['emprestimos'], responsavel: ['plano_atividades'], igreja: ['evento_inscricoes'], igreja_informada: ['ministros_a_ligar', 'pedidos_associacao', 'pedidos_troca_igreja'],
}
