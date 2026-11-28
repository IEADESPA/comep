// A rotina da Edge Function apagar-anexos, sem o Deno: o index.ts só liga o Deno.serve, os segredos e o cliente do
// Supabase. Assim a rotina inteira roda no Node, com um Supabase de mentira (testes/unidade/apagarAnexos.test.ts; o
// portão de 27/11/2026, importante 2).
//
// Pede ao banco a lista do que já pode sair do balde `correcoes` (public.anexos_para_apagar: o documento cujo dia
// chegou e o arquivo mandado e nunca ligado a um pedido), apaga pela API do Storage com a chave do servidor e pede ao
// banco que marque o que saiu (public.anexos_apagados). Quem confirma é o banco: ele só marca o documento que já não
// está no Storage (storage.objects). Por isso a rotina é idempotente: depois de uma restauração do banco, a lista volta
// a trazer o que já saiu; o Storage responde sem erro e o banco marca de novo.
//
// Quando algo não sai (o Storage falhou, o arquivo ficou, o caminho veio fora do formato, a lista ou a marca falharam),
// a rotina avisa o administrador técnico e a secretaria pelo sino (public.rotina_de_apagar_falhou, só com os números)
// e responde 500. O bloqueio no dia não depende dela: a regra do balde já não deixa ninguém abrir o documento depois de
// `apagar_em`, mesmo que a rotina atrase.

import { emLotes, type ParaApagar, planoDeApagar } from './regras.ts'

/** Quantos por rodada (o resto fica para o dia seguinte), quantos por pedido ao Storage e quantos por marca no banco. */
export const POR_RODADA = 500
export const POR_LOTE = 100
const POR_MARCA = 1000
/** O único balde que a rotina toca. */
export const BALDE = 'correcoes'

type Erro = { message: string } | null
type Resultado<T> = { data: T | null; error: Erro }

/** O pedaço do cliente do Supabase que a rotina usa (o createClient de verdade, ou o de mentira do teste). */
export type BancoDaRotina = {
  rpc: (nome: string, argumentos: Record<string, unknown>) => PromiseLike<Resultado<unknown>>
  storage: { from: (balde: string) => { remove: (caminhos: string[]) => PromiseLike<Resultado<unknown[]>> } }
}

export type Ambiente = {
  /** APAGAR_SEGREDO, o que o agendamento manda no cabeçalho x-comep-apagar. */
  segredo: string
  /** O cliente com a chave do servidor (null quando falta a URL ou a chave). Só é criado depois do segredo conferido. */
  banco: () => BancoDaRotina | null
}

const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } })

/** Compara o segredo sem dar pista pelo tempo da resposta. */
function mesmoSegredo(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a)
  const y = new TextEncoder().encode(b)
  let diferenca = x.length ^ y.length
  for (let i = 0; i < Math.max(x.length, y.length); i++) diferenca |= (x[i] ?? 0) ^ (y[i] ?? 0)
  return diferenca === 0
}

/** O aviso da falha é a última coisa da rodada: se ele mesmo falhar, a resposta 500 continua a mesma. */
async function avisarFalha(banco: BancoDaRotina, naoApagados: number): Promise<void> {
  try {
    await banco.rpc('rotina_de_apagar_falhou', { p_nao_apagados: naoApagados })
  } catch {
    // sem o aviso, fica o 500 no registro do agendamento (net._http_response)
  }
}

export async function atenderPedido(pedido: Request, ambiente: Ambiente): Promise<Response> {
  if (pedido.method !== 'POST') return resposta({ erro: 'Use POST.' }, 405)
  if (ambiente.segredo.length < 20 || !mesmoSegredo(pedido.headers.get('x-comep-apagar') ?? '', ambiente.segredo)) {
    return resposta({ erro: 'Sem permissão.' }, 401)
  }
  const banco = ambiente.banco()
  if (!banco) return resposta({ erro: 'Faltam SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.' }, 500)
  return rodarRotina(banco)
}

async function rodarRotina(banco: BancoDaRotina): Promise<Response> {
  const lista = await banco.rpc('anexos_para_apagar', { p_limite: POR_RODADA })
  if (lista.error) {
    await avisarFalha(banco, 0)
    return resposta({ erro: `Não foi possível ler a lista: ${lista.error.message}` }, 500)
  }

  const plano = planoDeApagar(lista.data as ParaApagar[] | null)
  const doPrazo = new Set(plano.marcar)
  const paraMarcar: string[] = []
  let apagados = 0
  let lotesComFalha = 0
  // o caminho fora do formato do balde não se apaga: ficaria para sempre, então conta como não apagado
  let naoApagados = plano.recusados
  for (const lote of emLotes(plano.apagar, POR_LOTE)) {
    const r = await banco.storage.from(BALDE).remove(lote)
    if (r.error) {
      lotesComFalha++
      naoApagados += lote.length
      continue
    }
    // o Storage devolve o que apagou; o caminho que já não existia (a restauração do banco) não volta na lista
    apagados += Array.isArray(r.data) ? r.data.length : 0
    for (const caminho of lote) if (doPrazo.has(caminho)) paraMarcar.push(caminho)
  }

  let marcados = 0
  for (const lote of emLotes(paraMarcar, POR_MARCA)) {
    const m = await banco.rpc('anexos_apagados', { p_caminhos: lote })
    if (m.error) {
      // os arquivos saíram; amanhã a lista os traz de novo e o banco marca (o aviso diz que a rotina não terminou)
      await avisarFalha(banco, 0)
      return resposta({ erro: `Os arquivos saíram, mas a marca no banco falhou: ${m.error.message}`, apagados }, 500)
    }
    marcados += Number(m.data ?? 0)
  }
  // o banco não marca o documento que continua no Storage (o Storage respondeu sem erro e não apagou)
  naoApagados += paraMarcar.length - marcados

  if (naoApagados > 0) await avisarFalha(banco, naoApagados)
  // só os números: nenhum caminho (que leva o número da pessoa) sai na resposta nem no registro da função
  return resposta(
    { apagados, marcados, recusados: plano.recusados, lotes_com_falha: lotesComFalha, nao_apagados: naoApagados },
    naoApagados > 0 ? 500 : 200,
  )
}
