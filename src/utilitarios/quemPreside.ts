// Quem preside a igreja? (#160): o que o Início e a ficha da igreja dizem da dúvida do mesmo jeito.
import { daIgreja } from './recibo'

/** O nome da igreja com o artigo: "a Igreja Missão…", "o Ministério…" ou só o nome (o mesmo da auditoria). */
export function igrejaComArtigo(nome: string): string {
  const da = daIgreja(nome)
  return da === 'de' ? nome : `${da.slice(1)} ${nome}`
}

/** Passou do prazo de acertar (no dia do prazo, ainda não). As datas são aaaa-mm-dd. */
export const emAtraso = (prazo: string, hoje: string) => prazo < hoje
