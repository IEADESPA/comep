// A liberação da cobrança automática (issue #135; a 10.12 revista da rodada 42): a situação que a tela mostra, o
// "Liberar a cobrança" e o "só informar" a assembleia que manteve os valores (R2). O banco confere o papel de quem chama.
import type { SituacaoDaLiberacao } from '../utilitarios/liberacaoDaCobranca'
import { cliente, falha, ok, type Resultado } from './cliente'

/** A situação da liberação, com o dia de hoje (a tesouraria, a presidência e o Conselho Fiscal). */
export async function situacaoDaLiberacao(): Promise<Resultado<SituacaoDaLiberacao>> {
  const { data, error } = await cliente().rpc('situacao_da_liberacao')
  return error ? falha(error) : ok(data as SituacaoDaLiberacao)
}

/** Libera a cobrança (uma vez só) e gera na hora as do exercício. Devolve o dia que vale. */
export async function liberarCobranca(): Promise<Resultado<string>> {
  const { data, error } = await cliente().rpc('liberar_cobranca_automatica')
  return error ? falha(error) : ok(data as string)
}

/** Informa a data e a ata da assembleia que manteve os valores escolhidos. Devolve quantos foram informados. */
export async function informarAssembleiaDosValores(ids: string[], data: string, ata: string): Promise<Resultado<number>> {
  const { data: informados, error } = await cliente().rpc('informar_assembleia_dos_valores', { p_ids: ids, p_data: data, p_ata: ata })
  return error ? falha(error) : ok(informados as number)
}
