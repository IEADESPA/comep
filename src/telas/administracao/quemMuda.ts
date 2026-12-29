// Quem muda cada parte das Configurações (configuracoes-2, 32.2): as mesmas regras do banco (RLS). A tela só esconde o
// botão de quem não pode; quem decide de verdade é o banco.
import type { Perfil } from '../../dados/perfis'
import { useSessao } from '../../estado/contexto'

/** Os dados do COMEP e as listas: a secretaria, a presidência e o administrador técnico. */
export const EDITAM_LISTAS: readonly Perfil[] = ['secretaria', 'presidencia', 'admin_tecnico']
/** Os valores, os vencimentos e o caixa: a tesouraria e a presidência. */
export const EDITAM_VALORES: readonly Perfil[] = ['tesouraria', 'presidencia']
/** A Auditoria inteira: a presidência. O administrador técnico vê só que houve uma mudança, onde e quando (22/12/2026). */
export const LEEM_A_AUDITORIA: readonly Perfil[] = ['presidencia']
/** O recado pelo aplicativo, na ficha do ministro (interno.mandar_recado). */
export const MANDAM_RECADO: readonly Perfil[] = ['secretaria', 'tesouraria', 'presidencia']

export function usePerfisDaConta(): readonly Perfil[] {
  const { estado } = useSessao()
  return estado.situacao === 'logado' && estado.conta?.tipo === 'ok' ? estado.conta.conta.perfis : []
}

export const algumDe = (perfis: readonly Perfil[], quem: readonly Perfil[]) => perfis.some((p) => quem.includes(p))
