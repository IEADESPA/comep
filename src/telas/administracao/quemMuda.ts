// Quem muda cada parte das Configurações (configuracoes-2, 32.2): as mesmas regras do banco (RLS). A tela só esconde o
// botão de quem não pode; quem decide de verdade é o banco.
import type { Perfil } from '../../dados/perfis'
import { useSessao } from '../../estado/contexto'

/** Os dados do COMEP e as listas: a secretaria, a presidência e o administrador técnico. */
export const EDITAM_LISTAS: readonly Perfil[] = ['secretaria', 'presidencia', 'admin_tecnico']
/** Os valores, os vencimentos e o caixa: a tesouraria e a presidência. */
export const EDITAM_VALORES: readonly Perfil[] = ['tesouraria', 'presidencia']
/** Quem lê o cadastro das pessoas (o nome, o telefone, o e-mail). Na Auditoria, quem não lê vê que o dado existe, e não o valor. */
export const LEEM_PESSOAS: readonly Perfil[] = ['secretaria', 'presidencia']

export function usePerfisDaConta(): readonly Perfil[] {
  const { estado } = useSessao()
  return estado.situacao === 'logado' && estado.conta?.tipo === 'ok' ? estado.conta.conta.perfis : []
}

export const algumDe = (perfis: readonly Perfil[], quem: readonly Perfil[]) => perfis.some((p) => quem.includes(p))
