// As contas e os textos das telas da igreja (Fase 5.5, partes 5 e 6), fora dos componentes: a situação em uma frase,
// o resumo de cada documento e as igrejas com a situação. A diretoria (o mandato com as duas datas, a diretoria em
// vigor com os cargos acrescentados e as eleições parciais, rodada 40) está em utilitarios/diretoria.ts, sem o banco,
// para os testes de unidade; daqui ela segue exportada para as telas.
import { listarIgrejas, type Igreja } from '../../dados/cadastros'
import { ok } from '../../dados/cliente'
import { NOME_DA_NATUREZA, NOME_DO_DOCUMENTO, situacaoDasIgrejas, type DocumentoIgreja, type SituacaoIgreja, type SituacaoNaLista } from '../../dados/igrejas'
import { ehParcial } from '../../utilitarios/diretoria'
import { formatarData } from '../../utilitarios/formatos'
import { fraseParaMandar, listaCurta, porqueSuspensa } from '../../utilitarios/regularizacao'

export {
  ANOS,
  ATALHOS_DE_ANOS,
  aoAceitarAParcial,
  avisoDoEstatutoAoConferir,
  cargosDaAtaPrincipal,
  cargosEmTexto,
  comoFicaAParcial,
  composicaoDaAta,
  contarAnos,
  datasDaLinha,
  diretoriaEmVigor,
  diretoriaInicial,
  documentosDoTipo,
  ehParcial,
  faixaDoMandato,
  faixaSemOCargo,
  faltaNaDiretoria,
  frasesDoAcesso,
  historicoDaDiretoria,
  linhaNaFila,
  membrosDaDiretoria,
  mudancasEsperando,
  mudarFim,
  mudarPosse,
  naOrdemDosCargos,
  ondeProcurarNaAta,
  pesoDoCargo,
  recolhidosNoCelular,
  textoDePartes,
  faixaDoAcrescimo,
  type Eleito,
  type EstadoDiretoria,
  type EventoDaDiretoria,
  type Faixa,
  type LinhaComoFica,
  type LinhaDiretoria,
  type LinhaNaFila,
  type OpcaoMinistro,
} from '../../utilitarios/diretoria'

export const nomeDoDocumento = (d: Pick<DocumentoIgreja, 'tipo' | 'descricao' | 'recompoe_id'>) =>
  ehParcial(d) ? 'Ata da eleição parcial' : d.tipo === 'outro' ? (d.descricao ?? NOME_DO_DOCUMENTO.outro) : NOME_DO_DOCUMENTO[d.tipo]

/** O que o documento diz: a natureza do Cartão CNPJ, o período do alvará, o mandato da ata. */
export function resumoDoDocumento(d: DocumentoIgreja): string {
  if (d.tipo === 'cartao_cnpj') return d.natureza ? NOME_DA_NATUREZA[d.natureza] : 'natureza não informada'
  if (d.tipo === 'alvara' && d.valido_ate) return `vale de ${formatarData(d.valido_de)} a ${formatarData(d.valido_ate)}`
  if (ehParcial(d)) return `eleição parcial · posse em ${formatarData(d.valido_de)}`
  if (d.tipo === 'ata_diretoria' && d.valido_ate) {
    return `mandato de ${formatarData(d.valido_de)} a ${formatarData(d.valido_ate)}${d.muda_natureza ? ' · muda a natureza' : ''}`
  }
  if (d.tipo === 'estatuto') return 'não vence'
  return d.descricao ?? ''
}

/**
 * A igreja suspensa, para o pastor: "suspensa desde 01/02/2027, porque o alvará venceu". O que nunca veio (faltava na
 * ativação) "não veio"; a data do vencimento não entra, porque com a tolerância do alvará ela não é a véspera da
 * suspensão (regras de 26/11/2026).
 */
export function fraseDaSuspensao(s: SituacaoIgreja): string {
  return `suspensa desde ${formatarData(s.suspensa_desde)}, porque ${porqueSuspensa(s)}`
}

/** A frase da situação, para a lista e o painel ("o alvará venceu · faltam 12 dias para mandar"). */
export function descreverSituacao(s: SituacaoIgreja, hoje: string): string {
  if (s.situacao === 'sem_registro') {
    const prazo = s.readequacao_ate ? ` · registrar até ${formatarData(s.readequacao_ate)}` : ''
    return `sem CNPJ, estatuto e ata: cadastro simples${prazo}`
  }
  if (s.situacao === 'em_analise') return 'a secretaria está conferindo o cadastro'
  if (s.situacao === 'suspensa') {
    const o = porqueSuspensa(s)
    if (s.perfil_bloqueado) return `${o} · perfil do presidente da igreja bloqueado`
    return `${o} · ${s.prazo_ate ? fraseParaMandar(hoje, s.prazo_ate) : 'acabou o prazo para mandar'}`
  }
  if (s.pendencias.length > 0) {
    const n = s.pendencias.length
    // pendencias_ate vazio: o novo chegou no prazo e espera a conferência
    const quando = s.pendencias_ate ? `até ${formatarData(s.pendencias_ate)}` : 'o novo espera a conferência'
    return `${n >= 2 ? 'faltam' : 'falta'} ${listaCurta(s.pendencias)} (${quando})`
  }
  if (s.natureza_prazo) return `associação privada · mudar até ${formatarData(s.natureza_prazo)}`
  if (s.alvara_ate) return `alvará até ${formatarData(s.alvara_ate)}`
  return 'documentos em dia'
}

export type LinhaIgreja = Igreja & { s: SituacaoNaLista | null }

/** As igrejas com a situação de cada uma (a situação vem do banco, calculada pela data). */
export async function carregarIgrejasComSituacao() {
  const [igrejas, situacoes] = await Promise.all([listarIgrejas(), situacaoDasIgrejas()])
  if (igrejas.erro !== null) return igrejas
  if (situacoes.erro !== null) return situacoes
  const porId = new Map(situacoes.dados.map((s) => [s.igreja_id, s]))
  return ok(igrejas.dados.map<LinhaIgreja>((i) => ({ ...i, s: porId.get(i.id) ?? null })))
}

export const PASSOS_IGREJA = ['Dados da igreja', 'Endereço e contato', 'Presidente e diretoria', 'Documentos', 'Revisar'] as const
