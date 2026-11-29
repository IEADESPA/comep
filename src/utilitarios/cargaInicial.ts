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

/**
 * O 23505 que sobra quando duas aprovações correm ao mesmo tempo (o banco confere tudo antes e explica com P0001): a
 * mensagem com a saída, ou null para seguir a mensagem de sempre.
 */
export function erroDaAprovacaoNaCarga(erro: { code?: string; message?: string }): string | null {
  if (erro.code !== '23505') return null
  const mensagem = erro.message ?? ''
  if (mensagem.includes('presidente')) {
    return 'A igreja já tem um pastor presidente no COMEP. Use "Tirar a marca de pastor presidente", no item "A igreja", e aprove de novo (se a presidência da igreja mudou, acerte na ficha do ministro depois).'
  }
  if (mensagem.includes('associados_pessoa_unico')) {
    return 'Esta pessoa já é associada do COMEP: não precisa aprovar de novo. Recuse este pedido, com o motivo "Já é associado".'
  }
  return null
}
