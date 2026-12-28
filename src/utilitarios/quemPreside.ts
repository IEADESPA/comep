// Quem preside a igreja? (#160): o que o Início e a ficha da igreja dizem da dúvida do mesmo jeito.
import type { DocumentoIgreja, DuvidaQuemPreside } from '../dados/igrejas'
import { ehParcial, type Faixa } from './diretoria'
import { formatarData } from './formatos'
import { daIgreja } from './recibo'

/** O nome da igreja com o artigo: "a Igreja Missão…", "o Ministério…" ou só o nome (o mesmo da auditoria). */
export function igrejaComArtigo(nome: string): string {
  const da = daIgreja(nome)
  return da === 'de' ? nome : `${da.slice(1)} ${nome}`
}

/** Passou do prazo de acertar (no dia do prazo, ainda não). As datas são aaaa-mm-dd. */
export const emAtraso = (prazo: string, hoje: string) => prazo < hoje

/**
 * Antes de aceitar a ata da diretoria toda, com a pergunta aberta: o aviso de que ela pode se fechar (#254). Quem decide é o banco
 * (interno.conferir_quem_preside); aqui, só quando ela pode mesmo: não na posse mais antiga que a da pergunta nem para quem tem o
 * acesso, que não confirma o próprio.
 */
export function avisoAoAceitarAAta(
  atas: Pick<DocumentoIgreja, 'tipo' | 'recompoe_id' | 'situacao' | 'valido_de'>[],
  duvida: Pick<DuvidaQuemPreside, 'posse' | 'quem_tem' | 'quem_tem_id'> | null,
  eu: string | null,
  hoje: string,
): Faixa | null {
  if (!duvida || duvida.quem_tem_id === eu) return null
  const posse = atas.find((d) => d.tipo === 'ata_diretoria' && !ehParcial(d) && d.situacao === 'pendente' && (d.valido_de ?? '') >= duvida.posse)?.valido_de
  if (!posse) return null
  return {
    tipo: 'atencao',
    titulo: 'Aceitar esta ata pode fechar a pergunta “Quem preside a igreja?”',
    texto:
      `Ela se fecha se a ata traz ${duvida.quem_tem} como Presidente, escolhido na lista de ministros, e nenhum outro presidente.` +
      (posse > hoje ? ` Isso só acontece no dia da posse, ${formatarData(posse)}.` : ''),
  }
}
