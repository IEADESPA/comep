// Os códigos do banco em português que mais de uma tela mostra e que não têm dicionário próprio: a Auditoria
// (nomesDaAuditoria.ts) e o "Baixar os meus dados" usam as mesmas palavras.

export const FINALIDADE_DO_CODIGO = { primeiro_acesso: 'Primeiro acesso', nova_senha: 'Nova senha' } as const
export const SITUACAO_DO_ITEM = { analise: 'Em análise', aprovado: 'Aprovado', recusado: 'Voltou para corrigir' } as const
export const SITUACAO_DO_CARGO = { pendente: 'Esperando a conferência', conferido: 'Conferido', recusado: 'Não aceito' } as const
export const SITUACAO_DA_CONTRIBUICAO = { aberta: 'Em aberto', paga: 'Paga', cancelada: 'Cancelada' } as const
export const COMO_FOI_CANCELADA = { manual: 'pela tesouraria', plano: 'pela troca do plano', jubilado: 'pela isenção do jubilado', isenta: 'porque o valor passou a R$ 0,00' } as const
export const SITUACAO_DO_PAGAMENTO = { pendente: 'Esperando a tesouraria', confirmado: 'Confirmado', recusado: 'Não confirmado', cancelado: 'Cancelado' } as const
export const SITUACAO_DA_JUSTIFICATIVA = { pendente: 'Esperando a resposta', aceita: 'Aceita', recusada: 'Recusada' } as const
export const SITUACAO_DO_PEDIDO_DE_AGE = {
  coletando: 'Colhendo assinaturas',
  atingido: 'Com as assinaturas que precisava',
  atendido: 'Atendido: a assembleia foi marcada',
  cancelado: 'Cancelado',
} as const
export const PLANO = { mensal: 'Mensal', anual: 'Anual', inscricao: 'Taxa de inscrição' } as const
