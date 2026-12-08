// A frase de cada mudança (rodada 36, desenho correcao-igreja-3, aprovado em 25/11/2026). Sem dependências de tela:
// também é testado em testes/unidade/historicoDosDados.test.ts.
//
//   * o "Quem mexeu nos meus dados" do ministro: "Pr. André Souza (preside a Igreja Vida Nova) mudou o seu título:
//     Presbítero → Evangelista"; "Ir. Rute Almeida (secretaria do COMEP) conferiu e corrigiu o seu CPF, com a CNH";
//     "Você mudou o seu telefone". Nunca o valor de um dado protegido: só o nome do dado;
//   * a tabela "Mudanças feitas pelas igrejas" da secretaria;
//   * a linha de cada ministro no painel de quem preside.
import type { CampoDaMudanca, ItemDoHistorico, MotivoSemAcesso, PapelNaIgreja } from '../dados/igrejaEdita'
import { COM_O_DOCUMENTO, type DocumentoDaProva } from './correcao.ts'
import { formatarData, formatarDataDeInstante } from './formatos.ts'

export type Frase = {
  /** em negrito, no começo: o nome de quem mexeu, ou "Você" */
  quem: string
  /** entre parênteses, depois do nome: "preside a Igreja Vida Nova", "secretaria do COMEP" */
  papel: string | null
  acao: string
  /** o antes (riscado) e o depois (em negrito), quando a mudança tem */
  antes: string | null
  depois: string | null
  /** uma linha a mais, embaixo (a mudança desfeita) */
  nota: string | null
}

const ACAO_DA_IGREJA: Record<CampoDaMudanca, string> = {
  titulo: 'mudou o seu título',
  suspensao: 'suspendeu o seu título',
  devolucao: 'devolveu o seu título',
  consagracao: 'mudou a data da sua consagração',
  funcao: 'mudou a sua função',
  desvinculo: 'informou que você saiu da igreja',
}

/** O dado, no meio da frase ("corrigiu o seu CPF"). */
const O_DADO: Record<string, string> = {
  nome: 'o seu nome',
  telefone: 'o seu telefone',
  email: 'o seu e-mail',
  cpf: 'o seu CPF',
  nome_mae: 'o nome da sua mãe',
  nome_pai: 'o nome do seu pai',
  titulo: 'o seu título',
  funcao: 'a sua função',
  igreja: 'a sua igreja',
  foto_caminho: 'a sua foto',
  data_nascimento: 'a sua data de nascimento',
  endereco: 'o seu endereço',
  bairro_id: 'o seu bairro',
  cep: 'o seu CEP',
  estado_civil: 'o seu estado civil',
}

/** As outras tabelas da auditoria que falam da pessoa. */
const A_TABELA: Record<string, string> = {
  associados: 'a sua associação',
  vinculos_igreja: 'a sua igreja',
  titulos_pessoa: 'o seu título',
  cobrancas: 'as suas mensalidades',
  informes_pagamento: 'o seu informe de pagamento',
  pedidos_correcao: 'um pedido de correção',
  pedidos_associacao: 'o seu pedido de associação',
  perfis_acesso: 'os seus acessos',
  // a seção "Avisos e aparições (opcional)" de Meu perfil › Privacidade (desde 07/12/2026)
  privacidade_escolhas: 'as suas escolhas de avisos e aparições',
}

const VERBO = { INSERT: 'registrou', UPDATE: 'mudou', DELETE: 'tirou' } as const

/** "o seu e-mail e o seu telefone" */
function lista(partes: readonly string[]): string {
  if (partes.length <= 1) return partes[0] ?? ''
  return `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}`
}

export function papelNaIgreja(como: PapelNaIgreja, igreja: string): string {
  return como === 'preside' ? `preside a ${igreja}` : `secretário da ${igreja}, com acesso`
}

export function fraseDoHistorico(item: ItemDoHistorico): Frase {
  const frase: Frase = { quem: item.quem ?? 'A secretaria do COMEP', papel: null, acao: '', antes: null, depois: null, nota: null }
  if (item.tipo === 'igreja') {
    return {
      ...frase,
      papel: papelNaIgreja(item.como, item.igreja),
      acao: ACAO_DA_IGREJA[item.campo],
      antes: item.antes,
      depois: item.depois,
      nota: item.desfeita ? `A secretaria do COMEP desfez esta mudança em ${formatarDataDeInstante(item.desfeita_em)}.` : null,
    }
  }
  if (item.tipo === 'correcao') {
    const dado = O_DADO[item.campo] ?? 'o seu cadastro'
    const documento = item.documento && item.documento in COM_O_DOCUMENTO ? COM_O_DOCUMENTO[item.documento as DocumentoDaProva] : null
    return {
      ...frase,
      papel: 'secretaria do COMEP',
      acao: documento ? `conferiu e corrigiu ${dado}, ${documento}` : `corrigiu ${dado}`,
    }
  }
  const quem = item.proprio ? 'Você' : item.quem
  if (item.tipo === 'cadastro') {
    const conhecidos = item.campos.filter((c) => c in O_DADO).map((c) => O_DADO[c])
    const dado = item.operacao === 'UPDATE' && conhecidos.length === item.campos.length && conhecidos.length > 0 ? lista(conhecidos) : 'o seu cadastro'
    return { ...frase, quem, acao: `${VERBO[item.operacao]} ${dado}` }
  }
  return { ...frase, quem, acao: `${VERBO[item.operacao]} ${A_TABELA[item.o_que] ?? 'os seus dados'}` }
}

/** O dia em Parauapebas (aaaa-mm-dd) de um instante. */
const diaEmParauapebas = (instante: string) => new Date(instante).toLocaleDateString('sv-SE', { timeZone: 'America/Belem' })

export type LinhaDoHistorico = { em: string; frase: Frase; vezes: number }

/**
 * As linhas da lista, do mais novo para o mais antigo: as frases iguais do mesmo dia (em Parauapebas) viram uma, com a
 * quantidade (o D-13: as 12 mensalidades registradas de uma vez eram 12 linhas iguais). A mudança feita pela igreja
 * nunca se junta: cada uma tem o seu antes e o seu depois.
 */
export function historicoParaMostrar(itens: readonly ItemDoHistorico[]): LinhaDoHistorico[] {
  const linhas = new Map<string, LinhaDoHistorico>()
  itens.forEach((item, i) => {
    const frase = fraseDoHistorico(item)
    const chave = item.tipo === 'igreja' ? `igreja\u0000${i}` : [diaEmParauapebas(item.em), JSON.stringify(frase)].join('\u0000')
    const linha = linhas.get(chave)
    if (linha) linha.vezes++
    else linhas.set(chave, { em: item.em, frase, vezes: 1 })
  })
  return [...linhas.values()]
}

// ---------- A tabela da secretaria ----------

const O_QUE_MUDOU: Record<CampoDaMudanca, string> = {
  titulo: 'Título',
  suspensao: 'Título',
  devolucao: 'Título',
  consagracao: 'Data da consagração',
  funcao: 'Função',
  desvinculo: 'Igreja',
}

export const oQueMudou = (campo: CampoDaMudanca): string => O_QUE_MUDOU[campo]

export const quemMudouNaTabela = (papel: PapelNaIgreja, cargo: string | null): string =>
  papel === 'preside' ? 'preside a igreja' : `${cargo ?? 'secretário da igreja'}, com acesso`

// ---------- O painel de quem preside ----------

/** "Presbítero · consagrado em 22/11/2026", "Evangelista · título suspenso", "você · preside a igreja". */
export function resumoDoMinistro(m: {
  titulo: string | null
  titulo_suspenso: boolean
  titulo_desde: string | null
  funcao: string | null
  ponto: string | null
  preside: boolean
  voce: boolean
}): string {
  if (m.preside) return m.voce ? 'você · preside a igreja' : 'preside a igreja'
  const titulo = m.titulo ?? 'sem título'
  const resto = m.titulo_suspenso
    ? 'título suspenso'
    : m.funcao
      ? [m.funcao, m.ponto].filter(Boolean).join(' · ')
      : m.titulo_desde
        ? `consagrado em ${formatarData(m.titulo_desde)}`
        : null
  return resto ? `${titulo} · ${resto}` : titulo
}

export const MOTIVO_SEM_ACESSO: Record<MotivoSemAcesso, string> = {
  nao_associado: 'não é ministro associado do COMEP',
  outra_igreja: 'é de outra igreja',
  em_atraso: 'está com a mensalidade em atraso',
  tem_acesso: 'já tem o acesso',
}
