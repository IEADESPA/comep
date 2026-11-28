// A carga inicial (decisão do presidente de 26/11/2026): o COMEP recomeça do zero. Até a data da configuração
// (inclusive; padrão 10/12/2026), quem se cadastra entra como associado anterior ao sistema (Art. 7º, a), sem a AGO.
// Depois dela, o "Cadastrar ministro" e a aprovação direta fecham, e vale o pedido com a AGO. O banco confere a mesma
// conta (supabase/migrations/20261126130500_carga_inicial.sql); a tela só mostra ou esconde.

/** Aberta até o dia do fim, inclusive (as datas no formato aaaa-mm-dd, do dia de Parauapebas). */
export function cargaInicialAberta(terminaEm: string | null | undefined, hoje: string): boolean {
  return Boolean(terminaEm) && hoje <= (terminaEm as string)
}

/** O pedido aprovado sem a data da assembleia: entrou pela carga inicial. */
export function aprovadoNaCargaInicial(pedido: { situacao: string; assembleia_data: string | null }): boolean {
  return pedido.situacao === 'aprovado' && !pedido.assembleia_data
}
