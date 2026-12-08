// Igrejas › Para conferir › Documentos (e o número do menu, que conta a mesma lista): os documentos que esperam a
// conferência, cada um com o nome da igreja e o cadastro dela (em análise ou não), lido pela ficha
// (fichas_das_igrejas; S1-02).
import type { CadastroIgreja } from '../dados/igrejas'

/** O que a fila lê da ficha de cada igreja. */
export type FichaNaFila = { id: string; cadastro: CadastroIgreja; arquivado_em: string | null }

type DocumentoComIgreja = { igreja_id: string; igreja: { nome: string } | null }

/**
 * Junta cada documento à ficha da igreja dele. O documento da igreja arquivada (a que a secretaria arquivou, ou o
 * cadastro recusado) não entra: ninguém mais confere nada dela (07/12/2026). Ele não é arquivado junto: se a igreja
 * voltar, o documento volta para a fila. Sem a ficha (a pessoa não vê aquela igreja), o documento fica com a igreja
 * vazia.
 */
export function filaDeDocumentos<D extends DocumentoComIgreja>(
  docs: D[],
  fichas: FichaNaFila[],
): (Omit<D, 'igreja'> & { igreja: { nome: string; cadastro: CadastroIgreja } | null })[] {
  const arquivadas = new Set(fichas.filter((f) => f.arquivado_em !== null).map((f) => f.id))
  const cadastro = new Map(fichas.map((f) => [f.id, f.cadastro]))
  return docs
    .filter((d) => !arquivadas.has(d.igreja_id))
    .map((d) => {
      const situacao = cadastro.get(d.igreja_id)
      return { ...d, igreja: d.igreja && situacao ? { nome: d.igreja.nome, cadastro: situacao } : null }
    })
}
