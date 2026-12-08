/**
 * O lançamento que a ficha do evento oferece para ligar (S4-02, 29/11/2026): só o que foi lançado no Caixa (origem
 * "avulso"), ainda sem evento, efetivado ou esperando a autorização. A contribuição, a transferência, o modelo
 * exclusivo, o patrimônio e a inscrição já têm a sua origem; o recusado e o cancelado não contam. O banco recusa o
 * resto do mesmo jeito (interno.ligar_lancamento_evento).
 */
export function podeLigarAoEvento(l: { evento_id: string | null; origem: string; situacao: string }): boolean {
  return l.evento_id === null && l.origem === 'avulso' && (l.situacao === 'efetivado' || l.situacao === 'aguardando_autorizacao')
}
