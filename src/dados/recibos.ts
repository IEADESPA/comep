// O recibo do pagamento (rodada 39, tela 10.11). Só o banco grava o recibo (junto com a entrada da contribuição no
// caixa) e só o estorno no Caixa o cancela; aqui só se lê. Quem lê: o próprio ministro, a tesouraria, a
// presidência e o Conselho Fiscal (só ver, 22/12/2026).
// A página pública "Conferir recibo" (o QR) recebe só o número, o ano, a data, o valor e se vale; no recibo da igreja
// (rodada 43), também o nome dela. O recibo da igreja, leem quem preside a igreja e quem tem o acesso "Recibos".
import { cliente, falha, ok, todasAsLinhas, type Resultado } from './cliente'
import type { TipoCobranca } from './financeiro'

type ReciboComum = {
  id: string
  ano: number
  numero: number
  codigo: string
  /** o titular: o nome do ministro ou o da igreja, como estava no dia */
  nome: string
  valor: number
  forma: string
  pago_em: string
  confirmado_em: string
  recebido_por_nome: string | null
  recebido_por_papel: string | null
  situacao: 'valido' | 'cancelado'
  motivo_cancelamento: string | null
  cancelado_em: string | null
  cancelado_por_nome: string | null
}

/** O recibo da contribuição do ministro (a mensalidade, a anuidade ou a taxa de inscrição). */
export type ReciboDoMinistro = ReciboComum & {
  origem: 'contribuicao'
  cobranca_id: string
  pessoa_id: string
  numero_registro: number | null
  tipo: TipoCobranca
  competencia: string
  exercicio: number
}

/** O recibo da igreja (rodada 43, tela 10.14): o modelo exclusivo da credencial, em nome da igreja, com o CNPJ. */
export type ReciboDaIgreja = ReciboComum & {
  origem: 'modelo_exclusivo'
  igreja_id: string
  /** o CNPJ da igreja no dia do recibo */
  igreja_cnpj: string | null
  /** o CNPJ do COMEP no dia do recibo (#149); nos recibos da igreja de antes, null: vale o dos Dados do COMEP */
  comep_cnpj: string | null
  modelo_id: string
}

export type Recibo = ReciboDoMinistro | ReciboDaIgreja

const COMUNS =
  'id, ano, numero, codigo, origem, nome, valor, forma, pago_em, confirmado_em, recebido_por_nome, recebido_por_papel, situacao, ' +
  'motivo_cancelamento, cancelado_em, cancelado_por_nome'
const DO_MINISTRO = 'cobranca_id, pessoa_id, numero_registro, tipo, competencia, exercicio'
const DA_IGREJA = 'igreja_id, igreja_cnpj, comep_cnpj, modelo_id'
const CAMPOS = `${COMUNS}, ${DO_MINISTRO}, ${DA_IGREJA}`

/** Os recibos de um ministro, do mais novo para o mais antigo (o ministro só recebe os dele; a tesouraria, de quem pedir). */
export async function recibosDe(pessoaId: string): Promise<Resultado<ReciboDoMinistro[]>> {
  const { data, error } = await cliente()
    .from('recibos')
    .select(CAMPOS)
    .eq('pessoa_id', pessoaId)
    .order('ano', { ascending: false })
    .order('numero', { ascending: false })
    .returns<ReciboDoMinistro[]>()
  return error ? falha(error) : ok(data)
}

export async function buscarRecibo(id: string): Promise<Resultado<Recibo | null>> {
  const { data, error } = await cliente().from('recibos').select(CAMPOS).eq('id', id).maybeSingle<Recibo>()
  return error ? falha(error) : ok(data)
}

/** O recibo válido de uma contribuição (o que acabou de sair, ao registrar o pagamento). */
export async function reciboDaCobranca(cobrancaId: string): Promise<Resultado<ReciboDoMinistro | null>> {
  const { data, error } = await cliente()
    .from('recibos')
    .select(CAMPOS)
    .eq('cobranca_id', cobrancaId)
    .eq('situacao', 'valido')
    .maybeSingle<ReciboDoMinistro>()
  return error ? falha(error) : ok(data)
}

// ---------- Os recibos da igreja (rodada 43, telas 10.14 e 10.15) ----------

/** Os recibos de uma igreja, do mais novo para o mais antigo (quem preside, quem tem o acesso, a tesouraria). */
export async function recibosDaIgreja(igrejaId: string): Promise<Resultado<ReciboDaIgreja[]>> {
  const { data, error } = await cliente()
    .from('recibos')
    .select(CAMPOS)
    .eq('igreja_id', igrejaId)
    .order('ano', { ascending: false })
    .order('numero', { ascending: false })
    .returns<ReciboDaIgreja[]>()
  return error ? falha(error) : ok(data)
}

/** Os recibos de todas as igrejas, do mais novo para o mais antigo (Financeiro › Caixa › Modelos exclusivos, para o Conselho Fiscal). */
export async function recibosDasIgrejas(): Promise<Resultado<ReciboDaIgreja[]>> {
  return todasAsLinhas((de, ate) =>
    cliente()
      .from('recibos')
      .select(CAMPOS)
      .eq('origem', 'modelo_exclusivo')
      .order('ano', { ascending: false })
      .order('numero', { ascending: false })
      .range(de, ate)
      .returns<ReciboDaIgreja[]>(),
  )
}

/** Os recibos válidos dos modelos exclusivos (Financeiro › Caixa › Modelos exclusivos: o nº de cada modelo pago). */
export async function recibosDosModelos(modelos: string[]): Promise<Resultado<ReciboDaIgreja[]>> {
  if (modelos.length === 0) return ok([])
  const { data, error } = await cliente()
    .from('recibos')
    .select(CAMPOS)
    .in('modelo_id', modelos)
    .eq('situacao', 'valido')
    .returns<ReciboDaIgreja[]>()
  return error ? falha(error) : ok(data)
}

/** O recibo válido de um modelo exclusivo (o certo, depois de desfazer e receber de novo). */
export async function reciboDoModelo(modeloId: string): Promise<Resultado<ReciboDaIgreja | null>> {
  const r = await recibosDosModelos([modeloId])
  return r.erro !== null ? r : ok(r.dados[0] ?? null)
}

/** Uma pessoa que vê os recibos da igreja (além de quem preside), com o acesso que quem preside deu. */
export type AcessoAosRecibos = {
  id: string
  pessoa_id: string
  nome: string
  numero_registro: number | null
  /** até quando vale (aaaa-mm-dd) */
  ate: string
  dado_em: string
  vale: boolean
}

/** "Quem vê os recibos da igreja" (só quem preside): os acessos, quem pode receber e o teto (o fim do mandato). */
export type QuemVeOsRecibos = {
  maximo: number
  /** o fim do mandato (aaaa-mm-dd); null = sem a ata da diretoria conferida */
  ate_maximo: string | null
  acessos: AcessoAosRecibos[]
  candidatos: { pessoa_id: string; nome: string; numero_registro: number | null }[]
}

export async function quemVeOsRecibos(igrejaId: string): Promise<Resultado<QuemVeOsRecibos>> {
  const { data, error } = await cliente().rpc('quem_ve_os_recibos', { p_igreja_id: igrejaId })
  return error ? falha(error) : ok(data as QuemVeOsRecibos)
}

/** Dar o acesso "Recibos" a um ministro da igreja, até a data escolhida (no máximo, o fim do mandato). */
export async function darAcessoRecibos(igrejaId: string, pessoaId: string, ate: string): Promise<Resultado<string>> {
  const { data, error } = await cliente().rpc('dar_acesso_recibos', { p_igreja_id: igrejaId, p_pessoa_id: pessoaId, p_ate: ate })
  return error ? falha(error) : ok(data as string)
}

/** Tirar o acesso antes da data (fica no histórico). */
export async function retirarAcessoRecibos(id: string): Promise<Resultado<null>> {
  const { error } = await cliente().rpc('retirar_acesso_recibos', { p_id: id })
  return error ? falha(error) : ok(null)
}

/** Uma igreja cujos recibos eu vejo: a que eu presido ("preside") ou aquela em que tenho o acesso ("recibos"). */
export type IgrejaDosRecibos = {
  igreja_id: string
  nome: string
  cnpj: string | null
  bairro: string | null
  denominacao: string | null
  /** 'regular', 'suspensa'…: a situação da igreja no COMEP */
  situacao: string | null
  papel: 'preside' | 'recibos'
  /** até quando vai o meu acesso (só no "recibos") */
  ate: string | null
  /** quem preside, que deu o acesso (só no "recibos") */
  dado_por_nome: string | null
}

export async function minhasIgrejasDosRecibos(): Promise<Resultado<IgrejaDosRecibos[]>> {
  const { data, error } = await cliente().rpc('minhas_igrejas_dos_recibos')
  return error ? falha(error) : ok((data ?? []) as IgrejaDosRecibos[])
}

/** Um aviso do sino sobre os recibos da igreja (o "No sino" da tesouraria da igreja). */
export type AvisoDoRecibo = { id: string; texto: string; quando: string; cancelado: boolean; lida: boolean }

type LinhaDoAviso = { id: string; texto: string; quando: string; chave: string | null; link: string; lida_em: string | null }

/** Os meus 2 avisos mais novos sobre os recibos desta igreja (saiu ou foi cancelado). */
export async function avisosDosRecibos(recibos: { id: string }[]): Promise<Resultado<AvisoDoRecibo[]>> {
  if (recibos.length === 0) return ok([])
  const { data, error } = await cliente()
    .from('notificacoes')
    .select('id, texto, quando, chave, link, lida_em')
    .like('link', '/minha-igreja/recibos/%')
    .is('arquivado_em', null)
    .order('quando', { ascending: false })
    .limit(20)
    .returns<LinhaDoAviso[]>()
  if (error) return falha(error)
  const daIgreja = new Set(recibos.map((r) => `/minha-igreja/recibos/${r.id}`))
  return ok(
    data
      .filter((n) => daIgreja.has(n.link))
      .slice(0, 2)
      .map((n) => ({ id: n.id, texto: n.texto, quando: n.quando, cancelado: (n.chave ?? '').startsWith('recibo-cancelado:'), lida: n.lida_em !== null })),
  )
}

// ---------- A página pública ----------

export type ReciboConferido = {
  numero: number
  ano: number
  data: string
  valor: number
  situacao: 'valido' | 'cancelado'
  /** só no recibo da igreja: o nome dela (nunca o CNPJ); no do ministro, null (LGPD) */
  em_nome_de: string | null
}

/** A página pública: o código (com ou sem o traço) → o número, o ano, a data, o valor e se vale; nada, se não existir. */
export async function conferirRecibo(codigo: string): Promise<Resultado<ReciboConferido | null>> {
  const { data, error } = await cliente().rpc('conferir_recibo', { p_codigo: codigo })
  return error ? falha(error) : ok(((data ?? []) as ReciboConferido[])[0] ?? null)
}

/** O endereço que o QR do recibo abre (a página pública, sem login). */
export function urlConferirRecibo(codigo: string): string {
  return `${window.location.origin}${import.meta.env.BASE_URL}conferir-recibo/${codigo}`
}
