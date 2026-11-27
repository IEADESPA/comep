// A igreja muda direto os dados dos ministros dela (rodada 36, desenho correcao-igreja-3, aprovado em 25/11/2026):
// quem preside (e até 2 secretários com acesso) muda o título, a consagração, a função e o ponto, e informa quem saiu.
// A secretaria do COMEP vê as mudanças e desfaz com o motivo; o ministro vê quem mexeu nos dados dele.
// As regras valem no banco (supabase/migrations/20261126170000_igreja_edita_ministros.sql).
import { cliente, falha, ok, type Resultado } from './cliente'

/** Como quem mexe chegou ali: preside a igreja ou é o secretário dela com acesso. */
export type PapelNaIgreja = 'preside' | 'secretario'

export type IgrejaParaEditar = { igreja_id: string; nome: string; papel: PapelNaIgreja }

/** As igrejas em que eu mudo os ministros (a regular que eu presido, ou em que tenho o acesso do secretário). */
export async function minhasIgrejasParaEditar(): Promise<Resultado<IgrejaParaEditar[]>> {
  const { data, error } = await cliente().rpc('minhas_igrejas_para_editar')
  return error ? falha(error) : ok((data ?? []) as IgrejaParaEditar[])
}

export type MinistroParaEditar = {
  pessoa_id: string
  nome: string
  numero_registro: number
  em_dia: boolean
  titulo_id: string | null
  titulo: string | null
  /** a data da consagração (aaaa-mm-dd) */
  titulo_desde: string | null
  titulo_suspenso: boolean
  funcao: string | null
  filial_id: string | null
  ponto: string | null
  preside: boolean
  voce: boolean
  pode_editar: boolean
}

export async function ministrosParaEditar(igrejaId: string): Promise<Resultado<MinistroParaEditar[]>> {
  const { data, error } = await cliente().rpc('ministros_da_igreja_para_editar', { p_igreja_id: igrejaId })
  return error ? falha(error) : ok((data ?? []) as MinistroParaEditar[])
}

export type PontoDeEncontro = { id: string; nome: string; tipo: string }

export async function pontosParaEditar(igrejaId: string): Promise<Resultado<PontoDeEncontro[]>> {
  const { data, error } = await cliente().rpc('pontos_da_igreja_para_editar', { p_igreja_id: igrejaId })
  return error ? falha(error) : ok((data ?? []) as PontoDeEncontro[])
}

const vazioViraNulo = (texto: string | null | undefined) => (texto ?? '').trim() || null

async function mudanca(funcao: string, parametros: Record<string, unknown>): Promise<Resultado<string>> {
  const { data, error } = await cliente().rpc(funcao, parametros)
  return error ? falha(error) : ok(data as string)
}

export const igrejaMudarTitulo = (pessoaId: string, tituloId: string, desde: string, observacao: string) =>
  mudanca('igreja_mudar_titulo', { p_pessoa_id: pessoaId, p_titulo_id: tituloId, p_desde: desde || null, p_observacao: vazioViraNulo(observacao) })

export const igrejaSuspenderTitulo = (pessoaId: string, motivo: string) =>
  mudanca('igreja_suspender_titulo', { p_pessoa_id: pessoaId, p_motivo: vazioViraNulo(motivo) })

export const igrejaDevolverTitulo = (pessoaId: string, observacao: string) =>
  mudanca('igreja_devolver_titulo', { p_pessoa_id: pessoaId, p_observacao: vazioViraNulo(observacao) })

export const igrejaMudarConsagracao = (pessoaId: string, desde: string) =>
  mudanca('igreja_mudar_consagracao', { p_pessoa_id: pessoaId, p_desde: desde || null })

export const igrejaMudarFuncao = (pessoaId: string, funcao: string, filialId: string) =>
  mudanca('igreja_mudar_funcao', { p_pessoa_id: pessoaId, p_funcao: funcao, p_filial_id: filialId || null })

export const igrejaDesvincular = (pessoaId: string, data: string, observacao: string) =>
  mudanca('igreja_desvincular', { p_pessoa_id: pessoaId, p_data: data || null, p_observacao: vazioViraNulo(observacao) })

// ---------- O acesso do secretário (só quem preside) ----------

/** Por que alguém da diretoria não pode receber o acesso (o banco manda o código; a tela escreve a frase). */
export type MotivoSemAcesso = 'nao_associado' | 'outra_igreja' | 'em_atraso' | 'tem_acesso'

export type QuemEdita = {
  maximo: number
  acessos: { id: string; pessoa_id: string; nome: string; cargo: string; ate: string; dado_em: string; vale: boolean }[]
  candidatos: { diretoria_id: string; cargo: string; nome: string; pessoa_id: string | null; ate: string; pode: boolean; motivo: MotivoSemAcesso | null }[]
}

export async function quemEditaAIgreja(igrejaId: string): Promise<Resultado<QuemEdita>> {
  const { data, error } = await cliente().rpc('quem_edita_a_igreja', { p_igreja_id: igrejaId })
  return error ? falha(error) : ok(data as QuemEdita)
}

export const darAcessoEditor = (igrejaId: string, diretoriaId: string, confirmouEstatuto: boolean) =>
  mudanca('dar_acesso_editor', { p_igreja_id: igrejaId, p_diretoria_id: diretoriaId, p_confirmou_estatuto: confirmouEstatuto })

export async function retirarAcessoEditor(id: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('retirar_acesso_editor', { p_id: id })
  return error ? falha(error) : ok(null)
}

// ---------- A secretaria do COMEP ----------

export type CampoDaMudanca = 'titulo' | 'suspensao' | 'devolucao' | 'consagracao' | 'funcao' | 'desvinculo'

export type MudancaDaIgreja = {
  id: string
  em: string
  igreja_id: string
  igreja: string
  pessoa_id: string
  ministro: string
  campo: CampoDaMudanca
  antes: string
  depois: string
  /** só a secretaria e a presidência do COMEP leem (o motivo da suspensão vem aqui) */
  observacao: string | null
  quem: string
  papel: PapelNaIgreja
  /** o cargo do secretário na diretoria da igreja (null quando quem mudou preside) */
  cargo: string | null
  desfeita_em: string | null
  desfeita_por: string | null
  motivo_desfazer: string | null
  pode_desfazer: boolean
}

export type MudancasDasIgrejas = {
  no_mes: number
  desfeitas_no_mes: number
  pedidos_com_documento: number
  mudancas: MudancaDaIgreja[]
}

export async function mudancasDasIgrejas(busca: string): Promise<Resultado<MudancasDasIgrejas>> {
  const { data, error } = await cliente().rpc('mudancas_das_igrejas', { p_busca: vazioViraNulo(busca) })
  return error ? falha(error) : ok(data as MudancasDasIgrejas)
}

export async function desfazerMudancaIgreja(id: string, motivo: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('desfazer_mudanca_igreja', { p_id: id, p_motivo: vazioViraNulo(motivo) })
  return error ? falha(error) : ok(null)
}

// ---------- O ministro: quem mexeu nos meus dados ----------

export type ItemDoHistorico =
  | {
      tipo: 'igreja'
      em: string
      quem: string
      como: PapelNaIgreja
      igreja: string
      campo: CampoDaMudanca
      antes: string
      depois: string
      desfeita: boolean
      desfeita_em: string | null
    }
  | { tipo: 'correcao'; em: string; quem: string | null; campo: string; documento: string | null; pedido_por_mim: boolean }
  | { tipo: 'cadastro'; em: string; quem: string; proprio: boolean; operacao: 'INSERT' | 'UPDATE' | 'DELETE'; campos: string[] }
  | { tipo: 'outro'; em: string; quem: string; proprio: boolean; o_que: string; operacao: 'INSERT' | 'UPDATE' | 'DELETE' }

export async function historicoDosMeusDados(): Promise<Resultado<ItemDoHistorico[]>> {
  const { data, error } = await cliente().rpc('historico_dos_meus_dados')
  return error ? falha(error) : ok((data ?? []) as ItemDoHistorico[])
}
