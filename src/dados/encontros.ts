// Fase 4.1 — Assembleias (AGO, AGE) e reuniões mensais: preparar, convocar, cancelar e o site.
import { cliente, contar, falha, ok, pendentesEUltimas, type Resultado } from './cliente'

export type TipoEncontro = 'ago' | 'age' | 'reuniao_mensal'
export type SituacaoEncontro = 'agendado' | 'convocado' | 'realizado' | 'cancelado'
export type Maioria = 'simples' | 'tres_quintos' | 'dois_tercos'

export const TIPOS_ENCONTRO: readonly TipoEncontro[] = ['ago', 'age', 'reuniao_mensal']

export const NOME_DO_TIPO: Record<TipoEncontro, string> = {
  ago: 'Assembleia Geral Ordinária',
  age: 'Assembleia Geral Extraordinária',
  reuniao_mensal: 'Reunião mensal',
}

export const SIGLA_DO_TIPO: Record<TipoEncontro, string> = { ago: 'AGO', age: 'AGE', reuniao_mensal: 'Reunião' }

export const NOME_DA_SITUACAO_ENCONTRO: Record<SituacaoEncontro, string> = {
  agendado: 'Rascunho (não convocado)',
  convocado: 'Convocado',
  realizado: 'Realizado',
  cancelado: 'Cancelado',
}

/** A base de 3/5 e 2/3 são os votos válidos (sim + não) dos presentes em dia — pergunta 24 (14/11/2026). */
export const NOME_DA_MAIORIA: Record<Maioria, string> = {
  simples: 'Maioria simples (mais a favor que contra)',
  tres_quintos: '3/5 dos votos válidos (desligamento por conduta — Art. 8º, II)',
  dois_tercos: '2/3 dos votos válidos (reforma do estatuto — Art. 21)',
}

export type ItemPauta = {
  titulo: string
  descricao: string | null
  deliberativo: boolean
  maioria: Maioria | null
  /** item de desligamento por conduta (Art. 8º, II): o associado já indicado na convocação */
  desligamento_pessoa_id?: string | null
  /** item de jubilação: o associado (o documento da denominação vai na descrição) */
  jubilacao_pessoa_id?: string | null
}

export type Encontro = {
  id: string
  tipo: TipoEncontro
  titulo: string
  inicio: string
  local: string
  edital: string | null
  fundamento: string | null
  situacao: SituacaoEncontro
  convocado_em: string | null
  cancelado_em: string | null
  motivo_cancelamento: string | null
  criado_em: string
  presenca_encerrada_em: string | null
  instalada_em: string | null
  chamada: 'primeira' | 'segunda' | null
  aptos_na_instalacao: number | null
  presentes_aptos_na_instalacao: number | null
  presentes_na_instalacao: number | null
  /** minutos até a 2ª chamada, guardados na convocação */
  segunda_chamada_minutos: number | null
  /** o roteiro da condução (parte 14): os itens da abertura, antes da pauta */
  roteiro_abertura: string[]
  /** o item de agora (vai para o telão): abertura:N, pauta:<id> ou encerramento */
  roteiro_atual: string | null
}

/** edital = a pauta da convocação; periodo = chegou depois e a secretaria juntou ao roteiro (parte 14) */
export type OrigemDaPauta = 'edital' | 'periodo'

export type ItemDaPauta = ItemPauta & { id: string; ordem: number; origem: OrigemDaPauta }
export type EncontroCompleto = Encontro & { pauta: ItemDaPauta[] }

const CAMPOS =
  'id, tipo, titulo, inicio, local, edital, fundamento, situacao, convocado_em, cancelado_em, motivo_cancelamento, criado_em, ' +
  'presenca_encerrada_em, instalada_em, chamada, aptos_na_instalacao, presentes_aptos_na_instalacao, presentes_na_instalacao, ' +
  'segunda_chamada_minutos, roteiro_abertura, roteiro_atual'

/** Os encontros que a pessoa vê (rascunhos, só a secretaria e a presidência — o banco garante). */
export async function listarEncontros(): Promise<Resultado<Encontro[]>> {
  const { data, error } = await cliente()
    .from('encontros')
    .select(CAMPOS)
    .is('arquivado_em', null)
    .order('inicio', { ascending: false })
    .returns<Encontro[]>()
  return error ? falha(error) : ok(data)
}

export async function buscarEncontro(id: string): Promise<Resultado<EncontroCompleto | null>> {
  const [encontro, pauta] = await Promise.all([
    cliente().from('encontros').select(CAMPOS).eq('id', id).is('arquivado_em', null).maybeSingle<Encontro>(),
    cliente()
      .from('encontro_pauta')
      .select('id, ordem, titulo, descricao, deliberativo, maioria, desligamento_pessoa_id, jubilacao_pessoa_id, origem')
      .eq('encontro_id', id)
      .is('arquivado_em', null)
      .order('ordem')
      .returns<ItemDaPauta[]>(),
  ])
  if (encontro.error) return falha(encontro.error)
  if (pauta.error) return falha(pauta.error)
  return ok(encontro.data ? { ...encontro.data, pauta: pauta.data } : null)
}

export type DadosEncontro = {
  tipo: TipoEncontro
  titulo: string
  /** data e hora com fuso (ISO) */
  inicio: string
  local: string
  edital: string
  fundamento: string
  pauta: ItemPauta[]
}

/** Cria (id null) ou altera um encontro ainda não convocado. Devolve o id. */
export async function salvarEncontro(id: string | null, dados: DadosEncontro): Promise<Resultado<string>> {
  const { data, error } = await cliente().rpc('salvar_encontro', { p_id: id, p_dados: dados })
  return error ? falha(error) : ok(data as string)
}

/** Convoca (publica). Assembleia: só o presidente, com a antecedência e as regras do Art. 16. */
export async function convocarEncontro(id: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('convocar_encontro', { p_id: id })
  return error ? falha(error) : ok(null)
}

export async function cancelarEncontro(id: string, motivo: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('cancelar_encontro', { p_id: id, p_motivo: motivo })
  return error ? falha(error) : ok(null)
}

/** Tira das listas (rascunho ou cancelado). Nada se apaga. */
export async function arquivarEncontro(id: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('arquivar_encontro', { p_id: id })
  return error ? falha(error) : ok(null)
}

// ---------- Regras do estatuto (Configurações) ----------

export type ConfigAssembleias = {
  antecedencia_dias: number
  meses_ago: number[]
  dia_minimo_ago: number
  minutos_segunda_chamada: number
  faltas_aviso: number
  /** faltas seguidas às assembleias para a diretoria homologar o desligamento (Art. 8º, IV) */
  faltas_pauta: number
  /** mandato do Conselho Diretor e do Conselho Fiscal, em anos (Art. 12) */
  anos_mandato: number
  membros_conselho_fiscal: number
  /** dias para colher as assinaturas do pedido de AGE (Art. 16, §3º) */
  prazo_pedido_age_dias: number
}

const CAMPOS_CONFIG =
  'antecedencia_dias, meses_ago, dia_minimo_ago, minutos_segunda_chamada, faltas_aviso, faltas_pauta, anos_mandato, membros_conselho_fiscal, prazo_pedido_age_dias'

export async function buscarConfigAssembleias(): Promise<Resultado<ConfigAssembleias>> {
  const { data, error } = await cliente().from('config_assembleias').select(CAMPOS_CONFIG).single<ConfigAssembleias>()
  return error ? falha(error) : ok(data)
}

export async function salvarConfigAssembleias(config: ConfigAssembleias): Promise<Resultado<null>> {
  const { error } = await cliente().from('config_assembleias').update(config).eq('id', true)
  return error ? falha(error) : ok(null)
}

// ---------- Site (sem login) ----------

export type ConvocacaoPublica = {
  id: string
  tipo: TipoEncontro
  titulo: string
  inicio: string
  local: string
  edital: string | null
  situacao: SituacaoEncontro
  convocado_em: string | null
  motivo_cancelamento: string | null
  pauta: { ordem: number; titulo: string; descricao: string | null }[]
}

/** Convocações das assembleias, para o site (qualquer pessoa vê). */
export async function convocacoesPublicas(): Promise<Resultado<ConvocacaoPublica[]>> {
  const { data, error } = await cliente().rpc('convocacoes_publicas')
  return error ? falha(error) : ok((data as ConvocacaoPublica[] | null) ?? [])
}

// ---------- Presença e faltas (Fase 4.2) ----------

export type MinhaParticipacao = {
  confirmou_em: string | null
  presente_em: string | null
  justificativa: { texto: string; situacao: 'pendente' | 'aceita' | 'recusada'; motivo_decisao: string | null } | null
}

/** A confirmação, a presença e a justificativa do próprio associado neste encontro. */
export async function minhaParticipacao(encontroId: string, pessoaId: string): Promise<Resultado<MinhaParticipacao>> {
  const [presenca, justificativa] = await Promise.all([
    cliente()
      .from('encontro_presencas')
      .select('confirmou_em, presente_em')
      .eq('encontro_id', encontroId)
      .eq('pessoa_id', pessoaId)
      .is('arquivado_em', null)
      .maybeSingle<{ confirmou_em: string | null; presente_em: string | null }>(),
    cliente()
      .from('justificativas_falta')
      .select('texto, situacao, motivo_decisao')
      .eq('encontro_id', encontroId)
      .eq('pessoa_id', pessoaId)
      .is('arquivado_em', null)
      .maybeSingle<MinhaParticipacao['justificativa']>(),
  ])
  if (presenca.error) return falha(presenca.error)
  if (justificativa.error) return falha(justificativa.error)
  return ok({
    confirmou_em: presenca.data?.confirmou_em ?? null,
    presente_em: presenca.data?.presente_em ?? null,
    justificativa: justificativa.data ?? null,
  })
}

export async function confirmarPresenca(encontroId: string, vou: boolean): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('confirmar_presenca', { p_encontro_id: encontroId, p_vou: vou })
  return error ? falha(error) : ok(null)
}

export async function justificarFalta(encontroId: string, texto: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('justificar_falta', { p_encontro_id: encontroId, p_texto: texto })
  return error ? falha(error) : ok(null)
}

/** Como a presença foi marcada (parte 14: a portaria, além da credencial e do nome). */
export type FormaDaPresenca = 'qr_code' | 'lista' | 'portaria_qr' | 'portaria_codigo'

export const COMO_MARCOU: Record<FormaDaPresenca, string> = {
  portaria_qr: 'QR da portaria',
  portaria_codigo: 'código digitado',
  qr_code: 'credencial lida',
  lista: 'pelo nome (secretaria)',
}

export type LinhaPresenca = {
  pessoa_id: string
  nome: string
  numero_registro: number
  em_dia: boolean
  confirmou_em: string | null
  presente_em: string | null
  forma: FormaDaPresenca | null
  justificativa: 'pendente' | 'aceita' | 'recusada' | null
}

/** Lista de presença (secretaria e presidência): associados ativos, confirmação, presença, em dia, justificativa. */
export async function listaPresenca(encontroId: string): Promise<Resultado<LinhaPresenca[]>> {
  const { data, error } = await cliente().rpc('lista_presenca', { p_encontro_id: encontroId })
  return error ? falha(error) : ok((data as LinhaPresenca[] | null) ?? [])
}

export async function registrarPresenca(encontroId: string, pessoaId: string): Promise<Resultado<'registrada' | 'ja_presente'>> {
  const { data, error } = await cliente().rpc('registrar_presenca', { p_encontro_id: encontroId, p_pessoa_id: pessoaId, p_forma: 'lista' })
  return error ? falha(error) : ok(data as 'registrada' | 'ja_presente')
}

export type PresencaPorCodigo = {
  resultado: 'registrada' | 'ja_presente'
  pessoa_id: string
  nome: string
  em_dia: boolean
  /** a presença vale do mesmo jeito; quem está na entrada é avisado (decisão de 22/12/2026) */
  credencial_vencida: boolean
}

/** Pelo QR Code da credencial (o código de 32 caracteres). */
export async function registrarPresencaPorCodigo(encontroId: string, codigo: string): Promise<Resultado<PresencaPorCodigo>> {
  const { data, error } = await cliente().rpc('registrar_presenca_por_codigo', { p_encontro_id: encontroId, p_codigo: codigo })
  return error ? falha(error) : ok(data as PresencaPorCodigo)
}

export async function desfazerPresenca(encontroId: string, pessoaId: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('desfazer_presenca', { p_encontro_id: encontroId, p_pessoa_id: pessoaId })
  return error ? falha(error) : ok(null)
}

/** Encerra a lista: o encontro fica "realizado"; quem não esteve tem falta. */
export async function encerrarPresenca(encontroId: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('encerrar_presenca', { p_encontro_id: encontroId })
  return error ? falha(error) : ok(null)
}

export type EncontroAberto = { id: string; titulo: string; inicio: string }

/** Encontros com a lista de presença aberta agora (só a secretaria e a presidência recebem algo). */
export async function encontrosComPresencaAberta(): Promise<Resultado<EncontroAberto[]>> {
  const { data, error } = await cliente().rpc('encontros_com_presenca_aberta')
  return error ? falha(error) : ok((data as EncontroAberto[] | null) ?? [])
}

export type JustificativaParaDecidir = {
  id: string
  texto: string
  enviada_em: string
  situacao: 'pendente' | 'aceita' | 'recusada'
  motivo_decisao: string | null
  encontro: { id: string; titulo: string; inicio: string } | null
  pessoa: { nome: string } | null
}

/** Justificativas de falta (o 1º secretário decide), da mais nova para a mais velha: todas as pendentes e as últimas decididas. */
export async function listarJustificativas(): Promise<Resultado<JustificativaParaDecidir[]>> {
  return pendentesEUltimas((quais, de, ate) => {
    let consulta = cliente()
      .from('justificativas_falta')
      .select('id, texto, enviada_em, situacao, motivo_decisao, encontro:encontros(id, titulo, inicio), pessoa:pessoas(nome)')
      .is('arquivado_em', null)
    if (quais === 'pendentes') consulta = consulta.eq('situacao', 'pendente')
    if (quais === 'decididas') consulta = consulta.neq('situacao', 'pendente')
    return consulta.order('enviada_em', { ascending: false }).order('id').range(de, ate).returns<JustificativaParaDecidir[]>()
  }, 200)
}

/**
 * Quantas justificativas esperam a decisão. As de encontro arquivado (que a pessoa não vê mais) ficam de fora, como na
 * tela.
 */
export async function contarJustificativasPendentes(): Promise<Resultado<number>> {
  return contar(
    cliente()
      .from('justificativas_falta')
      .select('id, encontros!inner(id)', { count: 'exact', head: true })
      .eq('situacao', 'pendente')
      .is('arquivado_em', null),
  )
}

export async function decidirJustificativa(id: string, aceita: boolean, motivo: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('decidir_justificativa', { p_id: id, p_aceita: aceita, p_motivo: motivo })
  return error ? falha(error) : ok(null)
}

export type MinhasFaltas = { faltas_seguidas: number; faltas_aviso: number; faltas_pauta: number }

export async function minhasFaltas(): Promise<Resultado<MinhasFaltas>> {
  const { data, error } = await cliente().rpc('minhas_faltas')
  return error ? falha(error) : ok(data as MinhasFaltas)
}

export type FaltasDoAssociado = { pessoa_id: string; nome: string; numero_registro: number; faltas_seguidas: number }

export async function faltasDosAssociados(): Promise<Resultado<FaltasDoAssociado[]>> {
  const { data, error } = await cliente().rpc('faltas_dos_associados')
  return error ? falha(error) : ok((data as FaltasDoAssociado[] | null) ?? [])
}

// ---------- Quórum, votações, desligamento e ata (Fase 4.3) ----------

export type ContagemQuorum = { aptos: number; presentes: number; presentes_aptos: number }

/** Associados aptos (ativos e em dia) e presentes aptos, agora. */
export async function contagemQuorum(encontroId: string): Promise<Resultado<ContagemQuorum>> {
  const { data, error } = await cliente().rpc('contagem_quorum', { p_encontro_id: encontroId })
  return error ? falha(error) : ok(data as ContagemQuorum)
}

export type Instalacao = { chamada: 'primeira' | 'segunda'; aptos: number; presentes_aptos: number; minimo: number }

/** Instala a assembleia: 1ª chamada com quórum, ou 2ª chamada depois do prazo (Art. 16, §4º). */
export async function instalarAssembleia(encontroId: string): Promise<Resultado<Instalacao>> {
  const { data, error } = await cliente().rpc('instalar_assembleia', { p_encontro_id: encontroId })
  return error ? falha(error) : ok(data as Instalacao)
}

export type IncisoDesligamento = 'I' | 'II' | 'III' | 'IV' | 'V'

export const NOME_DO_INCISO: Record<IncisoDesligamento, string> = {
  I: 'I — a pedido, por escrito',
  II: 'II — conduta contrária à ética e aos princípios cristãos',
  III: 'III — transferência pela denominação para outra cidade',
  IV: 'IV — três faltas seguidas sem justificativa',
  V: 'V — falecimento',
}

type Placar = { a_favor: number; contra: number; abstencoes: number }

/** Sem os votos: o placar reservado (voto secreto com menos de 5 votos; decisão de 22/12/2026). */
export type PlacarDoItem = Placar | { a_favor: null; contra: null; abstencoes: null }

export type Deliberacao = {
  id: string
  pauta_id: string
  maioria: Maioria
  votantes: number
  aprovada: boolean
  desligamento_pessoa_id: string | null
  desligamento_inciso: IncisoDesligamento | null
  observacao: string | null
  criado_em: string
} & PlacarDoItem

/** A votação como vai para a ata: sempre com os votos. */
export type DeliberacaoNaAta = Extract<Deliberacao, Placar>

export async function listarDeliberacoes(encontroId: string): Promise<Resultado<Deliberacao[]>> {
  const { data, error } = await cliente()
    .from('deliberacoes')
    .select('id, pauta_id, maioria, votantes, a_favor, contra, abstencoes, aprovada, desligamento_pessoa_id, desligamento_inciso, observacao, criado_em')
    .eq('encontro_id', encontroId)
    .is('arquivado_em', null)
    .returns<Deliberacao[]>()
  return error ? falha(error) : ok(data)
}

/** Os placares reservados, só para o texto da ata, que ainda os leva (a coordenação vai decidir). Só a secretaria e a presidência. */
export async function placaresParaAAta(encontroId: string): Promise<Resultado<({ pauta_id: string } & Placar)[]>> {
  const { data, error } = await cliente().rpc('placares_para_a_ata', { p_encontro_id: encontroId })
  return error ? falha(error) : ok((data ?? []) as ({ pauta_id: string } & Placar)[])
}

export type NovaVotacao = {
  aFavor: number
  contra: number
  abstencoes: number
  desligamentoPessoaId: string | null
  desligamentoInciso: IncisoDesligamento | null
  observacao: string
}

export async function registrarVotacao(pautaId: string, v: NovaVotacao): Promise<Resultado<{ aprovada: boolean; votantes: number }>> {
  const { data, error } = await cliente().rpc('registrar_votacao', {
    p_pauta_id: pautaId,
    p_a_favor: v.aFavor,
    p_contra: v.contra,
    p_abstencoes: v.abstencoes,
    p_desligamento_pessoa_id: v.desligamentoPessoaId,
    p_desligamento_inciso: v.desligamentoInciso,
    p_observacao: v.observacao,
  })
  return error ? falha(error) : ok(data as { aprovada: boolean; votantes: number })
}

/** Falecimento (Art. 8º, V): a secretaria registra, sem votação. */
/**
 * Desligamento homologado pela diretoria, sem votação (14/11/2026): I a pedido, III transferência, IV faltas seguidas
 * às assembleias, V falecimento. A conduta (II) vai à votação da AGO.
 */
export async function registrarDesligamento(
  pessoaId: string,
  inciso: Exclude<IncisoDesligamento, 'II'>,
  data: string,
  observacao: string,
): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('registrar_desligamento', {
    p_pessoa_id: pessoaId,
    p_inciso: inciso,
    p_data: data,
    p_observacao: observacao,
  })
  return error ? falha(error) : ok(null)
}

export type Ata = {
  id: string
  texto: string
  arquivo_caminho: string | null
  assinada_secretario_em: string | null
  assinada_presidente_em: string | null
  assinada_secretario_cargo: string | null
  assinada_presidente_cargo: string | null
  secretario: { nome: string } | null
  presidente: { nome: string } | null
}

export async function buscarAta(encontroId: string): Promise<Resultado<Ata | null>> {
  const { data, error } = await cliente()
    .from('atas')
    .select(
      'id, texto, arquivo_caminho, assinada_secretario_em, assinada_presidente_em, assinada_secretario_cargo, assinada_presidente_cargo, ' +
        'secretario:pessoas!atas_assinada_secretario_por_fkey(nome), presidente:pessoas!atas_assinada_presidente_por_fkey(nome)',
    )
    .eq('encontro_id', encontroId)
    .is('arquivado_em', null)
    .maybeSingle<Ata>()
  return error ? falha(error) : ok(data)
}

export async function salvarAta(encontroId: string, texto: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('salvar_ata', { p_encontro_id: encontroId, p_texto: texto })
  return error ? falha(error) : ok(null)
}

/** Assina como 1º secretário (perfil Secretaria) ou presidente (Presidência): duas pessoas diferentes. */
export async function assinarAta(encontroId: string, como: 'secretario' | 'presidente'): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('assinar_ata', { p_encontro_id: encontroId, p_como: como })
  return error ? falha(error) : ok(null)
}

/** Anexa a ata assinada no papel (PDF ou foto), na pasta privada da assembleia. */
export async function anexarArquivoAta(encontroId: string, arquivo: Blob, extensao: string): Promise<Resultado<null>> {
  const caminho = `${encontroId}/ata-${Date.now()}.${extensao}`
  const envio = await cliente().storage.from('atas').upload(caminho, arquivo, { upsert: false, contentType: arquivo.type })
  if (envio.error) return { dados: null, erro: 'Não foi possível enviar o arquivo da ata. Tente de novo.' }
  const { error } = await cliente().rpc('anexar_ata', { p_encontro_id: encontroId, p_caminho: caminho })
  return error ? falha(error) : ok(null)
}

/** Link temporário (10 minutos) para abrir o arquivo da ata. */
export async function linkArquivoAta(caminho: string): Promise<string | null> {
  const { data } = await cliente().storage.from('atas').createSignedUrl(caminho, 600)
  return data?.signedUrl ?? null
}

// ---------- A portaria, o roteiro, os convidados e as resoluções (Fase 5.5, parte 14) ----------

export type Portaria = {
  /** o código de 6 letras deste minuto */
  codigo: string
  /** segundos até o código mudar */
  segundos: number
  presentes: number
  chegaram: { nome: string; presente_em: string; forma: FormaDaPresenca }[]
}

/** A tela da portaria (secretaria e presidência): o código de agora e quem chegou por último. */
export async function portariaDoEncontro(encontroId: string): Promise<Resultado<Portaria>> {
  const { data, error } = await cliente().rpc('portaria_do_encontro', { p_encontro_id: encontroId })
  return error ? falha(error) : ok(data as Portaria)
}

export type MinhaPresencaMarcada = { resultado: 'registrada' | 'ja_presente'; presente_em: string; em_dia: boolean }

/** O ministro marca a própria presença com o código da portaria (lido no QR ou digitado). */
export async function marcarMinhaPresenca(encontroId: string, codigo: string, peloQr: boolean): Promise<Resultado<MinhaPresencaMarcada>> {
  const { data, error } = await cliente().rpc('marcar_minha_presenca', { p_encontro_id: encontroId, p_codigo: codigo, p_pelo_qr: peloQr })
  return error ? falha(error) : ok(data as MinhaPresencaMarcada)
}

/** O endereço que vai no QR da portaria: abre o encontro no celular do ministro, já com o código. */
export function enderecoDaPortaria(encontroId: string, codigo: string): string {
  return `${window.location.origin}${import.meta.env.BASE_URL}assembleias/${encontroId}?portaria=${codigo}`
}

export type NovaPautaDoPeriodo = { titulo: string; descricao: string; deliberativo: boolean; maioria: Maioria | null }

/** A secretaria junta ao roteiro uma pauta que chegou depois da convocação. */
export async function incluirNaPauta(encontroId: string, dados: NovaPautaDoPeriodo): Promise<Resultado<string>> {
  const { data, error } = await cliente().rpc('incluir_na_pauta', { p_encontro_id: encontroId, p_dados: dados })
  return error ? falha(error) : ok(data as string)
}

export async function salvarAberturaDoRoteiro(encontroId: string, itens: string[]): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('salvar_abertura_do_roteiro', { p_encontro_id: encontroId, p_itens: itens })
  return error ? falha(error) : ok(null)
}

/** O item de agora do roteiro (null: nenhum). */
export async function avancarRoteiro(encontroId: string, item: string | null): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('avancar_roteiro', { p_encontro_id: encontroId, p_item: item })
  return error ? falha(error) : ok(null)
}

export type Convidado = { id: string; nome: string; quem_e: string | null; chegou_em: string }

export async function listarConvidados(encontroId: string): Promise<Resultado<Convidado[]>> {
  const { data, error } = await cliente()
    .from('encontro_convidados')
    .select('id, nome, quem_e, chegou_em')
    .eq('encontro_id', encontroId)
    .is('arquivado_em', null)
    .order('chegou_em')
    .returns<Convidado[]>()
  return error ? falha(error) : ok(data)
}

export async function registrarConvidado(encontroId: string, nome: string, quemE: string): Promise<Resultado<string>> {
  const { data, error } = await cliente().rpc('registrar_convidado', { p_encontro_id: encontroId, p_nome: nome, p_quem_e: quemE })
  return error ? falha(error) : ok(data as string)
}

export async function arquivarConvidado(id: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('arquivar_convidado', { p_id: id })
  return error ? falha(error) : ok(null)
}

export type Resolucao = {
  id: string
  ano: number
  numero: number
  texto: string
  pauta_id: string | null
  protocolada_em: string
  anulada_em: string | null
  motivo_anulacao: string | null
}

/** "01/2027" */
export function numeroDaResolucao(r: Pick<Resolucao, 'numero' | 'ano'>): string {
  return `${String(r.numero).padStart(2, '0')}/${r.ano}`
}

export async function listarResolucoes(encontroId: string): Promise<Resultado<Resolucao[]>> {
  const { data, error } = await cliente()
    .from('resolucoes')
    .select('id, ano, numero, texto, pauta_id, protocolada_em, anulada_em, motivo_anulacao')
    .eq('encontro_id', encontroId)
    .order('numero')
    .returns<Resolucao[]>()
  return error ? falha(error) : ok(data)
}

export async function protocolarResolucao(
  encontroId: string,
  texto: string,
  pautaId: string | null,
): Promise<Resultado<{ id: string; ano: number; numero: number }>> {
  const { data, error } = await cliente().rpc('protocolar_resolucao', { p_encontro_id: encontroId, p_texto: texto, p_pauta_id: pautaId })
  return error ? falha(error) : ok(data as { id: string; ano: number; numero: number })
}

export async function anularResolucao(id: string, motivo: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('anular_resolucao', { p_id: id, p_motivo: motivo })
  return error ? falha(error) : ok(null)
}
