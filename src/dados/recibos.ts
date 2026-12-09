// O recibo do pagamento (rodada 39, tela 10.11). Só o banco grava o recibo (junto com a entrada da contribuição no
// caixa) e só o estorno no Caixa o cancela; aqui só se lê. Quem lê: o próprio ministro, a tesouraria e a presidência.
// A página pública "Conferir recibo" (o QR) recebe só o número, o ano, a data, o valor e se vale.
import { cliente, falha, ok, type Resultado } from './cliente'
import type { TipoCobranca } from './financeiro'

export type Recibo = {
  id: string
  ano: number
  numero: number
  codigo: string
  cobranca_id: string
  pessoa_id: string
  nome: string
  numero_registro: number | null
  valor: number
  tipo: TipoCobranca
  competencia: string
  exercicio: number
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

const CAMPOS =
  'id, ano, numero, codigo, cobranca_id, pessoa_id, nome, numero_registro, valor, tipo, competencia, exercicio, forma, pago_em, ' +
  'confirmado_em, recebido_por_nome, recebido_por_papel, situacao, motivo_cancelamento, cancelado_em, cancelado_por_nome'

/** Os recibos de um ministro, do mais novo para o mais antigo (o ministro só recebe os dele; a tesouraria, de quem pedir). */
export async function recibosDe(pessoaId: string): Promise<Resultado<Recibo[]>> {
  const { data, error } = await cliente()
    .from('recibos')
    .select(CAMPOS)
    .eq('pessoa_id', pessoaId)
    .order('ano', { ascending: false })
    .order('numero', { ascending: false })
    .returns<Recibo[]>()
  return error ? falha(error) : ok(data)
}

export async function buscarRecibo(id: string): Promise<Resultado<Recibo | null>> {
  const { data, error } = await cliente().from('recibos').select(CAMPOS).eq('id', id).maybeSingle<Recibo>()
  return error ? falha(error) : ok(data)
}

/** O recibo válido de uma contribuição (o que acabou de sair, ao registrar o pagamento). */
export async function reciboDaCobranca(cobrancaId: string): Promise<Resultado<Recibo | null>> {
  const { data, error } = await cliente()
    .from('recibos')
    .select(CAMPOS)
    .eq('cobranca_id', cobrancaId)
    .eq('situacao', 'valido')
    .maybeSingle<Recibo>()
  return error ? falha(error) : ok(data)
}

export type ReciboConferido = { numero: number; ano: number; data: string; valor: number; situacao: 'valido' | 'cancelado' }

/** A página pública: o código (com ou sem o traço) → o número, o ano, a data, o valor e se vale; nada, se não existir. */
export async function conferirRecibo(codigo: string): Promise<Resultado<ReciboConferido | null>> {
  const { data, error } = await cliente().rpc('conferir_recibo', { p_codigo: codigo })
  return error ? falha(error) : ok(((data ?? []) as ReciboConferido[])[0] ?? null)
}

/** O endereço que o QR do recibo abre (a página pública, sem login). */
export function urlConferirRecibo(codigo: string): string {
  return `${window.location.origin}${import.meta.env.BASE_URL}conferir-recibo/${codigo}`
}
