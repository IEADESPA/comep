// A digital de quem tem perfil de acesso (#99, tela 23.10, aprovada em 22/12/2026): as contas e os textos, sem banco.
import type { MinhaDigital, SituacaoDaDigital } from '../dados/digital'
import type { Perfil } from '../dados/perfis'
import { diaIsoDeInstante, formatarData, formatarDataDeInstante } from './formatos.ts'

/** O nome do perfil no chip e o que a pessoa deixa de ver sem a digital, com o artigo. */
const PARTES: Partial<Record<Perfil, [nome: string, parte: string]>> = {
  presidencia: ['Presidência', 'a Presidência'],
  secretaria: ['Secretaria', 'a Secretaria'],
  tesouraria: ['Tesouraria', 'a Tesouraria'],
  conselho_fiscal: ['Conselho Fiscal', 'o Conselho Fiscal'],
  admin_tecnico: ['Administrador técnico', 'a Administração'],
  presidente_igreja: ['Presidente de igreja', 'a Minha igreja'],
}
const lista = new Intl.ListFormat('pt-BR', { type: 'conjunction' })
/** Sem nenhum perfil dado, a digital é pedida a quem preside a igreja. */
const partesDe = (perfis: readonly Perfil[]) => {
  const achadas = perfis.flatMap((p) => (PARTES[p] ? [PARTES[p]] : []))
  return achadas.length > 0 ? achadas : [PARTES.presidente_igreja!]
}

/** "Secretaria" ou "Secretaria e Tesouraria" */
export const nomesDosPerfis = (perfis: readonly Perfil[]): string => lista.format(partesDe(perfis).map(([nome]) => nome))
/** "Perfil: Secretaria" */
export const chipDosPerfis = (perfis: readonly Perfil[]): string => `${partesDe(perfis).length > 1 ? 'Perfis' : 'Perfil'}: ${nomesDosPerfis(perfis)}`
/** "a Secretaria", em "você entra só como ministro, sem a Secretaria" */
export const semOQue = (perfis: readonly Perfil[]): string => lista.format(partesDe(perfis).map(([, parte]) => parte))
/** "a Secretaria volta na hora" */
export const oQueVolta = (perfis: readonly Perfil[]): string => `${semOQue(perfis)} ${partesDe(perfis).length > 1 ? 'voltam' : 'volta'} na hora`

/** Com quem a pessoa fala quando perde o celular. É a regra de interno.posso_liberar_digital, no banco. */
export const quemLibera = (perfis: readonly Perfil[]): string =>
  perfis.includes('presidencia')
    ? 'outra pessoa da presidência'
    : perfis.some((p) => p === 'secretaria' || p === 'tesouraria' || p === 'conselho_fiscal' || p === 'admin_tecnico')
      ? 'a presidência'
      : 'a secretaria'

export const faltamDias = (dias: number): string => (dias === 0 ? 'Hoje é o último dia.' : dias === 1 ? 'Falta 1 dia.' : `Faltam ${dias} dias.`)

/** "usada hoje" ou "usada em 10/01/2027"; null se ainda não foi usada. */
export function usadaEm(instante: string | null, agora: Date = new Date()): string | null {
  if (!instante) return null
  return diaIsoDeInstante(instante) === diaIsoDeInstante(agora.toISOString()) ? 'usada hoje' : `usada em ${formatarDataDeInstante(instante)}`
}

export type PortaoDaDigital = 'convite' | 'prazo' | 'confirmar'

/**
 * O que a pessoa vê logo depois de entrar. No prazo, só o convite, para quem ainda não cadastrou. Depois dele, sem a digital
 * nesta sessão, o banco só dá o acesso de ministro: a tela pede o cadastro ou, para quem já tem, a confirmação.
 */
export function portaoDaDigital(d: MinhaDigital | undefined): PortaoDaDigital | null {
  if (!d?.ligada || !d.obrigatoria || d.confirmada) return null
  const tem = d.aparelhos.length > 0
  if (!d.venceu) return tem ? null : 'convite'
  return tem ? 'confirmar' : 'prazo'
}

/** Nos Perfis de acesso: "2 de 5 ainda sem a digital.", por pessoa. Null com todos cadastrados. */
export function faixaDaDigital(situacoes: readonly SituacaoDaDigital[], d: MinhaDigital | undefined): { forte: string; texto: string } | null {
  const faltam = situacoes.filter((s) => !s.cadastrada).length
  if (!d?.ligada || faltam === 0) return null
  const ate = formatarData(d.prazo_ate)
  return {
    forte: `${faltam} de ${situacoes.length} ainda sem a digital.`,
    texto: d.venceu
      ? `O prazo terminou em ${ate}: quem não cadastrou entra só como ministro.`
      : `O prazo vai até ${ate}. Depois, quem não cadastrou entra só como ministro.`,
  }
}

/** O erro do aparelho ou da entrada com a digital, em português. */
export function erroDaDigital(erro: Error): string {
  const codigo = 'code' in erro ? String(erro.code) : ''
  const causa = erro.cause instanceof Error ? erro.cause.name : erro.name
  if (codigo === 'ERROR_CEREMONY_ABORTED' || causa === 'NotAllowedError' || causa === 'AbortError') {
    return 'O aparelho não confirmou a digital ou o rosto. Toque no botão para tentar de novo.'
  }
  if (codigo === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') return 'Este aparelho já tem a sua digital cadastrada.'
  if (codigo.startsWith('ERROR_AUTHENTICATOR_') || codigo === 'ERROR_AUTO_REGISTER_USER_VERIFICATION_FAILURE' || /does not support/i.test(erro.message)) {
    return 'Este aparelho não aceita a digital nem o rosto. Ligue o bloqueio de tela dele ou use outro aparelho.'
  }
  if (codigo === 'webauthn_credential_not_found') return 'Esta digital não está cadastrada no COMEP. Entre com o e-mail e a senha.'
  return 'Não foi possível usar a digital agora. Verifique a internet. Tente de novo em instantes.'
}
