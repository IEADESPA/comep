// As regras da Edge Function apagar-anexos, separadas para o teste (testes/unidade/apagarAnexos.test.ts).
// Aqui não se apaga nada nem se chama o Supabase: só se decide o que apagar do Storage e o que marcar no banco.

/** Uma linha de public.anexos_para_apagar: o documento cujo dia chegou (prazo) ou o arquivo nunca ligado (solto). */
export type ParaApagar = { caminho: string; motivo: string }

export type Plano = {
  /** Os caminhos que saem do balde `correcoes` (sem repetir). */
  apagar: string[]
  /** Os do prazo: depois de apagados, o banco marca `apagado_em` (o solto não tem linha). */
  marcar: string[]
  /** Quantos vieram fora do formato do balde (não se apagam; a rotina avisa no resultado). */
  recusados: number
}

/** O mesmo formato que a regra do balde aceita no envio: `<pessoa>/<nome seguro>`, sem subpasta. */
const CAMINHO_DO_BALDE = /^[0-9a-f-]{36}\/[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}$/

export function planoDeApagar(lista: readonly ParaApagar[] | null | undefined): Plano {
  const apagar = new Set<string>()
  const marcar = new Set<string>()
  let recusados = 0
  for (const item of Array.isArray(lista) ? lista : []) {
    const valido =
      typeof item?.caminho === 'string' &&
      CAMINHO_DO_BALDE.test(item.caminho) &&
      !item.caminho.includes('..') &&
      (item.motivo === 'prazo' || item.motivo === 'solto')
    if (!valido) {
      recusados++
      continue
    }
    apagar.add(item.caminho)
    if (item.motivo === 'prazo') marcar.add(item.caminho)
  }
  return { apagar: [...apagar], marcar: [...marcar], recusados }
}

/** A lista em pedaços de no máximo `tamanho` (o Storage apaga em lotes). */
export function emLotes<T>(lista: readonly T[], tamanho: number): T[][] {
  if (!Number.isInteger(tamanho) || tamanho < 1) throw new Error('O lote precisa ter pelo menos 1 item.')
  const lotes: T[][] = []
  for (let i = 0; i < lista.length; i += tamanho) lotes.push(lista.slice(i, i + tamanho))
  return lotes
}
