// O ministro "em regularização" (a regra de 27/11/2026): aprovado com a igreja só escrita, ele espera a secretaria ligar
// o cadastro dele a uma igreja do sistema, com prazo até a próxima AGO. As telas mostram o selo e o texto (o mínimo,
// correção do portão de 28/11/2026): a ficha, a lista de Ministros e o Meu perfil. Os dados vêm de vw_ministros_a_ligar.
import { formatarData } from './formatos.ts'

/** O que as telas usam de vw_ministros_a_ligar. */
export type Regularizacao = { igreja_informada: string; prazo: string; prazo_vencido: boolean }

/** Na ficha do ministro (a secretaria e a presidência). */
export function regularizacaoNaFicha(r: Regularizacao): string {
  const quando = r.prazo_vencido ? `, com o prazo vencido em ${formatarData(r.prazo)}` : ` até ${formatarData(r.prazo)}`
  return `Em regularização${quando}: escreveu "${r.igreja_informada}", que ainda não está no sistema.`
}

/** No Meu perfil (o próprio ministro): o que falta e quem faz. */
export function regularizacaoNoPerfil(r: Regularizacao): string {
  const escreveu = `a igreja que você escreveu ("${r.igreja_informada}") ainda não está no sistema.`
  return r.prazo_vencido
    ? `O prazo para ligar o seu cadastro a uma igreja terminou em ${formatarData(r.prazo)}: ${escreveu} Fale com a secretaria do COMEP.`
    : `Você está em regularização até ${formatarData(r.prazo)}: ${escreveu} Quando ela for cadastrada e ativada, a secretaria liga o seu cadastro a ela.`
}

/** Na lista de Ministros: a coluna da igreja. */
export function igrejaNaLista(r: Regularizacao): string {
  return `${r.igreja_informada} (a ligar)`
}

/** O texto do selo "Em regularização", com o prazo (a dica, na lista). */
export function prazoDoSelo(r: Regularizacao): string {
  return r.prazo_vencido ? `Em regularização, prazo vencido em ${formatarData(r.prazo)}` : `Em regularização até ${formatarData(r.prazo)}`
}
