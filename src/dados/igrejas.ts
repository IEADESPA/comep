// A igreja como instituição (Fase 5.1) e a regularização (Fase 5.5, partes 5 e 6): documentos com validade e partes,
// a diretoria por cargo com o mandato, a situação calculada (regular, suspensa, sem registro, em análise), o cadastro
// pela secretaria e pelo próprio pastor, a conferência item por item, as filiais, os pedidos de correção e o resumo.
import type { DocumentoDaProva } from '../utilitarios/correcao'
import { filaDeDocumentos, type FichaNaFila } from '../utilitarios/filaDeDocumentos'
import type { ItemRegularidade } from '../utilitarios/regularizacao'
import { cliente, contar, falha, ok, porLotes, todasAsLinhas, type Resultado } from './cliente'

export type TipoDocumentoIgreja = 'estatuto' | 'cartao_cnpj' | 'ata_diretoria' | 'alvara' | 'outro'
export type SituacaoDocumentoIgreja = 'pendente' | 'conferido' | 'recusado'
export type NaturezaJuridica = 'organizacao_religiosa' | 'associacao_privada'

export const NOME_DO_DOCUMENTO: Record<TipoDocumentoIgreja, string> = {
  estatuto: 'Estatuto da igreja',
  cartao_cnpj: 'Cartão CNPJ',
  ata_diretoria: 'Ata da diretoria',
  alvara: 'Alvará de licenciamento',
  outro: 'Outro documento',
}

export const NOME_DA_NATUREZA: Record<NaturezaJuridica, string> = {
  organizacao_religiosa: 'Organização religiosa · 322-0',
  associacao_privada: 'Associação privada · 399-9',
}

/** Os documentos que o cadastro completo precisa ter conferidos (o alvará também, para ser regular). */
export const DOCUMENTOS_ESSENCIAIS: TipoDocumentoIgreja[] = ['estatuto', 'cartao_cnpj', 'ata_diretoria']
export const DOCUMENTOS_DA_REGULARIDADE: TipoDocumentoIgreja[] = ['estatuto', 'cartao_cnpj', 'ata_diretoria', 'alvara']

export type ParteDocumento = {
  id: string
  ordem: number
  arquivo_caminho: string
  nome_arquivo: string | null
  tamanho: number | null
  /** a página juntada depois, com os cargos acrescentados (rodada 40) */
  acrescentada_em?: string | null
  arquivado_em?: string | null
}

export type DocumentoIgreja = {
  id: string
  igreja_id: string
  tipo: TipoDocumentoIgreja
  descricao: string | null
  arquivo_caminho: string
  situacao: SituacaoDocumentoIgreja
  motivo_recusa: string | null
  criado_em: string
  conferido_em: string | null
  valido_de: string | null
  valido_ate: string | null
  natureza: NaturezaJuridica | null
  muda_natureza: boolean
  enviado_por: string | null
  /** a eleição parcial: a ata principal da diretoria que esta ata recompõe (rodada 40) */
  recompoe_id: string | null
  partes: ParteDocumento[]
}

// As listas lidas pela ficha das igrejas (a função do banco fichas_das_igrejas; S1-02). Ficam como texto (string, não
// o literal), porque o cliente não conhece o tipo da função: assim o `.returns` diz o formato da lista.
const CAMPOS_DA_FILA: string = 'id, cadastro, arquivado_em'
const CAMPOS_EM_ANALISE: string =
  'id, nome, presidente_nome, criado_em, itens:igreja_analise_itens(item, situacao, motivo, decidido_em), ' +
  'documentos:igreja_documentos(tipo, situacao, arquivado_em, criado_em)'

const CAMPOS_DOCUMENTO =
  'id, igreja_id, tipo, descricao, arquivo_caminho, situacao, motivo_recusa, criado_em, conferido_em, valido_de, valido_ate, natureza, ' +
  'muda_natureza, enviado_por, recompoe_id, ' +
  'partes:igreja_documento_partes(id, ordem, arquivo_caminho, nome_arquivo, tamanho, acrescentada_em, arquivado_em)'

// a página juntada com cargos que a secretaria recusou sai da ata (fica guardada, arquivada)
const emOrdem = (d: DocumentoIgreja): DocumentoIgreja => ({
  ...d,
  partes: (d.partes ?? []).filter((p) => !p.arquivado_em).sort((a, b) => a.ordem - b.ordem),
})

/** Os documentos da igreja (os trocados antes da conferência ficam de fora; o histórico fica). */
export async function listarDocumentosIgreja(igrejaId: string): Promise<Resultado<DocumentoIgreja[]>> {
  const { data, error } = await cliente()
    .from('igreja_documentos')
    .select(CAMPOS_DOCUMENTO)
    .eq('igreja_id', igrejaId)
    .is('arquivado_em', null)
    .order('criado_em', { ascending: false })
    .returns<DocumentoIgreja[]>()
  return error ? falha(error) : ok(data.map(emOrdem))
}

export type MembroNovo = {
  cargo: string
  pessoa_id?: string | null
  nome?: string
  inicio: string
  fim: string
  /** na eleição parcial: o cargo da diretoria em vigor que este eleito substitui (rodada 40) */
  substitui_id?: string
}

export type NovoDocumento = {
  tipo: TipoDocumentoIgreja
  descricao?: string
  valido_de?: string
  valido_ate?: string
  natureza?: NaturezaJuridica
  muda_natureza?: boolean
  diretoria?: MembroNovo[]
  /** a eleição parcial: a ata principal que esta recompõe (rodada 40) */
  recompoe_id?: string
  /**
   * O caminho, sempre dito: sim, lançado pela ficha ou pelo cadastro da igreja, no módulo Igrejas (só a secretaria e a
   * presidência), e entra já conferido, com o motivo na auditoria (decisão de 07/12/2026); não, pela Minha igreja, e
   * espera a conferência. (Sem ele, o banco aplica a regra de antes, a da tela antiga.)
   */
  pela_secretaria: boolean
}

/** Um arquivo pronto para subir (a foto já reduzida no aparelho). */
export type ArquivoParaEnviar = { blob: Blob; extensao: string; nome: string }

/**
 * Sobe as partes para a pasta da igreja e registra o documento (com a validade e, na ata, a diretoria).
 * `aoAvancar` diz quantas partes já subiram (para a barra de envio).
 */
export async function enviarDocumentoIgreja(
  igrejaId: string,
  documento: NovoDocumento,
  arquivos: ArquivoParaEnviar[],
  aoAvancar?: (enviadas: number) => void,
): Promise<Resultado<string>> {
  const partes = await subirPartes(igrejaId, documento.tipo, arquivos, aoAvancar)
  if (partes.erro !== null) return partes
  const { data, error } = await cliente().rpc('enviar_documento_igreja', {
    p_igreja_id: igrejaId,
    p_dados: { ...documento, partes: partes.dados },
  })
  return error ? falha(error) : ok(data as string)
}

type ParteSubida = { caminho: string; nome: string; tamanho: number }

/** Sobe os arquivos para a pasta da igreja (`aoAvancar` diz quantos já subiram, para a barra de envio). */
async function subirPartes(
  igrejaId: string,
  prefixo: string,
  arquivos: ArquivoParaEnviar[],
  aoAvancar?: (enviadas: number) => void,
): Promise<Resultado<ParteSubida[]>> {
  const partes: ParteSubida[] = []
  const marca = Date.now()
  for (const [i, arquivo] of arquivos.entries()) {
    const caminho = `${igrejaId}/${prefixo}-${marca}-${i + 1}.${arquivo.extensao}`
    const envio = await cliente().storage.from('igrejas').upload(caminho, arquivo.blob, { upsert: false, contentType: arquivo.blob.type })
    if (envio.error) return { dados: null, erro: `Não foi possível enviar "${arquivo.nome}". Tente de novo.` }
    partes.push({ caminho, nome: arquivo.nome.slice(0, 200), tamanho: arquivo.blob.size })
    aoAvancar?.(i + 1)
  }
  return ok(partes)
}

/**
 * Acrescenta à MESMA ata os cargos que faltaram (rodada 40, #125), com a página que faltou, se houver. Pela Minha
 * igreja, esperam a secretaria conferir pela ata; pela ficha da igreja (secretaria e presidência), entram já conferidos.
 */
export async function acrescentarCargos(
  ata: Pick<DocumentoIgreja, 'id' | 'igreja_id'>,
  cargos: MembroNovo[],
  arquivos: ArquivoParaEnviar[],
  pelaSecretaria: boolean,
  aoAvancar?: (enviadas: number) => void,
): Promise<Resultado<number>> {
  const partes = await subirPartes(ata.igreja_id, 'ata_diretoria-pagina', arquivos, aoAvancar)
  if (partes.erro !== null) return partes
  const { data, error } = await cliente().rpc('acrescentar_cargos', {
    p_documento_id: ata.id,
    p_dados: { diretoria: cargos, partes: partes.dados, pela_secretaria: pelaSecretaria },
  })
  return error ? falha(error) : ok(data as number)
}

/**
 * A secretaria confere (ou recusa, com o motivo) os cargos acrescentados que ela VIU na página (`cargos`, os ids da
 * lista). O que chegou depois de a página abrir continua esperando (M1 do portão de 09/12/2026).
 */
export async function conferirCargosAcrescentados(ataId: string, cargos: string[], aceito: boolean, motivo: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('conferir_cargos_acrescentados', { p_documento_id: ataId, p_cargos: cargos, p_aceito: aceito, p_motivo: motivo })
  return error ? falha(error) : ok(null)
}

/** O mandato máximo da diretoria pelo estatuto da igreja (rodada 40, pergunta 1): só avisa; vazio, não informado. */
export async function mandatoDoEstatuto(igrejaId: string): Promise<Resultado<number | null>> {
  const { data, error } = await cliente()
    .rpc('fichas_das_igrejas', { p_id: igrejaId })
    .select('mandato_max_anos')
    .maybeSingle<{ mandato_max_anos: number | null }>()
  return error ? falha(error) : ok(data?.mandato_max_anos ?? null)
}

export async function salvarMandatoDoEstatuto(igrejaId: string, anos: number | null): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('salvar_mandato_do_estatuto', { p_igreja_id: igrejaId, p_anos: anos })
  return error ? falha(error) : ok(null)
}

export async function conferirDocumentoIgreja(id: string, aceito: boolean, motivo: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('conferir_documento_igreja', { p_id: id, p_aceito: aceito, p_motivo: motivo })
  return error ? falha(error) : ok(null)
}

/**
 * O que a conferência da eleição parcial faz com o acesso de presidente da igreja (N16 da #147): passa ao eleito, quem
 * preside o deixa (o eleito não é associado) ou, na dúvida, continua com quem tem. O banco decide, com a mesma função
 * da conferência; só a secretaria e a presidência leem. A parcial de outro cargo não traz nada. `posse_por_vir`: na dúvida
 * com a posse ainda por vir, o dia em que o banco abre a pergunta "Quem preside a igreja?" (#261).
 */
export type AcessoNaParcial = { efeito: 'passa' | 'sai' | 'duvida'; de: string | null; para: string; posse_por_vir?: string }

export async function acessoAoAceitarParcial(id: string): Promise<Resultado<AcessoNaParcial[]>> {
  const { data, error } = await cliente().rpc('acesso_ao_aceitar_parcial', { p_id: id })
  return error ? falha(error) : ok((data ?? []) as AcessoNaParcial[])
}

/**
 * A dúvida sobre quem preside a igreja (#160 e #254): a ata conferida, da eleição parcial ou da diretoria toda, não deixou claro
 * se quem preside mudou, e o acesso de presidente continua com quem tem. É a pendência da secretaria e da presidência, aberta
 * até alguém acertar; o prazo é de 7 dias da posse (com mais de uma ata em dúvida, o que vence antes). Só elas leem.
 */
export type DuvidaQuemPreside = {
  id: string
  /** a ata que a pendência mostra */
  documento_id: string
  igreja_id: string
  igreja: string
  /** o cargo do eleito, como a ata escreve (com mais de uma ata em dúvida, a de posse mais nova) */
  cargo: string | null
  /** nulo, com o cargo: a ata não traz ninguém como presidente, nem quem tem o acesso em outro cargo (29/12/2026) */
  eleito: string | null
  /** a linha do eleito é ligada ao cadastro de um ministro (senão, só o nome) */
  eleito_ligado: boolean
  posse: string
  prazo: string
  conferida_em: string
  quem_tem_id: string
  quem_tem: string
  quem_tem_numero: number | null
  /** a ata é a da eleição parcial (senão, a da diretoria toda) */
  parcial: boolean
  /** a pergunta nasceu de um cargo tirado por engano (#244): `eleito` e `cargo` são os do cargo tirado, e `posse`, o dia da retirada */
  cargo_tirado: boolean
}

/** No lugar dos dois caminhos, para quem tem o acesso de presidente da igreja: o texto da recusa do banco. */
export const NINGUEM_CONFIRMA_O_PROPRIO = 'Ninguém confirma o próprio acesso: outra pessoa da secretaria ou da presidência precisa fazer isso.'

/** A recusa do banco quando outra pessoa acertou antes, com a janela aberta. */
export const DUVIDA_JA_ACERTADA = 'Esta pendência já foi acertada. Atualize a página.'

/** A recusa do banco quando a pendência já é de outra ata, que a janela aberta não mostrou. */
export const DUVIDA_MUDOU = 'Chegou outra ata desta igreja, e esta pendência mudou. Confira de novo.'

/** As dúvidas abertas, em ordem de prazo: as de uma igreja, ou de todas. */
export async function listarDuvidasQuemPreside(igrejaId?: string): Promise<Resultado<DuvidaQuemPreside[]>> {
  const { data, error } = await cliente().rpc('listar_duvidas_quem_preside', igrejaId ? { p_igreja_id: igrejaId } : {})
  return error ? falha(error) : ok((data ?? []) as DuvidaQuemPreside[])
}

/** "Continua com ...": quem tem o acesso continua presidindo a igreja; "como você conferiu" fica na auditoria. Vale para a ata que a tela mostrou. */
export async function continuaQuemPreside(duvida: Pick<DuvidaQuemPreside, 'id' | 'documento_id'>, como: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('continua_quem_preside', { p_id: duvida.id, p_documento_id: duvida.documento_id, p_como: como })
  return error ? falha(error) : ok(null)
}

/** Link temporário (10 minutos) para abrir o documento. */
export async function linkDocumentoIgreja(caminho: string): Promise<string | null> {
  const { data } = await cliente().storage.from('igrejas').createSignedUrl(caminho, 600)
  return data?.signedUrl ?? null
}

/** O cargo acrescentado à ata, esperando a conferência (rodada 40). */
export type CargoAcrescentado = Pick<MembroDiretoriaIgreja, 'id' | 'documento_id' | 'ordem' | 'cargo' | 'nome' | 'acrescentado_em'>

export type DocumentoParaConferir = DocumentoIgreja & {
  igreja: { nome: string; cadastro: CadastroIgreja } | null
  /** a ata já conferida com cargos acrescentados esperando a conferência (rodada 40): a fila mostra os cargos */
  acrescentados?: CargoAcrescentado[]
  /** os cargos que vieram com a ata (a ata nova e a eleição parcial), para a fila dizer quais */
  cargos?: { cargo: string; ordem: number | null; arquivado_em: string | null }[]
}

/**
 * Documentos esperando a conferência (secretaria e presidência), menos os da igreja arquivada. A ata com cargos
 * acrescentados esperando (rodada 40) entra uma vez, com os cargos: ela já está conferida, e o que se confere são eles.
 */
export async function documentosParaConferir(): Promise<Resultado<DocumentoParaConferir[]>> {
  // o nome da igreja vem junto; o cadastro (em análise ou não) e o arquivamento só pela ficha, que a tabela não abre
  // (S1-02). Lê só as fichas das igrejas dos documentos (07/12/2026: o banco de teste tem 1727 igrejas, quase todas
  // arquivadas pelos testes)
  const [docs, cargos] = await Promise.all([
    todasAsLinhas((de, ate) =>
      cliente()
        .from('igreja_documentos')
        .select(`${CAMPOS_DOCUMENTO}, igreja:igrejas(nome), cargos:igreja_diretoria(cargo, ordem, arquivado_em)`)
        .eq('situacao', 'pendente')
        .is('arquivado_em', null)
        .order('criado_em')
        .order('id')
        .range(de, ate)
        .returns<(DocumentoIgreja & { igreja: { nome: string } | null; cargos: DocumentoParaConferir['cargos'] })[]>(),
    ),
    todasAsLinhas((de, ate) =>
      cliente()
        .from('igreja_diretoria')
        .select('id, documento_id, ordem, cargo, nome, acrescentado_em')
        .eq('conferencia', 'pendente')
        .is('arquivado_em', null)
        .order('ordem')
        .order('id')
        .range(de, ate)
        .returns<CargoAcrescentado[]>(),
    ),
  ])
  if (docs.erro !== null) return docs
  if (cargos.erro !== null) return cargos
  const idsDasAtas = [...new Set(cargos.dados.map((c) => c.documento_id).filter((id): id is string => id !== null))]
  const atas = await porLotes(idsDasAtas, (lote) =>
    cliente()
      .from('igreja_documentos')
      .select(`${CAMPOS_DOCUMENTO}, igreja:igrejas(nome)`)
      .in('id', lote)
      .is('arquivado_em', null)
      .returns<(DocumentoIgreja & { igreja: { nome: string } | null })[]>(),
  )
  if (atas.erro !== null) return atas
  const todos: (DocumentoIgreja & Pick<DocumentoParaConferir, 'acrescentados' | 'cargos'> & { igreja: { nome: string } | null })[] = [
    ...docs.dados,
    ...atas.dados.map((a) => ({ ...a, acrescentados: cargos.dados.filter((c) => c.documento_id === a.id) })),
  ]
  const fichas = await porLotes([...new Set(todos.map((d) => d.igreja_id))], (lote) =>
    cliente().rpc('fichas_das_igrejas').select(CAMPOS_DA_FILA).in('id', lote).returns<FichaNaFila[]>(),
  )
  if (fichas.erro !== null) return fichas
  return ok(
    filaDeDocumentos(todos, fichas.dados).map((d) => ({
      ...emOrdem(d),
      igreja: d.igreja,
      acrescentados: d.acrescentados,
      cargos: d.cargos?.filter((c) => c.arquivado_em === null),
    })),
  )
}

/** Um documento da igreja (a página de conferir a diretoria, rodada 40). */
export async function documentoIgreja(id: string): Promise<Resultado<DocumentoIgreja | null>> {
  const { data, error } = await cliente().from('igreja_documentos').select(CAMPOS_DOCUMENTO).eq('id', id).is('arquivado_em', null).maybeSingle<DocumentoIgreja>()
  return error ? falha(error) : ok(data ? emOrdem(data) : null)
}

/** O número de registro dos ministros associados (o "ministro nº 0034" da conferência da diretoria). */
export async function numerosDosMinistros(pessoaIds: string[]): Promise<Resultado<Map<string, number>>> {
  const unicos = [...new Set(pessoaIds)]
  if (unicos.length === 0) return ok(new Map())
  const { data, error } = await cliente()
    .from('vw_associados')
    .select('pessoa_id, numero_registro')
    .in('pessoa_id', unicos)
    .returns<{ pessoa_id: string; numero_registro: number }[]>()
  return error ? falha(error) : ok(new Map(data.map((a) => [a.pessoa_id, a.numero_registro])))
}

/** O nome de cada pessoa ("por Elias Barbosa em 08/12/2026"); quem a pessoa não vê fica de fora. */
export async function nomesDasPessoas(ids: string[]): Promise<Resultado<Map<string, string>>> {
  const unicos = [...new Set(ids)]
  if (unicos.length === 0) return ok(new Map())
  const { data, error } = await cliente().from('pessoas').select('id, nome').in('id', unicos).returns<{ id: string; nome: string }[]>()
  return error ? falha(error) : ok(new Map(data.map((p) => [p.id, p.nome])))
}

// ---------- Diretoria da igreja (vai com a ata) ----------

export type ConferenciaDoCargo = 'pendente' | 'conferido' | 'recusado'

export type MembroDiretoriaIgreja = {
  id: string
  documento_id: string | null
  ordem: number | null
  cargo: string
  pessoa_id: string | null
  nome: string
  inicio: string | null
  fim: string | null
  /** na eleição parcial: o cargo que este eleito substitui */
  substitui_id: string | null
  /** o último dia de quem saiu por eleição parcial (a véspera da posse do eleito) */
  encerrado_em: string | null
  /** o cargo acrescentado depois à mesma ata, com a conferência própria (vazio: veio com a ata) */
  acrescentado_em: string | null
  acrescentado_por: string | null
  conferencia: ConferenciaDoCargo | null
  conferido_em: string | null
  motivo_recusa: string | null
}

const CAMPOS_DIRETORIA =
  'id, documento_id, ordem, cargo, pessoa_id, nome, inicio, fim, substitui_id, encerrado_em, acrescentado_em, acrescentado_por, ' +
  'conferencia, conferido_em, motivo_recusa'

export async function listarDiretoriaIgreja(igrejaId: string): Promise<Resultado<MembroDiretoriaIgreja[]>> {
  const { data, error } = await cliente()
    .from('igreja_diretoria')
    .select(CAMPOS_DIRETORIA)
    .eq('igreja_id', igrejaId)
    .is('arquivado_em', null)
    .order('ordem')
    .order('criado_em')
    .returns<MembroDiretoriaIgreja[]>()
  return error ? falha(error) : ok(data)
}

// ---------- O cargo lançado por engano na diretoria (#244) ----------

/** O que o banco diz antes de tirar ou de devolver um cargo: as mesmas contas da hora em que muda. */
type ContaDoCargo = {
  /** a frase de quando não dá; nulo: dá */
  impede: string | null
  /** até quando a diretoria passa a valer */
  valido_ate: string
  /** abre a pendência "Quem preside a igreja?" */
  pergunta: boolean
  /** quem tem o acesso de presidente da igreja */
  acesso: string | null
  /** quem é avisado no sino */
  avisado: string | null
}

export type CargoParaTirar = ContaDoCargo & {
  /** a linha da diretoria */
  id: string
  /** a linha de quem tinha saído pela eleição parcial, e volta ao cargo */
  volta_id: string | null
  fica_sem_presidente: boolean
}

/** O cargo tirado, com a linha dele guardada. O resto só chega à secretaria e à presidência do COMEP. */
export type CargoTirado = Partial<ContaDoCargo> & {
  id: string
  tirado_em: string
  devolvido_em: string | null
  linha: MembroDiretoriaIgreja
  tirado_por?: string
  motivo?: string
  /** a linha de quem voltou ao cargo com a retirada, e deixa o cargo de novo */
  sai_id?: string | null
}

export type CargoMudou = Pick<ContaDoCargo, 'pergunta' | 'avisado'>

export async function cargosParaTirar(igrejaId: string): Promise<Resultado<CargoParaTirar[]>> {
  const { data, error } = await cliente().rpc('cargos_para_tirar', { p_igreja_id: igrejaId })
  return error ? falha(error) : ok((data ?? []) as CargoParaTirar[])
}

export async function cargosTirados(igrejaId: string): Promise<Resultado<CargoTirado[]>> {
  const { data, error } = await cliente().rpc('cargos_tirados', { p_igreja_id: igrejaId })
  return error ? falha(error) : ok((data ?? []) as CargoTirado[])
}

export async function tirarCargoPorEngano(id: string, motivo: string): Promise<Resultado<CargoMudou>> {
  const { data, error } = await cliente().rpc('tirar_cargo_por_engano', { p_id: id, p_motivo: motivo })
  return error ? falha(error) : ok(data as CargoMudou)
}

export async function devolverCargo(id: string, motivo: string): Promise<Resultado<CargoMudou>> {
  const { data, error } = await cliente().rpc('devolver_cargo', { p_id: id, p_motivo: motivo })
  return error ? falha(error) : ok(data as CargoMudou)
}

// ---------- A situação da igreja (calculada no banco, pela data) ----------

export type CadastroIgreja = 'completo' | 'sem_registro' | 'em_analise'
export type NivelIgreja = 'regular' | 'suspensa' | 'sem_registro' | 'em_analise'

export type SituacaoIgreja = {
  situacao: NivelIgreja
  /** o que suspendeu a igreja */
  vencidos: ItemRegularidade[]
  /** o que nunca veio (faltava na ativação), suspenso ou ainda nos dias para mandar */
  nunca_vieram?: ItemRegularidade[]
  /** o que falta e ainda está no prazo, sem suspender (o que nunca veio, nos dias depois da ativação; o alvará na tolerância de janeiro) */
  pendencias: ItemRegularidade[]
  /** até quando mandar o que falta; null quando o novo já chegou e espera a conferência */
  pendencias_ate?: string | null
  suspensa_desde?: string | null
  /** o último dia para mandar o documento (os dias das regras, ou os dias depois da recusa fora do prazo) */
  prazo_ate?: string | null
  perfil_bloqueado: boolean
  alvara_ate?: string | null
  mandato_ate?: string | null
  /** associação privada: até quando mudar para organização religiosa */
  natureza_prazo?: string | null
  proximo_vencimento?: string | null
  /** o dia em que a igreja passou a valer: os prazos contam dele */
  ativada_em?: string | null
  /** sem registro: até quando se registrar */
  readequacao_ate?: string | null
}

export const NOME_DO_NIVEL: Record<NivelIgreja, string> = {
  regular: 'Regular',
  suspensa: 'Suspensa',
  sem_registro: 'Sem registro',
  em_analise: 'Em análise',
}

export async function situacaoDaIgreja(igrejaId: string): Promise<Resultado<SituacaoIgreja>> {
  const { data, error } = await cliente().rpc('situacao_da_igreja', { p_igreja_id: igrejaId })
  return error ? falha(error) : ok(data as SituacaoIgreja)
}

export type MinhaIgrejaResumo = { igreja_id: string; nome: string; cadastro: CadastroIgreja; situacao: SituacaoIgreja }

/** A igreja de quem está logado: a que ele preside (mesmo suspensa) ou a que cadastrou e está em análise. */
export async function minhaIgreja(): Promise<Resultado<MinhaIgrejaResumo | null>> {
  const { data, error } = await cliente().rpc('minha_igreja')
  return error ? falha(error) : ok((data ?? null) as MinhaIgrejaResumo | null)
}

/** A pessoa já tem igreja no COMEP? A do vínculo em vigor (a só escrita no pedido não tem vínculo) ou a que ela cadastrou e está em análise. */
export async function jaTemIgreja(pessoaId: string): Promise<Resultado<boolean>> {
  const { data, error } = await cliente().from('vinculos_igreja').select('id').eq('pessoa_id', pessoaId).is('fim', null).is('arquivado_em', null)
  if (error) return falha(error)
  if (data.length > 0) return ok(true)
  const minha = await minhaIgreja()
  return minha.erro !== null ? minha : ok(minha.dados !== null)
}

export type SituacaoNaLista = {
  igreja_id: string
  situacao: SituacaoIgreja
  ministros: number
  ministros_em_dia: number
  filiais: number
  documentos_pendentes: number
}

/** A situação de todas as igrejas (secretaria e presidência). */
export async function situacaoDasIgrejas(): Promise<Resultado<SituacaoNaLista[]>> {
  return todasAsLinhas<SituacaoNaLista>((de, ate) => cliente().rpc('situacao_das_igrejas').order('igreja_id').range(de, ate))
}

/** As regras da regularização (decisões do presidente de 26/11/2026), em dias. Só a presidência muda. */
export type RegrasIgrejas = {
  /** para mandar o documento que falta (da ativação) ou que venceu, antes de o pastor perder o perfil */
  dias_para_mandar: number
  /** o alvará que vence em 31/12 só suspende depois destes dias (31: até 31/01; 0: sem tolerância) */
  dias_tolerancia_alvara: number
  /** mandado no prazo e recusado depois dele: os dias, da recusa, para mandar de novo */
  dias_apos_recusa: number
  /** para a associação privada mudar para organização religiosa */
  dias_natureza: number
  /** para a igreja sem registro se registrar (a readequação dos ministros dela) */
  dias_readequacao: number
}

const CAMPOS_REGRAS = 'dias_para_mandar, dias_tolerancia_alvara, dias_apos_recusa, dias_natureza, dias_readequacao'

/** Os padrões do banco, se a linha das regras ainda não existir. */
export const REGRAS_PADRAO: RegrasIgrejas = { dias_para_mandar: 30, dias_tolerancia_alvara: 31, dias_apos_recusa: 7, dias_natureza: 120, dias_readequacao: 120 }

export async function regrasDasIgrejas(): Promise<Resultado<RegrasIgrejas>> {
  const { data, error } = await cliente().from('config_igrejas').select(CAMPOS_REGRAS).maybeSingle<RegrasIgrejas>()
  if (error) return falha(error)
  return ok(data ?? REGRAS_PADRAO)
}

/** Só a presidência muda (o banco confere). */
export async function salvarRegrasDasIgrejas(regras: RegrasIgrejas): Promise<Resultado<null>> {
  const { dias_para_mandar, dias_tolerancia_alvara, dias_apos_recusa, dias_natureza, dias_readequacao } = regras
  const { data, error } = await cliente()
    .from('config_igrejas')
    .update({ dias_para_mandar, dias_tolerancia_alvara, dias_apos_recusa, dias_natureza, dias_readequacao })
    .eq('id', true)
    .select('id')
  if (error) return falha(error)
  return data.length === 0 ? { dados: null, erro: 'Só a presidência muda as regras da regularização.' } : ok(null)
}

export type MudancaDeSituacao = { igreja_id: string; nome: string; antes: 'regular' | 'suspensa' | 'bloqueada'; depois: 'regular' | 'suspensa' | 'bloqueada' }
export type EfeitoDasRegras = { igrejas: number; mudam: MudancaDeSituacao[] }

/** Antes de salvar (S7-08): quais igrejas mudam de situação hoje com as regras novas. Nada é salvo. */
export async function efeitoDasRegras(regras: RegrasIgrejas): Promise<Resultado<EfeitoDasRegras>> {
  const { data, error } = await cliente().rpc('efeito_das_regras', { p_regras: regras })
  return error ? falha(error) : ok(data as EfeitoDasRegras)
}

// ---------- O cadastro: pela secretaria, pelo pastor, a conferência item por item ----------

export type DadosCadastroIgreja = {
  nome: string
  sigla: string
  denominacao_id: string
  cnpj: string
  natureza_juridica: NaturezaJuridica | ''
  fundada_em: string
  membros: string
  endereco: string
  bairro_id: string
  cep: string
  telefone: string
  email: string
  site: string
  convencao: string
  presidente_nome: string
}

export async function cadastrarIgreja(
  dados: DadosCadastroIgreja & { tem_registro: boolean; presidente_id: string | null },
): Promise<Resultado<string>> {
  const { data, error } = await cliente().rpc('cadastrar_igreja', { p_dados: dados })
  return error ? falha(error) : ok(data as string)
}

export async function pedirCadastroIgreja(dados: DadosCadastroIgreja): Promise<Resultado<string>> {
  const { data, error } = await cliente().rpc('pedir_cadastro_igreja', { p_dados: dados })
  return error ? falha(error) : ok(data as string)
}

export type ItemAnalise = 'dados' | 'endereco' | 'diretoria'
export type SituacaoItemAnalise = 'analise' | 'aprovado' | 'recusado'

export const NOME_DO_ITEM_ANALISE: Record<ItemAnalise, string> = {
  dados: 'Dados da igreja',
  endereco: 'Endereço e contato',
  diretoria: 'Presidente e diretoria',
}

export type ConferenciaItem = { item: ItemAnalise; situacao: SituacaoItemAnalise; motivo: string | null; decidido_em: string | null }

export async function itensDaAnalise(igrejaId: string): Promise<Resultado<ConferenciaItem[]>> {
  const { data, error } = await cliente()
    .from('igreja_analise_itens')
    .select('item, situacao, motivo, decidido_em')
    .eq('igreja_id', igrejaId)
    .is('arquivado_em', null)
    .returns<ConferenciaItem[]>()
  return error ? falha(error) : ok(data)
}

export type IgrejaEmAnalise = {
  id: string
  nome: string
  presidente_nome: string | null
  criado_em: string
  itens: ConferenciaItem[]
  documentos: { tipo: TipoDocumentoIgreja; situacao: SituacaoDocumentoIgreja; arquivado_em: string | null; criado_em: string }[]
}

/** As igrejas novas, cadastradas pelos pastores, esperando a conferência (secretaria e presidência). */
export async function igrejasEmAnalise(): Promise<Resultado<IgrejaEmAnalise[]>> {
  // a ficha só sai pela função do banco (S1-02); os itens e os documentos vêm juntos
  const { data, error } = await cliente()
    .rpc('fichas_das_igrejas')
    .select(CAMPOS_EM_ANALISE)
    .eq('cadastro', 'em_analise')
    .is('arquivado_em', null)
    .order('criado_em')
    .returns<IgrejaEmAnalise[]>()
  // os documentos do mais novo para o mais antigo (o que vale na conferência é o último de cada tipo)
  return error
    ? falha(error)
    : ok(
        data.map((i) => ({
          ...i,
          documentos: i.documentos.filter((d) => d.arquivado_em === null).sort((a, b) => b.criado_em.localeCompare(a.criado_em)),
        })),
      )
}

/** O que a conferência da igreja nova pede: os 3 itens e os documentos (o alvará, se veio). */
export function conferenciaDaIgrejaNova(itens: ConferenciaItem[], documentos: Pick<DocumentoIgreja, 'tipo' | 'situacao'>[]) {
  const ultimo = (tipo: TipoDocumentoIgreja) => documentos.find((d) => d.tipo === tipo)
  const docs = DOCUMENTOS_DA_REGULARIDADE.filter((t) => t !== 'alvara' || ultimo('alvara'))
  const total = 3 + docs.length
  const aprovados = itens.filter((i) => i.situacao === 'aprovado').length + docs.filter((t) => ultimo(t)?.situacao === 'conferido').length
  return { total, aprovados, tudo: aprovados === total }
}

export async function corrigirCadastroIgreja(igrejaId: string, item: 'dados' | 'endereco', dados: DadosCadastroIgreja): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('corrigir_cadastro_igreja', { p_igreja_id: igrejaId, p_item: item, p_dados: dados })
  return error ? falha(error) : ok(null)
}

export async function conferirItemIgreja(igrejaId: string, item: ItemAnalise, aprovar: boolean, motivo: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('conferir_item_igreja', { p_igreja_id: igrejaId, p_item: item, p_aprovar: aprovar, p_motivo: motivo })
  return error ? falha(error) : ok(null)
}

export async function ativarIgreja(igrejaId: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('ativar_igreja', { p_igreja_id: igrejaId })
  return error ? falha(error) : ok(null)
}

export async function regularizarIgreja(igrejaId: string, cnpj: string, natureza: NaturezaJuridica): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('regularizar_igreja', { p_igreja_id: igrejaId, p_cnpj: cnpj, p_natureza: natureza })
  return error ? falha(error) : ok(null)
}

// ---------- As filiais ----------

export type TipoFilial = 'congregacao' | 'ponto_de_culto' | 'celula'

export const NOME_DO_TIPO_FILIAL: Record<TipoFilial, string> = {
  congregacao: 'Congregação',
  ponto_de_culto: 'Ponto de culto',
  celula: 'Célula',
}

export const PLURAL_DO_TIPO_FILIAL: Record<TipoFilial, string> = {
  congregacao: 'Congregações',
  ponto_de_culto: 'Pontos de culto',
  celula: 'Células',
}

export type Filial = {
  id: string
  igreja_id: string
  tipo: TipoFilial
  nome: string
  bairro_id: string | null
  responsavel_id: string | null
  latitude: number | null
  longitude: number | null
  bairro: { nome: string } | null
}

export async function listarFiliais(igrejaId: string): Promise<Resultado<Filial[]>> {
  const { data, error } = await cliente()
    .from('igreja_filiais')
    .select('id, igreja_id, tipo, nome, bairro_id, responsavel_id, latitude, longitude, bairro:bairros(nome)')
    .eq('igreja_id', igrejaId)
    .is('arquivado_em', null)
    .order('nome')
    .returns<Filial[]>()
  return error ? falha(error) : ok(data)
}

export type DadosFilial = {
  tipo: TipoFilial
  nome: string
  bairro_id: string | null
  responsavel_id: string | null
  latitude: number | null
  longitude: number | null
}

export async function salvarFilial(id: string | null, igrejaId: string, dados: DadosFilial): Promise<Resultado<string>> {
  const { data, error } = await cliente().rpc('salvar_filial', { p_id: id, p_igreja_id: igrejaId, p_dados: dados })
  return error ? falha(error) : ok(data as string)
}

export async function arquivarFilial(id: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('arquivar_filial', { p_id: id })
  return error ? falha(error) : ok(null)
}

// ---------- Pedidos de correção no cadastro ----------

export type SituacaoPedidoCorrecao = 'pendente' | 'atendido' | 'recusado'

/** A lista fechada dos dados que se pedem para corrigir (nada de texto livre: 18/11/2026). */
export type CampoCorrecao = 'nome' | 'telefone' | 'email' | 'cpf' | 'nome_mae' | 'nome_pai' | 'titulo' | 'funcao' | 'igreja'

/** Os dados da IGREJA que quem preside pede para corrigir (D-10, desenho minha-igreja-2): só o nome e o CNPJ. */
export type CampoCorrecaoIgreja = 'igreja_nome' | 'igreja_cnpj'

export const NOME_DO_CAMPO: Record<CampoCorrecao | CampoCorrecaoIgreja, string> = {
  nome: 'Nome completo',
  telefone: 'Telefone',
  email: 'E-mail',
  cpf: 'CPF',
  nome_mae: 'Nome da mãe',
  nome_pai: 'Nome do pai',
  titulo: 'Título ministerial',
  funcao: 'Função na igreja',
  igreja: 'Igreja',
  igreja_nome: 'Nome da igreja',
  igreja_cnpj: 'CNPJ da igreja',
}

export type PedidoCorrecao = {
  id: string
  /** null = o pedido é da IGREJA (`igreja_id` é a igreja corrigida; D-10) */
  pessoa_id: string | null
  /** quem pediu (a própria pessoa, ou quem preside a igreja) */
  pedido_por: string
  /** no pedido da pessoa, a igreja dela; no da igreja, a igreja corrigida */
  igreja_id: string | null
  texto: string
  /** null = pedido antigo, em texto (antes de 18/11/2026) */
  campo: CampoCorrecao | CampoCorrecaoIgreja | null
  valor_atual: string | null
  valor_pedido: string | null
  situacao: SituacaoPedidoCorrecao
  resposta: string | null
  criado_em: string
  respondido_em: string | null
  /** só vem para quem pode ler o cadastro (a secretaria, ou a própria pessoa) */
  pessoa: { nome: string } | null
  autor: { nome: string } | null
  /** a igreja do pedido (no pedido da igreja, a corrigida) */
  igreja: { nome: string } | null
}

export const CAMPOS_PEDIDO =
  'id, pessoa_id, igreja_id, pedido_por, texto, campo, valor_atual, valor_pedido, situacao, resposta, criado_em, respondido_em, ' +
  'pessoa:pessoas!pedidos_correcao_pessoa_id_fkey(nome), autor:pessoas!pedidos_correcao_pedido_por_fkey(nome), ' +
  'igreja:igrejas!pedidos_correcao_igreja_id_fkey(nome)'

/**
 * Os pedidos que quem está logado pode ver (os seus, os da sua igreja ou, para a secretaria, todos), do mais novo para o
 * mais velho: os pendentes vêm todos; sem esse filtro, só os últimos 200.
 */
export async function listarPedidosCorrecao(filtro: { pessoaId?: string; pendentes?: boolean } = {}): Promise<Resultado<PedidoCorrecao[]>> {
  const pagina = (de: number, ate: number) => {
    let consulta = cliente().from('pedidos_correcao').select(CAMPOS_PEDIDO).is('arquivado_em', null)
    if (filtro.pessoaId) consulta = consulta.eq('pessoa_id', filtro.pessoaId)
    if (filtro.pendentes) consulta = consulta.eq('situacao', 'pendente')
    return consulta.order('criado_em', { ascending: false }).order('id').range(de, ate).returns<PedidoCorrecao[]>()
  }
  if (filtro.pendentes) return todasAsLinhas(pagina)
  const { data, error } = await pagina(0, 199)
  return error ? falha(error) : ok(data)
}

/** Quantos pedidos de correção esperam a secretaria: os dos ministros ou os das igrejas (cada um tem a sua tela). */
export async function contarCorrecoesPendentes(de: 'ministros' | 'igrejas'): Promise<Resultado<number>> {
  const consulta = cliente().from('pedidos_correcao').select('id', { count: 'exact', head: true }).eq('situacao', 'pendente').is('arquivado_em', null)
  return contar(de === 'ministros' ? consulta.not('pessoa_id', 'is', null) : consulta.is('pessoa_id', null))
}

/**
 * O documento anexo ao pedido (rodada 35): o arquivo já mandado para o balde (`correcoes`, na pasta de quem pede; no
 * pedido da igreja, `igrejas`, na pasta da igreja), que documento é e o nome do arquivo no aparelho.
 */
export type AnexoDaCorrecao = { caminho: string; documento: DocumentoDaProva; nome?: string; tamanho?: number }

/**
 * Pede a correção de um dado da lista fechada. O banco guarda como está hoje; no título e na igreja, `referencia`
 * é o escolhido na lista (o `valor` fica vazio). O dado que exige prova só sai com o `anexo` (utilitarios/correcao.ts).
 */
export async function pedirCorrecaoDado(
  pessoaId: string,
  campo: CampoCorrecao,
  valor: string,
  referencia: string | null = null,
  anexo: AnexoDaCorrecao | null = null,
): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('pedir_correcao_dado', {
    p_pessoa_id: pessoaId,
    p_campo: campo,
    p_valor: valor.trim() || null,
    p_referencia: referencia,
    p_anexo: anexo,
  })
  return error ? falha(error) : ok(null)
}

/**
 * Quem preside a igreja pede a correção do nome ou do CNPJ dela (D-10), com o cartão CNPJ e, no nome, a ata que mudou
 * o estatuto (opcional; rodada 35). O banco confere tudo de novo (os dígitos do CNPJ, o CNPJ de outra igreja, o igual
 * ao de hoje, o pedido que já espera e os anexos) e guarda como está hoje.
 */
export async function pedirCorrecaoDaIgreja(
  igrejaId: string,
  campo: CampoCorrecaoIgreja,
  valor: string,
  anexos: ReadonlyArray<AnexoDaCorrecao & { papel: 'prova' | 'ata' }>,
): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('pedir_correcao_da_igreja', {
    p_igreja_id: igrejaId,
    p_campo: campo,
    p_valor: valor.trim(),
    p_anexos: anexos,
  })
  return error ? falha(error) : ok(null)
}

export async function responderCorrecao(id: string, atendido: boolean, resposta: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('responder_correcao', { p_id: id, p_atendido: atendido, p_resposta: resposta })
  return error ? falha(error) : ok(null)
}

export const NOME_DA_SITUACAO_PEDIDO: Record<SituacaoPedidoCorrecao, string> = {
  pendente: 'Esperando a secretaria',
  atendido: 'Atendido',
  recusado: 'Recusado',
}

// ---------- Resumo das igrejas ----------

export type ResumoIgreja = {
  igreja_id: string
  /** o peso da igreja: ministros associados com vínculo atual */
  ministros: number
  ministros_em_dia: number
  documentos_ok: TipoDocumentoIgreja[]
  documentos_pendentes: number
  diretoria: boolean
}

export async function resumoDasIgrejas(): Promise<Resultado<ResumoIgreja[]>> {
  const { data, error } = await cliente().rpc('resumo_das_igrejas')
  return error ? falha(error) : ok((data ?? []) as ResumoIgreja[])
}
