// O "Desde" do título ministerial (rodada 38, 13.9; decisão do coordenador de 28/11/2026): no pedido em 3 passos, o
// candidato escreve só o ano, e o banco guarda 01/01 daquele ano (a coluna é uma data). A ficha mostra só o ano quando a
// data é 01/01; a data inteira, quando a secretaria gravou o dia certo.
import { formatarData } from './formatos.ts'

/** "2016" → "2016-01-01" (vazio continua vazio: o "Desde" é opcional). */
export function desdeDoAno(ano: string): string {
  const limpo = ano.trim()
  return limpo ? `${limpo}-01-01` : ''
}

/** "2016-01-01" → "2016" */
export function anoDoDesde(data: string | null | undefined): string {
  return data ? data.slice(0, 4) : ''
}

/** Confere o ano escrito (hoje no formato aaaa-mm-dd). Devolve a mensagem, ou null se está certo ou vazio. */
export function erroDoAno(ano: string, hoje: string): string | null {
  const limpo = ano.trim()
  if (!limpo) return null
  if (!/^\d{4}$/.test(limpo) || Number(limpo) < 1900) return 'No "Desde", escreva o ano com 4 números (por exemplo, 2016).'
  if (limpo > hoje.slice(0, 4)) return 'O "Desde" não pode ser depois deste ano.'
  return null
}

/** "2016" (01/01, o ano do pedido) ou "14/05/2016" (o dia certo) */
export function formatarDesde(data: string | null | undefined): string {
  if (!data) return '—'
  return data.slice(5) === '01-01' ? data.slice(0, 4) : formatarData(data)
}
