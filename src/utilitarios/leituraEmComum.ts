/**
 * A mesma leitura para mais de um pedaço da tela: quem a pede enquanto ela está em curso espera a mesma resposta, e o banco
 * é consultado uma vez. Depois da resposta, quem pede de novo (o "Tentar de novo", a recarga) lê de novo.
 */
export function leituraEmComum<T>(ler: () => Promise<T>): () => Promise<T> {
  let emCurso: Promise<T> | null = null
  return () =>
    (emCurso ??= ler().finally(() => {
      emCurso = null
    }))
}
