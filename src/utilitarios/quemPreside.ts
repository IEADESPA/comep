// Quem preside a igreja? (#160): o que o Início e a ficha da igreja dizem da dúvida do mesmo jeito.
import type { DocumentoIgreja, DuvidaQuemPreside, MembroDiretoriaIgreja } from '../dados/igrejas'
import { ehCargoDePresidente, ehParcial, type Faixa } from './diretoria'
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
 * (interno.conferir_quem_preside); aqui, só quando a ata traz quem tem o acesso como Presidente, ligado ao cadastro, com a posse
 * dele (a do cargo, não o começo da ata) igual ou mais nova que a da pergunta; e nunca para ele, que não confirma o próprio acesso. A
 * pergunta que nasceu de um cargo tirado (#244) se fecha com qualquer posse: ela pergunta pelo cargo que falta.
 */
export function avisoAoAceitarAAta(
  atas: Pick<DocumentoIgreja, 'id' | 'tipo' | 'recompoe_id' | 'situacao'>[],
  diretoria: Pick<MembroDiretoriaIgreja, 'documento_id' | 'cargo' | 'pessoa_id' | 'inicio'>[],
  duvida: Pick<DuvidaQuemPreside, 'posse' | 'quem_tem' | 'quem_tem_id' | 'cargo_tirado'> | null,
  eu: string | null,
  hoje: string,
): Faixa | null {
  if (!duvida || duvida.quem_tem_id === eu) return null
  const esperando = atas.filter((d) => d.tipo === 'ata_diretoria' && !ehParcial(d) && d.situacao === 'pendente').map((d) => d.id)
  const posses = diretoria
    .filter((g) => g.documento_id && esperando.includes(g.documento_id) && g.pessoa_id === duvida.quem_tem_id && ehCargoDePresidente(g.cargo))
    .flatMap((g) => (g.inicio && (duvida.cargo_tirado || g.inicio >= duvida.posse) ? [g.inicio] : []))
  if (posses.length === 0) return null
  const posse = posses.sort()[0]
  return {
    tipo: 'atencao',
    titulo: 'Aceitar esta ata pode fechar a pergunta “Quem preside a igreja?”',
    texto:
      `Ela traz ${duvida.quem_tem} como Presidente. Se não traz também outro presidente, a pergunta se fecha.` +
      (posse > hoje ? ` Isso só acontece no dia da posse, ${formatarData(posse)}, e só se até lá não chegar outra ata com dúvida.` : ''),
  }
}
