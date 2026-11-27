// O documento da correção é apagado 30 dias depois da resposta (LGPD; decisão do presidente de 25/11/2026, rodada 35).
//
// Roda no Supabase (Edge Functions, Deno), uma vez por dia (pg_cron + pg_net, como a enviar-avisos). Pede ao banco a
// lista do que já pode sair do balde `correcoes` (public.anexos_para_apagar: o documento cujo dia chegou e o arquivo
// mandado e nunca ligado a um pedido), apaga pela API do Storage com a chave do servidor e marca no banco o que apagou
// (public.anexos_apagados: fica o registro "conferido com a CNH, em <dia>, por <quem>", sem o arquivo).
//
// É idempotente: depois de uma restauração do banco, a lista volta a trazer o que já saiu do Storage; o Storage responde
// sem erro e a rotina só marca de novo. O bloqueio no dia não depende dela: a regra do balde já não deixa ninguém abrir
// o documento depois de `apagar_em`, mesmo que a rotina atrase.
//
// Segredos (nunca no repositório; ficam em Supabase › Edge Functions › Secrets):
//   APAGAR_SEGREDO   uma senha longa, que o agendamento manda no cabeçalho x-comep-apagar
// O Supabase já dá SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY a toda função.
// Para ligar: scripts/ligar-apagar-anexos.mjs (o roteiro está em docs/lancamento.md).

import { createClient } from 'npm:@supabase/supabase-js@2.119.0'
import { emLotes, type ParaApagar, planoDeApagar } from './regras.ts'

/** Quantos por rodada (o resto fica para o dia seguinte) e quantos por pedido ao Storage. */
const POR_RODADA = 500
const POR_LOTE = 100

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

Deno.serve(async (pedido: Request) => {
  if (pedido.method !== 'POST') return resposta({ erro: 'Use POST.' }, 405)

  const segredo = Deno.env.get('APAGAR_SEGREDO') ?? ''
  if (segredo.length < 20 || !mesmoSegredo(pedido.headers.get('x-comep-apagar') ?? '', segredo)) {
    return resposta({ erro: 'Sem permissão.' }, 401)
  }

  const url = Deno.env.get('SUPABASE_URL')
  const chaveSecreta = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !chaveSecreta) return resposta({ erro: 'Faltam SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.' }, 500)

  const banco = createClient(url, chaveSecreta, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await banco.rpc('anexos_para_apagar', { p_limite: POR_RODADA })
  if (error) return resposta({ erro: `Não foi possível ler a lista: ${error.message}` }, 500)

  const plano = planoDeApagar(data as ParaApagar[] | null)
  const paraMarcar = new Set(plano.marcar)
  const apagadosDoPrazo: string[] = []
  let apagados = 0
  let lotesComFalha = 0
  for (const lote of emLotes(plano.apagar, POR_LOTE)) {
    // o caminho que já não existe não dá erro: some da lista do Storage e conta como apagado (a restauração do banco)
    const r = await banco.storage.from('correcoes').remove(lote)
    if (r.error) {
      lotesComFalha++
      continue
    }
    apagados += lote.length
    for (const caminho of lote) if (paraMarcar.has(caminho)) apagadosDoPrazo.push(caminho)
  }

  let marcados = 0
  for (const lote of emLotes(apagadosDoPrazo, 1000)) {
    const m = await banco.rpc('anexos_apagados', { p_caminhos: lote })
    if (m.error) return resposta({ erro: `Os arquivos saíram, mas a marca no banco falhou: ${m.error.message}`, apagados }, 500)
    marcados += Number(m.data ?? 0)
  }

  // só os números: nenhum caminho (que leva o número da pessoa) sai na resposta nem no registro da função
  return resposta({ apagados, marcados, recusados: plano.recusados, lotes_com_falha: lotesComFalha }, lotesComFalha > 0 ? 500 : 200)
})
