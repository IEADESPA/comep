// A privacidade (telas novas, Fase 5.5, parte 13): o termo de uso de dados (LGPD), com versão e aceite;
// Meu perfil › Privacidade (o termo aceito, os meus dados, retirar o consentimento e quem mexeu nos dados);
// a secretaria (as versões, o rascunho, publicar, o lembrete e os pedidos).
import { erroDoAceite, erroDoAdiamento } from '../utilitarios/aceiteDoTermo'
import type { DocumentoDaProva } from '../utilitarios/correcao'
import type { FormaAdmissao, SituacaoAssociado } from './associados'
import { cliente, falha, ok, type Resultado } from './cliente'
import type { CategoriaContribuicao, TipoValor } from './configuracoes'
import type { Cargo } from './diretoria'
import type { FormaDaPresenca, IncisoDesligamento, Maioria } from './encontros'
import type { SituacaoInscricao, TipoEvento } from './eventos'
import type { ItemDoHistorico } from './igrejaEdita'
import type { CampoCorrecao, CampoCorrecaoIgreja, SituacaoPedidoCorrecao, TipoFilial } from './igrejas'
import type { TipoEscolhivel } from './notificacoes'
import type { SituacaoEmprestimo } from './patrimonio'
import type { ItemPedido, SituacaoItem, SituacaoPedido } from './pedidos'
import type { SituacaoPedidoAge } from './pedidosAge'
import type { Perfil } from './perfis'
import type { SituacaoTroca } from './portal'

export type PontoDoResumo = { icone: string; titulo: string; texto: string }
export type ParteDoTermo = { titulo: string; texto: string }

export type Termo = {
  id: string
  versao: number
  resumo: PontoDoResumo[]
  partes: ParteDoTermo[]
  mudancas: string[]
  minuta: boolean
  vale_a_partir: string
  publicado_em: string | null
  /** o meu aceite desta versão (null: ainda não aceitei) */
  aceite?: { aceito_em: string; aparelho: string | null } | null
}

export type MeuTermo = {
  /** tem algum perfil (o termo é para quem é do COMEP; o candidato consente no pedido de associação) */
  do_comep: boolean
  /** a versão que vale hoje */
  atual: Termo | null
  /** a versão já publicada que passa a valer depois */
  proxima: Termo | null
  /** a versão a aceitar agora (null: nada a aceitar) */
  pedir: Termo | null
  /** o último dia em que o "Agora não" ainda vale: 7 dias do primeiro adiamento (termo-lgpd-3; null: nada a adiar) */
  adiar_ate?: string | null
  /** ainda dá para adiar (false: passou dos 7 dias, só aceitando) */
  pode_adiar?: boolean | null
}

export async function meuTermo(): Promise<Resultado<MeuTermo>> {
  const { data, error } = await cliente().rpc('meu_termo')
  return error ? falha(error) : ok(data as MeuTermo)
}

/**
 * "Agora não": guarda o primeiro adiamento da versão e devolve o último dia do prazo (7 dias). Sem resposta a tempo, a
 * tela pede o toque de novo (src/utilitarios/aceiteDoTermo.ts).
 */
export async function adiarTermo(termoId: string): Promise<Resultado<string>> {
  const { data, error } = await cliente().rpc('adiar_termo', { p_termo_id: termoId })
  return error ? { dados: null, erro: erroDoAdiamento(error) } : ok(data as string)
}

export async function aceitarTermo(dados: {
  termoId: string
  aparelho: string
  dadoSensivel: boolean
  /** vazio (null): a pessoa não mexeu, e fica a escolha que ela já tinha (sem nenhuma, "não") */
  receberWhatsapp: boolean | null
  aparecerAniversariantes: boolean | null
}): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('aceitar_termo', {
    p_termo_id: dados.termoId,
    p_aparelho: dados.aparelho,
    p_dado_sensivel: dados.dadoSensivel,
    p_whatsapp: dados.receberWhatsapp,
    p_aniversariantes: dados.aparecerAniversariantes,
  })
  if (!error) return ok(null)
  // o aceite que não respondeu a tempo pede o toque de novo; e o "já aceitou" desse toque é o aceite: a pessoa entra
  // (src/utilitarios/aceiteDoTermo.ts)
  const erro = erroDoAceite(error)
  return erro === null ? ok(null) : { dados: null, erro }
}

export type TipoDoPedido = 'exclusao' | 'retirada'
/** "desistiu" é só da retirada: a pessoa desistiu do pedido (decisão de 28/11/2026) */
export type SituacaoDoPedido = 'pendente' | 'atendido' | 'recusado' | 'desistiu'

export const NOME_DA_SITUACAO_DO_TITULAR: Record<SituacaoDoPedido, string> = {
  pendente: 'Esperando a secretaria',
  atendido: 'Atendido',
  recusado: 'Não atendido',
  desistiu: 'Você desistiu do pedido',
}
export const NOME_DO_PEDIDO_DO_TITULAR: Record<TipoDoPedido, string> = {
  exclusao: 'Pedido de exclusão',
  retirada: 'Retirar o consentimento: o desligamento e a exclusão',
}

export type MinhaPrivacidade = {
  receber_whatsapp: boolean
  aparecer_aniversariantes: boolean
  aceites: { termo_id: string; versao: number; aceito_em: string; aparelho: string | null }[]
  pedidos: {
    id: string
    /** exclusao: o que excluir; retirada: retirar o consentimento (o desligamento e a exclusão) */
    tipo: TipoDoPedido
    texto: string | null
    situacao: SituacaoDoPedido
    resposta: string | null
    criado_em: string
    respondido_em: string | null
    /** a secretaria responde até este dia (15 dias do pedido) */
    responder_ate: string
  }[]
  quem_mexeu: { em: string; quem: string; perfil: string | null; o_que: string; operacao: 'INSERT' | 'UPDATE' | 'DELETE' }[]
}

export async function minhaPrivacidade(): Promise<Resultado<MinhaPrivacidade>> {
  const { data, error } = await cliente().rpc('minha_privacidade')
  return error ? falha(error) : ok(data as MinhaPrivacidade)
}

export async function salvarPrivacidade(mudanca: { receber_whatsapp?: boolean; aparecer_aniversariantes?: boolean }): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('salvar_privacidade', { p_dados: mudanca })
  return error ? falha(error) : ok(null)
}

/** A data em que o registro saiu de uso e ficou só no histórico (nada se apaga). */
type NoHistorico = { arquivado_em: string | null }
type Contribuicao = { tipo: TipoValor; competencia: string; exercicio: number }

/**
 * Tudo o que o COMEP guarda sobre mim (#98), para o "Baixar os meus dados (PDF)": a folha que sai no papel é a de
 * src/telas/privacidade/conteudoDosMeusDados.ts. Sem id, sem caminho de arquivo e sem o nome de outra pessoa; o que fica
 * de fora, e por quê, está em testes/banco/meus_dados.test.ts.
 */
export type MeusDados = {
  gerado_em: string
  cadastro: {
    nome: string
    email: string | null
    telefone: string | null
    cpf: string | null
    nome_mae: string | null
    nome_pai: string | null
    tem_foto: boolean
    criado_em: string
  }
  /** os que nasceram com a conta, arquivados quando ela foi ligada à ficha da secretaria ("Tenho um código") */
  /** o banco pode não a devolver: antes da #112, ou depois da volta dela */
  cadastros_anteriores?: (MeusDados['cadastro'] & { arquivado_em: string })[]
  conta: { email: string | null; criada_em: string | null; ultimo_acesso: string | null } | null
  sessoes: { entrou_em: string | null; usada_em: string | null; navegador: string | null; ip: string | null }[]
  codigos: ({ finalidade: 'primeiro_acesso' | 'nova_senha'; criado_em: string; expira_em: string; usado_em: string | null } & NoHistorico)[]
  tentativas_cpf: string[]
  perfis: ({ perfil: Perfil; desde: string } & NoHistorico)[]
  /** o banco pode não a devolver: antes da #99, ou depois da volta dela */
  digitais?: ({ aparelho: string; desde: string } & NoHistorico)[]
  associacao: ({
    numero: number
    situacao: SituacaoAssociado
    forma_admissao: FormaAdmissao
    admitido_em: string | null
    assembleia_data: string | null
    assembleia_ata: string | null
    jubilado: boolean
    desligamentos: ({ inciso: IncisoDesligamento; data: string } & NoHistorico)[]
  } & NoHistorico)[]
  pedidos_associacao: ({
    situacao: SituacaoPedido
    enviado_em: string | null
    titulo: string | null
    titulo_desde: string | null
    igreja: string | null
    igreja_informada: string | null
    igreja_bairro: string | null
    denominacao_informada: string | null
    funcao: string | null
    preside: boolean
    observacoes: string | null
    tem_foto: boolean
    tem_comprovante: boolean
    declara_principios_fe: boolean
    declara_estatuto: boolean
    consente_lgpd: boolean
    declaracoes_em: string | null
    mensagem_pendencia: string | null
    aceite_em: string | null
    assembleia_data: string | null
    assembleia_ata: string | null
    motivo_recusa: string | null
    decisao_em: string | null
    itens: ({ item: ItemPedido; situacao: SituacaoItem; motivo: string | null; conferido_em: string | null } & NoHistorico)[]
  } & NoHistorico)[]
  recados: ({ texto: string; criado_em: string } & NoHistorico)[]
  titulos: ({ titulo: string; desde: string | null; registrado_em: string; suspenso_em: string | null } & NoHistorico)[]
  igrejas: ({ igreja: string; funcao: string | null; inicio: string | null; fim: string | null; preside: boolean; ponto: string | null } & NoHistorico)[]
  igrejas_a_ligar: ({ igreja_informada: string; funcao: string | null; preside: boolean; igreja: string | null; ligado_em: string | null } & NoHistorico)[]
  trocas_de_igreja: ({
    igreja: string | null
    igreja_informada: string | null
    funcao: string | null
    preside: boolean
    a_partir_de: string | null
    observacao: string | null
    situacao: SituacaoTroca
    motivo_recusa: string | null
    pedido_em: string
    decidido_em: string | null
  } & NoHistorico)[]
  diretorias: ({
    igreja: string
    cargo: string
    nome: string
    inicio: string | null
    fim: string | null
    encerrado_em: string | null
    conferencia: 'pendente' | 'conferido' | 'recusado' | null
  } & NoHistorico)[]
  acessos_da_igreja: ({ igreja: string; acesso: 'ministros' | 'recibos'; cargo: string | null; desde: string; ate: string; retirado_em: string | null } & NoHistorico)[]
  pontos_de_encontro: ({ igreja: string; tipo: TipoFilial; nome: string } & NoHistorico)[]
  igrejas_cadastradas: { igreja: string; em: string }[]
  mandatos: ({
    cargo: Cargo
    inicio: string
    fim: string
    encontro: string | null
    documento: string | null
    encerrado_em: string | null
    motivo_encerramento: string | null
  } & NoHistorico)[]
  comissoes: ({ comissao: string; coordenador: boolean; desde: string; ate: string | null } & NoHistorico)[]
  eventos_responsavel: { titulo: string; tipo: TipoEvento; inicio: string | null }[]
  /** o que assinei: a ata (como secretário ou presidente), as contas de um mês ou o parecer de um ano */
  assinaturas: ({ em: string; ata: string | null; como: string | null; mes: string | null; exercicio: number | null } & NoHistorico)[]
  planos: ({ exercicio: number; tipo: TipoValor } & NoHistorico)[]
  contribuicoes: (Contribuicao & {
    categoria: CategoriaContribuicao
    vencimento: string
    valor: number
    situacao: 'aberta' | 'paga' | 'cancelada'
    cancelada_como: 'manual' | 'plano' | 'jubilado' | 'isenta' | null
    pago_em: string | null
    valor_pago: number | null
    forma_pagamento: string | null
    confirmado_em: string | null
    meses_do_anual: string[] | null
    estorno: string | null
    reajustes: ({ em: string; antes: number; depois: number } & NoHistorico)[]
  } & NoHistorico)[]
  pagamentos_informados: (Contribuicao & {
    enviado_em: string
    data_pagamento: string
    valor: number
    forma: string
    tem_comprovante: boolean
    observacao: string | null
    situacao: 'pendente' | 'confirmado' | 'recusado' | 'cancelado'
    motivo_recusa: string | null
    analisado_em: string | null
  } & NoHistorico)[]
  recibos: (Contribuicao & {
    ano: number
    numero: number
    codigo: string
    nome: string
    numero_registro: number | null
    valor: number
    forma: string
    pago_em: string
    confirmado_em: string
    recebido_por: string | null
    situacao: 'valido' | 'cancelado'
    motivo_cancelamento: string | null
    cancelado_em: string | null
  })[]
  credenciais: ({ codigo: string; foto_publica: boolean; emitida_em: string; valida_ate: string | null; renovada_em: string | null; substituida_em: string | null } & NoHistorico)[]
  presencas: ({ encontro: string; inicio: string; confirmou_em: string | null; presente_em: string | null; forma: FormaDaPresenca | null } & NoHistorico)[]
  justificativas: ({
    encontro: string
    inicio: string
    texto: string
    enviada_em: string
    situacao: 'pendente' | 'aceita' | 'recusada'
    decidida_em: string | null
    motivo_decisao: string | null
  } & NoHistorico)[]
  /** os itens de pauta, de encontro já convocado, sobre o meu desligamento ou a minha jubilação */
  pauta_sobre_mim: { encontro: string; inicio: string; sobre: 'desligamento' | 'jubilacao'; item: string; descricao: string | null }[]
  deliberacoes_sobre_mim: {
    encontro: string
    inicio: string
    inciso: IncisoDesligamento | null
    maioria: Maioria
    votantes: number
    a_favor: number
    contra: number
    abstencoes: number
    aprovada: boolean
  }[]
  /** `escolhas`: só no voto aberto; no secreto, o sistema não guarda em quem a pessoa votou */
  votos: ({ votacao: string; votou_em: string; secreta: boolean; escolhas: string[] } & NoHistorico)[]
  pedidos_age: ({
    titulo: string
    justificativa: string
    pauta: { titulo: string; descricao?: string | null }[]
    prazo: string
    situacao: SituacaoPedidoAge
    criado_em: string
    atingido_em: string | null
    cancelado_em: string | null
    motivo_cancelamento: string | null
  } & NoHistorico)[]
  assinaturas_age: ({ pedido: string; assinado_em: string; retirada_em: string | null } & NoHistorico)[]
  /** `de_outra`: a que eu fiz, com a minha conta, para outra pessoa; `nome` vazio: escrito diferente do meu cadastro */
  inscricoes: (
    | { de_outra: true; evento: string; inicio: string | null; inscrito_em: string }
    | ({
        de_outra: false
        evento: string
        inicio: string | null
        numero: number
        nome: string | null
        telefone: string | null
        igreja: string | null
        situacao: SituacaoInscricao
        valor: number | null
        pago_em: string | null
        cancelada_em: string | null
        aceite_em: string | null
        inscrito_em: string
      } & NoHistorico)
  )[]
  emprestimos: ({
    igreja: string | null
    evento: string | null
    finalidade: string | null
    retirada: string
    devolucao: string
    situacao: SituacaoEmprestimo
    motivo: string | null
    termo_aceito_em: string | null
    pedido_em: string
    decidido_em: string | null
    retirado_em: string | null
    devolvido_em: string | null
    observacao_devolucao: string | null
    itens: ({ nome: string; quantidade: number; devolvida: number | null } & NoHistorico)[]
  } & NoHistorico)[]
  correcoes: ({
    /** o meu cadastro, o da igreja ou o de outra pessoa (aí só vêm o dado e a situação) */
    de: 'mim' | 'igreja' | 'outra_pessoa'
    pedi_eu: boolean
    campo: CampoCorrecao | CampoCorrecaoIgreja | null
    valor_atual: string | null
    valor_pedido: string | null
    texto: string | null
    igreja: string | null
    situacao: SituacaoPedidoCorrecao
    resposta: string | null
    pedido_em: string
    respondido_em: string | null
    anexos: ({ documento: DocumentoDaProva; nome_arquivo: string | null; enviado_em: string; apagar_em: string | null; apagado_em: string | null } & NoHistorico)[]
  } & NoHistorico)[]
  pedidos_titular: ({
    tipo: TipoDoPedido
    texto: string | null
    situacao: SituacaoDoPedido
    resposta: string | null
    pedido_em: string
    responder_ate: string
    respondido_em: string | null
    /** quando voltou atrás */
    desistiu_em: string | null
    volta_confirmada_em: string | null
  } & NoHistorico)[]
  termos: ({ versao: number; aceito_em: string; aparelho: string | null; dado_sensivel: boolean } & NoHistorico)[]
  termos_adiados: ({ versao: number; primeiro_em: string } & NoHistorico)[]
  escolhas: ({ receber_whatsapp: boolean; aparecer_aniversariantes: boolean } & NoHistorico)[]
  preferencias: ({ ativou_em: string | null; recusou_em: string | null; tipos_desligados: TipoEscolhivel[]; silencio_noite: boolean } & NoHistorico)[]
  aparelhos: ({ aparelho: string | null; desde: string; ultimo_aviso_em: string | null } & NoHistorico)[]
  /** `texto`: só o do recado escrito para mim; o dos avisos automáticos pode citar outra pessoa */
  avisos: ({ titulo: string; texto: string | null; quando: string; lida_em: string | null } & NoHistorico)[]
  arquivos: { tipo: 'foto' | 'comprovante' | 'pagamento' | 'correcao' | 'credencial' | 'igreja' | 'outro'; em: string }[]
  /** o "Quem mexeu nos meus dados" desde o começo, com "O COMEP" ou o nome da igreja no lugar do nome da pessoa */
  historico: ItemDoHistorico[]
}

export async function meusDados(): Promise<Resultado<MeusDados>> {
  const { data, error } = await cliente().rpc('meus_dados')
  return error ? falha(error) : ok(data as MeusDados)
}

export async function pedirExclusao(texto: string): Promise<Resultado<string>> {
  const { data, error } = await cliente().rpc('pedir_exclusao', { p_texto: texto })
  return error ? falha(error) : ok(data as string)
}

/** Retirar o consentimento (termo-lgpd-3): o nome, o número, o que está em aberto e o pedido que espera a resposta. */
export type MinhaRetirada = {
  nome: string
  /** o número de associado (null: não é associado) */
  numero: number | null
  /** o que venceu e não foi pago (0: em dia) */
  em_aberto: number
  pedido: { id: string; criado_em: string; responder_ate: string } | null
}

export async function minhaRetirada(): Promise<Resultado<MinhaRetirada>> {
  const { data, error } = await cliente().rpc('minha_retirada')
  if (error) return falha(error)
  const r = data as MinhaRetirada
  return ok({ ...r, em_aberto: Number(r.em_aberto) })
}

/** Pede o desligamento e a exclusão. A dívida não barra o pedido (LGPD, art. 8º, § 5º). */
export async function pedirRetirada(motivo: string, entendi: boolean): Promise<Resultado<string>> {
  const { data, error } = await cliente().rpc('pedir_retirada', { p_motivo: motivo, p_entendi: entendi })
  return error ? falha(error) : ok(data as string)
}

/**
 * A exclusão, do lado de quem pediu (23.7 e 23.8). A situação e as datas vêm todas do banco: com a limpeza dos dados desligada,
 * `sai_em` vem vazio, e a tela não promete um dia.
 */
export type MinhaExclusao = {
  situacao: 'nenhuma' | 'esperando' | 'nos_30_dias' | 'voltando' | 'passou'
  so_esta_pagina: boolean
  nome: string
  numero: string | null
  pedido_em: string | null
  responder_ate: string | null
  saiu_em: string | null
  /** o último dia para voltar atrás (null: já passou, ou a pessoa já pediu para voltar) */
  voltar_ate: string | null
  /** o dia em que os dados saem (null: ainda sem data) */
  sai_em: string | null
  /** o dia em que sairiam, para quem ainda não pediu */
  se_pedir_hoje: string | null
  limpeza_ligada: boolean
  /** a data espera a secretaria resolver algo do cadastro */
  conferindo: boolean
  /** um pedido de associação fechou junto */
  tem_pedido: boolean
  /** o que aconteceu depois da retirada, com o dia, até a secretaria confirmar com a pessoa (null: nada a confirmar) */
  sinal_de_volta: string | null
}

export async function minhaExclusao(): Promise<Resultado<MinhaExclusao>> {
  const { data, error } = await cliente().rpc('minha_exclusao')
  return error ? falha(error) : ok(data as MinhaExclusao)
}

/** "Desistir do pedido", "Mudei de ideia" e "Continuar com o pedido". */
export async function mudarDeIdeia(): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('mudar_de_ideia')
  return error ? falha(error) : ok(null)
}

/** Quem está só no pedido de associação: desiste dele e pede para apagar tudo. Devolve o dia em que os dados saem, se houver. */
export async function apagarMeuPedido(motivo: string, entendi: boolean): Promise<Resultado<string | null>> {
  const { data, error } = await cliente().rpc('apagar_meu_pedido', { p_motivo: motivo, p_entendi: entendi })
  return error ? falha(error) : ok(data as string | null)
}

// ---------- A secretaria ----------

/** Em que pé está um pedido (23.9): a situação dele, mais as etapas dos 30 dias. */
export type EtapaDaExclusao = SituacaoDoPedido | 'nos_30_dias' | 'voltando' | 'passou' | 'voltou' | 'apagado'
export type PedidoDeExclusao = {
  id: string
  pessoa_id: string
  nome: string
  numero: string | null
  tipo: TipoDoPedido
  texto: string | null
  resposta: string | null
  criado_em: string
  /** a secretaria responde até este dia (15 dias do pedido) */
  responder_ate: string
  respondido_em: string | null
  /** o que venceu e não foi pago */
  em_aberto: number
  etapa: EtapaDaExclusao
  /** de quem só tinha o pedido de associação (ou nem isso): não espera resposta */
  do_pedido: boolean
  tem_pedido: boolean
  voltar_ate: string | null
  sai_em: string | null
  limpeza_ligada: boolean
  /** o que segura os dados (null: nada) */
  falta: string | null
  apagado_em: string | null
  desistiu_em: string | null
  /** quem está logado pode parar esta exclusão */
  pode_parar: boolean
  tem_desligamento: boolean
  /** houve um sinal de volta, e quem está logado pode marcar "Confirmado com a pessoa" */
  pode_confirmar: boolean
  volta_confirmada_em: string | null
}
export type EtapasDaExclusao = PedidoDeExclusao & {
  respondido_por: string | null
  desistiu_por: string | null
  como_desistiu: string | null
  volta_confirmada_por: string | null
  /** o último dia dos 30, também depois que passou */
  prazo_ate: string | null
  saiu_do_comep: boolean
  /** os tipos de dado apagados, nunca o dado */
  o_que_saiu: string[]
}

export async function etapasDaExclusao(pedidoId: string): Promise<Resultado<EtapasDaExclusao>> {
  const { data, error } = await cliente().rpc('etapas_da_exclusao', { p_pedido: pedidoId })
  return error ? falha(error) : ok(data as EtapasDaExclusao)
}

/** "Parar a exclusão": quem saiu e pediu dentro dos 30 dias volta com o mesmo número, sem assembleia. */
export async function desfazerDesligamento(pessoaId: string, comoPediu: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('desfazer_desligamento', { p_pessoa_id: pessoaId, p_como_pediu: comoPediu })
  return error ? falha(error) : ok(null)
}

/** "Confirmado com a pessoa": quem deu um sinal de volta disse que fica, e os lembretes param. */
export async function confirmarVolta(pessoaId: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('confirmar_volta', { p_pessoa_id: pessoaId })
  return error ? falha(error) : ok(null)
}

/** A ficha do ministro: o dia em que os dados foram apagados a pedido (null: não foram). Só a secretaria e a presidência perguntam. */
export async function dadosApagadosDe(pessoaId: string): Promise<Resultado<{ apagado_em: string } | null>> {
  const { data, error } = await cliente().rpc('dados_apagados_de', { p_pessoa_id: pessoaId })
  return error ? falha(error) : ok(data as { apagado_em: string } | null)
}

export type VersaoDoTermo = Termo & { aceites: number; faltam: number }
/** O porquê, no lugar da resposta, no próprio pedido (#215): o texto da recusa do banco. A retirada de quem é da diretoria é da presidência. */
export const NINGUEM_RESPONDE_O_PROPRIO_PEDIDO: Record<TipoDoPedido, string> = {
  exclusao: 'Ninguém responde o próprio pedido: peça a outra pessoa da diretoria.',
  retirada: 'Ninguém responde o próprio pedido: peça à presidência.',
}

export type VersoesDoTermo = { pessoas: number; versoes: VersaoDoTermo[] }

export async function versoesDoTermo(): Promise<Resultado<VersoesDoTermo>> {
  const { data, error } = await cliente().rpc('versoes_do_termo')
  return error ? falha(error) : ok(data as VersoesDoTermo)
}

/** A página da secretaria: as versões e, para quem responde (a secretaria e a presidência), os pedidos de exclusão. */
export async function termoDaSecretaria(responde: boolean): Promise<Resultado<VersoesDoTermo & { exclusoes: PedidoDeExclusao[] }>> {
  const [versoes, pedidos] = await Promise.all([versoesDoTermo(), responde ? cliente().rpc('pedidos_de_exclusao') : { data: [], error: null }])
  if (versoes.erro !== null) return versoes
  return pedidos.error ? falha(pedidos.error) : ok({ ...versoes.dados, exclusoes: pedidos.data as PedidoDeExclusao[] })
}

export async function salvarRascunhoTermo(dados: {
  mudancas?: string[]
  vale_a_partir?: string
  minuta?: boolean
  resumo?: PontoDoResumo[]
  partes?: ParteDoTermo[]
}): Promise<Resultado<string>> {
  const { data, error } = await cliente().rpc('salvar_rascunho_termo', { p_dados: dados })
  return error ? falha(error) : ok(data as string)
}

export async function publicarTermo(id: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('publicar_termo', { p_id: id })
  return error ? falha(error) : ok(null)
}

/** "Mandar lembrete": o aviso no sino de quem ainda não aceitou a versão. Devolve para quantos foi. */
export async function lembrarTermo(id: string): Promise<Resultado<number>> {
  const { data, error } = await cliente().rpc('lembrar_termo', { p_id: id })
  return error ? falha(error) : ok((data ?? 0) as number)
}

export async function responderPedidoTitular(id: string, atendido: boolean, resposta: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('responder_pedido_titular', { p_id: id, p_atendido: atendido, p_resposta: resposta })
  return error ? falha(error) : ok(null)
}

/** A ficha do ministro: a pessoa quer receber avisos pelo WhatsApp? */
export async function privacidadeDe(pessoaId: string): Promise<Resultado<{ receber_whatsapp: boolean }>> {
  const { data, error } = await cliente().rpc('privacidade_de', { p_pessoa: pessoaId })
  return error ? falha(error) : ok(data as { receber_whatsapp: boolean })
}
