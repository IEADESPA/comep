// A diretoria da igreja nas telas (rodada 40, aprovada em 08/12/2026; issues #125 e #126), sem o banco: o mandato com as
// duas datas e os atalhos (9.29, opção 2), o aviso do estatuto, a diretoria em vigor com os cargos acrescentados e as
// eleições parciais, o que espera a secretaria, o histórico e o "como a diretoria vai ficar". As regras valem no banco
// (interno.diretoria_que_vale, acrescentar_cargos e a eleição parcial); aqui é o que a tela mostra antes e depois.
import type { AcessoNaParcial, CargoParaTirar, CargoTirado, DocumentoIgreja, MembroDiretoriaIgreja, MembroNovo } from '../dados/igrejas'
import type { Carga } from './carga.ts'
import { diaIsoDeInstante, formatarData, formatarDataDeInstante, hojeIso } from './formatos.ts'
import { fimDoMandato, somarDias } from './regularizacao.ts'

export type OpcaoMinistro = { pessoa_id: string; nome: string; numero?: number | null }

export type LinhaDiretoria = { cargo: string; pessoa_id: string; nome: string; personalizado: boolean; posse: string; fim: string }
/**
 * O mandato da ata: a posse e o fim, sempre os dois (9.29, opção 2). `anos` é o atalho aceso: com ele, mudar a posse
 * leva o fim junto; com o fim digitado, ele apaga (null) e a posse não mexe mais no fim.
 */
export type EstadoDiretoria = { posse: string; fim: string; anos: number | null; mesmo: boolean; linhas: LinhaDiretoria[] }

const CARGOS_SUGERIDOS = ['Presidente', 'Vice-presidente', 'Secretário(a)', 'Tesoureiro(a)']
/** Os atalhos que aparecem ("Ou conte os anos"); "mais" abre a lista de 1 a 15. */
export const ATALHOS_DE_ANOS = [3, 4, 5] as const
export const ANOS = Array.from({ length: 15 }, (_, i) => i + 1)
const ANOS_PADRAO = 4

const textoDeAnos = (n: number) => (n === 1 ? '1 ano' : `${n} anos`)
/** "1 parte", "3 partes": os arquivos de uma ata. */
export const textoDePartes = (n: number) => (n === 1 ? '1 parte' : `${n} partes`)
const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** A diretoria para começar: a que está valendo (com os nomes) ou os cargos de sempre. */
export function diretoriaInicial(
  atual: Pick<MembroDiretoriaIgreja, 'cargo' | 'pessoa_id' | 'nome'>[],
  presidente?: OpcaoMinistro | null,
): EstadoDiretoria {
  const vazia = { personalizado: false, posse: '', fim: '' }
  const linhas: LinhaDiretoria[] =
    atual.length > 0
      ? atual.map((m) => ({ cargo: m.cargo, pessoa_id: m.pessoa_id ?? '', nome: m.pessoa_id ? '' : m.nome, ...vazia }))
      : CARGOS_SUGERIDOS.map((cargo, i) => ({ cargo, pessoa_id: i === 0 && presidente ? presidente.pessoa_id : '', nome: '', ...vazia }))
  return { posse: '', fim: '', anos: ANOS_PADRAO, mesmo: true, linhas }
}

/** Quantos anos inteiros o mandato tem (o fim é a posse mais N anos, menos um dia), ou null. */
export function anosExatos(posse: string, fim: string): number | null {
  if (!posse || !fim) return null
  for (let n = 1; n <= 20; n++) if (fimDoMandato(posse, n) === fim) return n
  return null
}

export function mudarPosse(e: EstadoDiretoria, posse: string): EstadoDiretoria {
  return { ...e, posse, fim: e.anos && posse ? fimDoMandato(posse, e.anos) : e.fim }
}

export function contarAnos(e: EstadoDiretoria, anos: number): EstadoDiretoria {
  return { ...e, anos, fim: e.posse ? fimDoMandato(e.posse, anos) : e.fim }
}

export function mudarFim(e: EstadoDiretoria, fim: string): EstadoDiretoria {
  return { ...e, fim, anos: anosExatos(e.posse, fim) }
}

export function datasDaLinha(e: EstadoDiretoria, l: LinhaDiretoria): { inicio: string; fim: string } {
  const proprio = !e.mesmo || l.personalizado
  return proprio ? { inicio: l.posse || e.posse, fim: l.fim || e.fim } : { inicio: e.posse, fim: e.fim }
}

/** Os cargos prontos para o banco (só os preenchidos). */
export function membrosDaDiretoria(e: EstadoDiretoria): MembroNovo[] {
  return e.linhas
    .filter((l) => l.cargo.trim() && (l.pessoa_id || l.nome.trim()))
    .map((l) => ({ cargo: l.cargo.trim(), pessoa_id: l.pessoa_id || null, nome: l.pessoa_id ? undefined : l.nome.trim(), ...datasDaLinha(e, l) }))
}

/** O que falta para a diretoria poder ir (null: pode ir). */
export function faltaNaDiretoria(e: EstadoDiretoria): string | null {
  const membros = membrosDaDiretoria(e)
  if (membros.length === 0) return 'Informe pelo menos um cargo, com quem o ocupa.'
  if (membros.some((m) => !m.inicio)) return 'Informe a data da posse (a data da ata).'
  if (membros.some((m) => !m.fim)) return 'Informe o fim do mandato (a data da ata).'
  if (membros.some((m) => m.fim <= m.inicio)) return 'O fim do mandato vem depois da posse.'
  if (e.linhas.some((l) => l.cargo.trim() && !l.pessoa_id && l.nome.trim() && l.nome.trim().length < 5)) {
    return 'Escreva o nome completo de quem ocupa cada cargo.'
  }
  return null
}

/** "4 anos", "5 anos e 9 meses", "11 meses": o tempo do mandato, da posse ao último dia. */
export function duracaoEmTexto(inicio: string, fim: string): string {
  const [a1, m1, d1] = inicio.split('-').map(Number)
  const [a2, m2, d2] = somarDias(fim, 1).split('-').map(Number)
  const meses = (a2 - a1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0)
  const anos = Math.floor(meses / 12)
  const resto = meses % 12
  const partes = [anos > 0 ? textoDeAnos(anos) : '', resto > 0 ? (resto === 1 ? '1 mês' : `${resto} meses`) : ''].filter(Boolean)
  return partes.length > 0 ? partes.join(' e ') : 'menos de um mês'
}

export type Faixa = { tipo: 'ok' | 'atencao'; titulo: string; texto: string }
type CargoComDatas = { cargo: string; inicio: string; fim: string }

/** O primeiro cargo (com as duas datas) que passa do mandato máximo do estatuto da igreja, se houver o limite. */
function passaDoEstatuto(membros: CargoComDatas[], maxAnos: number | null): CargoComDatas | undefined {
  if (!maxAnos) return undefined
  return membros.find((m) => m.inicio && m.fim && m.fim > fimDoMandato(m.inicio, maxAnos))
}
const tituloDoEstatuto = (maxAnos: number) => `Passa ${maxAnos === 1 ? 'de 1 ano' : `dos ${maxAnos} anos`} do estatuto`

/**
 * A faixa embaixo da diretoria: até quando ela vale (o MENOR mandato) ou, se algum cargo passa do mandato do estatuto da
 * igreja, o aviso (que não barra: a secretaria vê o aviso ao conferir, avisoDoEstatutoAoConferir).
 */
export function faixaDoMandato(membros: CargoComDatas[], maxAnos: number | null): Faixa | null {
  if (membros.length === 0 || membros.some((m) => !m.inicio || !m.fim)) return null
  const ate = membros.reduce((menor, m) => (m.fim < menor ? m.fim : menor), membros[0].fim)
  const de = membros.reduce((menor, m) => (m.inicio < menor ? m.inicio : menor), membros[0].inicio)
  const passa = passaDoEstatuto(membros, maxAnos)
  if (passa && maxAnos) {
    return {
      tipo: 'atencao',
      titulo: tituloDoEstatuto(maxAnos),
      texto: `De ${formatarData(passa.inicio)} a ${formatarData(passa.fim)} são ${duracaoEmTexto(passa.inicio, passa.fim)}. Confira a ata: se estiver certo, mande assim; a secretaria vê este aviso ao conferir.`,
    }
  }
  const titulo = `A diretoria vale até ${formatarData(ate)}`
  if (membros.every((m) => m.fim === membros[0].fim)) {
    return { tipo: 'ok', titulo, texto: `Todos os cargos de ${formatarData(de)} a ${formatarData(ate)}, como está na ata.` }
  }
  const menor = membros.find((m) => m.fim === ate) as CargoComDatas
  const como = menor.inicio > de ? 'entrou depois, até' : 'vai só até'
  return { tipo: 'atencao', titulo, texto: `${menor.cargo} ${como} ${formatarData(ate)}. É o menor mandato, então é ele que vale.` }
}

/**
 * O mesmo aviso do estatuto para a secretaria, ao conferir (a ata nova, o cargo acrescentado, a eleição parcial e a
 * igreja em análise; resposta 1 da rodada 40 e B1 do portão de 09/12/2026). Não barra: se a ata diz isso, ela aceita.
 */
export function avisoDoEstatutoAoConferir(
  cargos: { cargo: string; inicio: string | null; fim: string | null }[],
  maxAnos: number | null,
): Faixa | null {
  const membros = cargos.filter((m): m is CargoComDatas => !!m.inicio && !!m.fim)
  const passa = passaDoEstatuto(membros, maxAnos)
  if (!passa || !maxAnos) return null
  const iguais = membros.every((m) => m.inicio === passa.inicio && m.fim === passa.fim)
  const periodo = `de ${formatarData(passa.inicio)} a ${formatarData(passa.fim)} são ${duracaoEmTexto(passa.inicio, passa.fim)}`
  return {
    tipo: 'atencao',
    titulo: tituloDoEstatuto(maxAnos),
    texto: `${iguais ? maiuscula(periodo) : `${passa.cargo}: ${periodo}`}, e o estatuto desta igreja diz até ${textoDeAnos(maxAnos)}. Confira na ata: se ela diz isso mesmo, pode aceitar (o aviso não barra).`,
  }
}

/**
 * O limite do estatuto para a secretaria conferir a mudança da diretoria: o "Conferir e aceitar" espera o limite lido,
 * para o aviso aparecer antes de aceitar (B1 do portão). Se a leitura falhou, o botão fica desligado e a tela mostra o
 * erro com o "Tentar de novo" (N6 da reconferência de 09/12/2026), como as outras páginas de conferir.
 */
export function estatutoParaConferir(carga: Carga<number | null>): { pronto: boolean; maxAnos: number | null; erro: string | null } {
  if (carga.situacao === 'ok') return { pronto: true, maxAnos: carga.dados, erro: null }
  return { pronto: false, maxAnos: null, erro: carga.situacao === 'erro' ? carga.erro : null }
}

// ---------------------------------------------------------------------
// A diretoria em vigor, com os acrescentados e as eleições parciais
// ---------------------------------------------------------------------

type Doc = Pick<DocumentoIgreja, 'id' | 'tipo' | 'situacao' | 'valido_de' | 'valido_ate' | 'recompoe_id' | 'conferido_em' | 'criado_em'>
type Membro = MembroDiretoriaIgreja

/** A ata da eleição parcial (recompõe a ata principal da diretoria). */
export const ehParcial = (d: Pick<DocumentoIgreja, 'tipo' | 'recompoe_id'>) => d.tipo === 'ata_diretoria' && d.recompoe_id != null
const conferido = (m: Membro) => (m.conferencia ?? 'conferido') === 'conferido'
const pelaOrdem = (a: Membro, b: Membro) => (a.ordem ?? 0) - (b.ordem ?? 0)

/**
 * O cargo de presidente da igreja, como a ata escreve: "Presidente" (ou "Presidenta"), "Presidente da igreja" (e o
 * nome da igreja depois), "Pastor presidente", "Pr. presidente", "Pastor-presidente", "Diretor Presidente", "Presidente
 * da diretoria", "Presidente geral" (com ou sem acento, composto ou decomposto, e maiúsculas; o hífen e qualquer espaço,
 * também o que não quebra, contam como espaço). Não é o vice, o do conselho fiscal, o ex-presidente nem o presidente de
 * um grupo da igreja ("Presidente da associação de jovens"). A mesma regra do banco, passo a passo
 * (interno.cargo_de_presidente, que passa o acesso na eleição parcial): a ordem da tela e o acesso combinam (M7 do
 * portão, N1 a N3 da reconferência de 09/12/2026, N10 e N13 da #147).
 */
const CARGO_DE_PRESIDENTE =
  /^((pastora?|pra?\.?|diretora?) )?president[ae]( geral| (da|de|desta) igreja( .+)?| da diretoria( executiva)?| da (associacao|instituicao))?$/
/** Os espaços (os do \s do JavaScript), escritos por extenso como no banco, que assim não depende do idioma do servidor. */
const ESPACOS = /[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+/g
export function ehCargoDePresidente(cargo: string): boolean {
  return CARGO_DE_PRESIDENTE.test(
    semAcento(cargo)
      .toLowerCase()
      .replace(/[-\u2010-\u2015]/g, ' ')
      .replace(ESPACOS, ' ')
      .trim(),
  )
}

/**
 * O que a conferência da eleição parcial faz com o acesso de presidente da igreja, dito antes de aceitar (N16 da
 * #147). Quem decide é o banco (interno.acesso_na_parcial, a mesma função da conferência); aqui, só as frases. Na dúvida
 * com a posse por vir, a pergunta "Quem preside a igreja?" só abre no dia dela, que o banco diz (#261): antes, não há o que marcar.
 */
export function frasesDoAcesso(acessos: AcessoNaParcial[]): string[] {
  return acessos.map((a) =>
    a.efeito === 'passa'
      ? `O acesso de presidente da igreja passa ${a.de ? `de ${a.de} ` : ''}para ${a.para}.`
      : a.efeito === 'sai'
        ? `${a.de} deixa o acesso de presidente da igreja, e a igreja fica sem esse acesso até ${a.para} se associar ao COMEP.`
        : a.posse_por_vir
          ? `O acesso de presidente da igreja continua com ${a.de}: pela ata, não dá para saber se quem preside a igreja vai mudar na posse, em ${formatarData(a.posse_por_vir)}. Se mudar, marque o novo presidente na ficha do ministro a partir desse dia.`
          : `O acesso de presidente da igreja continua com ${a.de}: pela ata, não dá para saber se quem preside a igreja mudou. Se mudou, marque o novo presidente na ficha do ministro.`,
  )
}

/** A posição do cargo na diretoria (como no desenho): presidente, vices, secretário, tesoureiro e os outros. */
export function pesoDoCargo(cargo: string): number {
  const c = semAcento(cargo).toLowerCase()
  if (c.includes('vice')) return 1
  if (ehCargoDePresidente(cargo)) return 0
  if (c.includes('secretari')) return 2
  if (c.includes('tesoureir')) return 3
  return 4
}
const pelaPosicao = (a: Membro, b: Membro) => pesoDoCargo(a.cargo) - pesoDoCargo(b.cargo)

/**
 * A lista da diretoria na ordem dos cargos (9.27): presidente, vices, secretário, tesoureiro e os outros na ordem da ata.
 * O cargo acrescentado depois fica no lugar dele (o 1º vice logo depois do presidente), não no fim. Devolve outra lista.
 */
export function naOrdemDosCargos<T extends { cargo: string; ordem: number | null }>(linhas: T[]): T[] {
  return [...linhas].sort((a, b) => pesoDoCargo(a.cargo) - pesoDoCargo(b.cargo) || (a.ordem ?? Infinity) - (b.ordem ?? Infinity))
}

/**
 * A eleição parcial no celular (9.28): os 2 primeiros cargos que continuam ficam à vista, e os outros que continuam se
 * recolhem num "+ N cargos que continuam"; o cargo marcado como eleito fica sempre à vista. Sobrando só 1, não recolhe
 * (o botão não pouparia nada). Recebe, na ordem da lista, se cada cargo continua; devolve os índices recolhidos.
 */
export function recolhidosNoCelular(continua: boolean[], mostrar = 2): number[] {
  const resto = continua.flatMap((c, i) => (c ? [i] : [])).slice(mostrar)
  return resto.length >= 2 ? resto : []
}

/** Os cargos da própria ata principal: os da eleição e os acrescentados já conferidos, mesmo os de quem já saiu. */
export const cargosDaAtaPrincipal = <M extends Membro>(ata: Pick<DocumentoIgreja, 'id'>, diretoria: M[]): M[] =>
  diretoria.filter((m) => m.documento_id === ata.id && (m.conferencia == null || m.conferencia === 'conferido'))

/**
 * A diretoria da ata no dia: os cargos dela (os acrescentados só depois de conferidos) e, no lugar de quem saiu, o eleito
 * da eleição parcial conferida, a partir da posse dele (até a véspera, quem sai continua). Os cargos que não existiam
 * entram no fim.
 */
export function composicaoDaAta<D extends Doc>(ata: D, documentos: D[], diretoria: Membro[], hoje = hojeIso()): Membro[] {
  const parciais = new Set(documentos.filter((d) => d.recompoe_id === ata.id && d.situacao === 'conferido').map((d) => d.id))
  const eleitos = diretoria.filter((m) => m.documento_id !== null && parciais.has(m.documento_id))
  const sucessor = (m: Membro) => eleitos.find((e) => e.substitui_id === m.id)
  const noDia = (m: Membro) => {
    let atual = m
    for (let s = sucessor(atual); s && (s.inicio ?? '') <= hoje; s = sucessor(atual)) atual = s
    return atual
  }
  const proprias = diretoria.filter((m) => m.documento_id === ata.id && conferido(m)).sort(pelaOrdem)
  const novos = eleitos
    .filter((e) => !e.substitui_id && (e.inicio ?? '') <= hoje)
    .sort((a, b) => (a.inicio ?? '').localeCompare(b.inicio ?? '') || pelaOrdem(a, b))
  // o eleito fica no lugar de quem ele substitui; a lista vai na ordem dos cargos (a ordem da ata desempata)
  return [...proprias, ...novos].map(noDia).sort(pelaPosicao)
}

/** A ata principal que vale hoje (conferida, com o período em curso), a próxima já conferida e a diretoria em vigor. */
export function diretoriaEmVigor<D extends Doc>(documentos: D[], diretoria: Membro[], hoje = hojeIso()) {
  const atas = documentos.filter((d) => d.tipo === 'ata_diretoria' && !ehParcial(d) && d.situacao === 'conferido' && d.valido_ate)
  const vigente = atas
    .filter((d) => (d.valido_de ?? '') <= hoje && (d.valido_ate ?? '') >= hoje)
    .sort((a, b) => (b.valido_de ?? '').localeCompare(a.valido_de ?? '') || (b.conferido_em ?? '').localeCompare(a.conferido_em ?? ''))[0]
  const proxima = atas.filter((d) => (d.valido_de ?? '') > hoje).sort((a, b) => (a.valido_de ?? '').localeCompare(b.valido_de ?? ''))[0]
  const daAta = (ata?: D) => (ata ? composicaoDaAta(ata, documentos, diretoria, hoje) : [])
  // sem ata com diretoria: a informada antes da Fase 5.5 (sem o mandato por cargo)
  const antiga = diretoria.filter((m) => m.documento_id === null)
  return { vigente, proxima, membros: vigente ? daAta(vigente) : antiga, daAta, antiga: !vigente && antiga.length > 0 }
}

/**
 * O documento de cada tipo: o que vale hoje, o seguinte já conferido (o antecipado), o que espera a conferência e o
 * recusado. A eleição parcial não é a "ata da diretoria" daqui (ela vive na Diretoria); só entra em `todos`, o histórico.
 */
export function documentosDoTipo<D extends Doc>(documentos: D[], tipo: DocumentoIgreja['tipo'], hoje = hojeIso()) {
  const doTipo = documentos.filter((d) => d.tipo === tipo).sort((a, b) => b.criado_em.localeCompare(a.criado_em))
  const principais = doTipo.filter((d) => !ehParcial(d))
  const esperando = principais.find((d) => d.situacao === 'pendente')
  const recusado = principais[0]?.situacao === 'recusado' ? principais[0] : undefined
  const conferidos = principais.filter((d) => d.situacao === 'conferido')
  if (tipo !== 'ata_diretoria' && tipo !== 'alvara') return { atual: conferidos[0], proximo: undefined, esperando, recusado, todos: doTipo }
  const comValidade = conferidos.filter((d) => d.valido_ate)
  const atual = comValidade
    .filter((d) => (d.valido_de ?? '') <= hoje && (d.valido_ate ?? '') >= hoje)
    .sort((a, b) => (b.valido_de ?? '').localeCompare(a.valido_de ?? ''))[0]
  const proximo = comValidade.filter((d) => (d.valido_de ?? '') > hoje).sort((a, b) => (a.valido_de ?? '').localeCompare(b.valido_de ?? ''))[0]
  return { atual, proximo, esperando, recusado, todos: doTipo }
}

/**
 * O que espera a secretaria na ata (os cargos acrescentados e as eleições parciais) e o que voltou dela: os cargos da
 * última recusa (se depois dela não veio outro) e a última eleição parcial recusada (se depois dela não veio outra).
 */
export function mudancasEsperando<D extends Doc & Pick<DocumentoIgreja, 'motivo_recusa'>>(ata: D, documentos: D[], diretoria: Membro[]) {
  const linhas = diretoria.filter((m) => m.documento_id === ata.id)
  const acrescentados = linhas.filter((m) => m.conferencia === 'pendente').sort(pelaOrdem)
  const recusas = linhas.filter((m) => m.conferencia === 'recusado' && m.conferido_em)
  const ultima = recusas.reduce<string | null>((max, m) => (!max || (m.conferido_em as string) > max ? (m.conferido_em as string) : max), null)
  const veioDepois = ultima !== null && linhas.some((m) => m.acrescentado_em && m.conferencia !== 'recusado' && m.acrescentado_em > ultima)
  const recusados = ultima && !veioDepois ? recusas.filter((m) => m.conferido_em === ultima).sort(pelaOrdem) : []
  const daAta = documentos.filter((d) => d.recompoe_id === ata.id).sort((a, b) => a.criado_em.localeCompare(b.criado_em))
  const parciais = daAta.filter((d) => d.situacao === 'pendente')
  const ultimaParcial = daAta.at(-1)
  return { acrescentados, recusados, parciais, parcialRecusada: ultimaParcial?.situacao === 'recusado' ? ultimaParcial : undefined }
}

const listaComE = (itens: string[]) => (itens.length <= 1 ? (itens[0] ?? '') : `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`)

/** Os cargos em texto, com os do mesmo nome juntos: "1º e 2º Vice-presidente"; "Presidente, Secretária e Tesoureiro". */
export function cargosEmTexto(cargos: string[]): string {
  const ordinal = /^(\d+[ºª])\s+(.+)$/
  const partes = cargos.map((c) => ordinal.exec(c.trim()))
  const resto = partes[0]?.[2]
  if (cargos.length > 1 && partes.every((p) => p !== null && p[2] === resto)) {
    return `${listaComE(partes.map((p) => (p as RegExpExecArray)[1]))} ${resto}`
  }
  return listaComE(cargos)
}

/** Onde a secretaria procura na ata os cargos acrescentados (9.30): "nos cargos de vice", como no desenho, ou os cargos. */
export function ondeProcurarNaAta(cargos: string[]): string {
  if (cargos.length > 0 && cargos.every((c) => semAcento(c).toLowerCase().includes('vice'))) return 'nos cargos de vice'
  return `nos cargos de ${cargosEmTexto(cargos).toLowerCase()}`
}

/** O que a fila "Para conferir" mostra de cada item (9.30): o tipo, o texto, quando veio e onde se confere. */
export type LinhaNaFila = { tipo: 'Cargo acrescentado' | 'Eleição parcial' | 'Ata nova' | 'Documento'; texto: string; enviadoEm: string; conferir: string }

type ItemDaFila = Pick<DocumentoIgreja, 'id' | 'igreja_id' | 'tipo' | 'descricao' | 'recompoe_id' | 'valido_de' | 'valido_ate' | 'criado_em'> & {
  acrescentados?: { cargo: string; acrescentado_em: string | null }[]
  cargos?: { cargo: string; ordem: number | null }[]
}

export function linhaNaFila(d: ItemDaFila, nomeDoDocumento: (d: ItemDaFila) => string = () => 'Documento'): LinhaNaFila {
  if (d.acrescentados && d.acrescentados.length > 0) {
    const n = d.acrescentados.length
    const quando = d.acrescentados.reduce((max, c) => ((c.acrescentado_em ?? '') > max ? (c.acrescentado_em ?? '') : max), '')
    return {
      tipo: 'Cargo acrescentado',
      texto: `${n === 1 ? '1 cargo' : `${n} cargos`} na ata de ${formatarData(d.valido_de)} (${cargosEmTexto(d.acrescentados.map((c) => c.cargo))})`,
      enviadoEm: quando || d.criado_em,
      conferir: `/igrejas/conferir/documentos/diretoria/${d.id}`,
    }
  }
  const cargos = [...(d.cargos ?? [])].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)).map((c) => c.cargo)
  if (ehParcial(d)) {
    return {
      tipo: 'Eleição parcial',
      texto: `${cargos.length > 0 ? `${cargosEmTexto(cargos)} · ` : ''}ata de ${formatarData(d.valido_de)}`,
      enviadoEm: d.criado_em,
      conferir: `/igrejas/conferir/documentos/diretoria/${d.id}`,
    }
  }
  if (d.tipo === 'ata_diretoria') {
    return { tipo: 'Ata nova', texto: `a diretoria toda · mandato até ${formatarData(d.valido_ate)}`, enviadoEm: d.criado_em, conferir: `/igrejas/${d.igreja_id}/diretoria` }
  }
  const texto = d.tipo === 'alvara' && d.valido_de ? `Alvará de ${d.valido_de.slice(0, 4)}` : nomeDoDocumento(d)
  return { tipo: 'Documento', texto, enviadoEm: d.criado_em, conferir: `/igrejas/${d.igreja_id}/documentos` }
}

export type EventoDaDiretoria = { tipo: 'ata' | 'acrescentados' | 'parcial' | 'tirado'; titulo: string; detalhe: string }

/**
 * O histórico da diretoria da ata: a eleição, os cargos acrescentados (conferidos), as eleições parciais (conferidas) e os
 * cargos tirados por engano (#244). O cargo tirado continua no que aconteceu antes: ele entrou com a ata, o acréscimo ou a parcial.
 */
export function historicoDaDiretoria<D extends Doc>(
  ata: D,
  documentos: D[],
  vivos: Membro[],
  tirados: Pick<CargoTirado, 'tirado_em' | 'devolvido_em' | 'linha'>[] = [],
): EventoDaDiretoria[] {
  const daAta = tirados.filter((t) => t.linha.documento_id === ata.id || documentos.some((d) => d.id === t.linha.documento_id && d.recompoe_id === ata.id))
  // o tirado duas vezes tem dois registros da mesma linha
  const foraDaLista = daAta.map((t) => t.linha).filter((l, i, todas) => !vivos.some((m) => m.id === l.id) && todas.findIndex((x) => x.id === l.id) === i)
  const diretoria = [...vivos, ...foraDaLista]
  const linhas = diretoria.filter((m) => m.documento_id === ata.id)
  const n = linhas.filter((m) => !m.acrescentado_em).length
  const eventos: (EventoDaDiretoria & { quando: string })[] = [
    {
      quando: ata.valido_de ?? '',
      tipo: 'ata',
      titulo: 'Ata da eleição · a diretoria toda',
      detalhe: `${formatarData(ata.valido_de)} · ${n} ${n === 1 ? 'cargo' : 'cargos'} · mandato até ${formatarData(ata.valido_ate)}`,
    },
  ]
  const porDia = new Map<string, Membro[]>()
  for (const m of linhas.filter((l) => l.acrescentado_em && l.conferencia === 'conferido').sort(pelaOrdem)) {
    const dia = diaIsoDeInstante(m.acrescentado_em as string)
    porDia.set(dia, [...(porDia.get(dia) ?? []), m])
  }
  for (const [dia, cargos] of porDia) {
    eventos.push({
      quando: dia,
      tipo: 'acrescentados',
      titulo: 'Cargos acrescentados à mesma ata',
      detalhe: `${formatarDataDeInstante(cargos[0].acrescentado_em)} · ${cargosEmTexto(cargos.map((c) => c.cargo))}`,
    })
  }
  for (const p of documentos.filter((d) => d.recompoe_id === ata.id && d.situacao === 'conferido')) {
    const eleitos = diretoria.filter((m) => m.documento_id === p.id).sort(pelaOrdem)
    const trocas = eleitos.map((e) => {
      const saiu = e.substitui_id ? diretoria.find((m) => m.id === e.substitui_id) : undefined
      return saiu ? `${saiu.nome} saiu, ${e.nome} entrou` : `${e.nome} entrou`
    })
    eventos.push({
      quando: p.valido_de ?? '',
      tipo: 'parcial',
      titulo: `Eleição parcial · ${cargosEmTexto(eleitos.map((e) => e.cargo))}`,
      detalhe: `${formatarData(p.valido_de)} · ${trocas.join('; ')}`,
    })
  }
  const mudancas = daAta.flatMap((t) => [
    { quando: t.tirado_em, titulo: 'Cargo tirado: lançado por engano', linha: t.linha },
    ...(t.devolvido_em ? [{ quando: t.devolvido_em, titulo: 'Cargo devolvido à diretoria', linha: t.linha }] : []),
  ])
  // na ordem do relógio: no mesmo dia, a retirada vem antes da devolução, e as duas depois do que já estava na ata
  for (const { quando, titulo, linha } of mudancas.sort((a, b) => a.quando.localeCompare(b.quando))) {
    eventos.push({ quando: diaIsoDeInstante(quando), tipo: 'tirado', titulo, detalhe: `${formatarDataDeInstante(quando)} · ${linha.cargo} (${linha.nome})` })
  }
  return eventos.sort((a, b) => a.quando.localeCompare(b.quando)).map(({ tipo, titulo, detalhe }) => ({ tipo, titulo, detalhe }))
}

// ---------------------------------------------------------------------
// A eleição parcial: como a diretoria vai ficar (9.28)
// ---------------------------------------------------------------------

export type Eleito = { substitui_id?: string; cargo: string; nome: string; inicio: string; fim: string }
export type LinhaComoFica = { cargo: string; nome: string; sai?: string; detalhe: string; eleito: boolean; novo?: boolean }

/**
 * A diretoria depois da eleição parcial: quem continua, quem sai (na véspera da posse do eleito) e quem entra, e até
 * quando ela vale. A conta é a do banco (recalcular_validade_da_ata): o menor fim entre os cargos da ata principal e os
 * eleitos que ficam; a parcial nunca estende a diretoria (pergunta 2: se o eleito termina antes, ela encurta).
 * `principal`: os cargos da própria ata (conferidos, mesmo os de quem já saiu); `vigor`: a diretoria de hoje.
 */
export function comoFicaAParcial(
  ata: Pick<DocumentoIgreja, 'id' | 'valido_ate'>,
  principal: Membro[],
  vigor: Membro[],
  eleitos: Eleito[],
): { linhas: LinhaComoFica[]; faixa: Faixa; validade: string } {
  const fimDaDiretoria = ata.valido_ate ?? ''
  const linhas: LinhaComoFica[] = vigor.map((m) => {
    const e = eleitos.find((x) => x.substitui_id === m.id)
    if (!e) return { cargo: m.cargo, nome: m.nome, detalhe: `continua · até ${formatarData(fimDaDiretoria)}`, eleito: false }
    return {
      cargo: e.cargo || m.cargo,
      nome: e.nome,
      sai: m.nome,
      detalhe: `${m.nome} até ${formatarData(somarDias(e.inicio, -1))} · ${e.nome} de ${formatarData(e.inicio)} a ${formatarData(e.fim)}`,
      eleito: true,
    }
  })
  for (const e of eleitos.filter((x) => !x.substitui_id)) {
    linhas.push({ cargo: e.cargo, nome: e.nome, detalhe: `cargo novo · de ${formatarData(e.inicio)} a ${formatarData(e.fim)}`, eleito: true, novo: true })
  }

  const saem = new Set(eleitos.map((e) => e.substitui_id).filter(Boolean))
  const fins = [
    ...principal.filter(conferido).map((m) => m.fim ?? ''),
    ...vigor.filter((m) => m.documento_id !== ata.id && !saem.has(m.id)).map((m) => m.fim ?? ''),
    ...eleitos.map((e) => e.fim),
  ].filter(Boolean)
  const validade = fins.length > 0 ? fins.reduce((a, b) => (b < a ? b : a)) : fimDaDiretoria
  if (validade < fimDaDiretoria) {
    const quem = eleitos.find((e) => e.fim === validade)
    return {
      linhas,
      validade,
      faixa: {
        tipo: 'atencao',
        titulo: `O ${quem?.cargo ?? 'cargo'} termina antes da diretoria`,
        texto: `A diretoria ia até ${formatarData(fimDaDiretoria)}. Com o cargo vago em ${formatarData(somarDias(validade, 1))}, ela passa a valer até ${formatarData(validade)} (vale o menor mandato). Confira na ata.`,
      },
    }
  }
  if (validade > fimDaDiretoria) {
    return {
      linhas,
      validade,
      faixa: { tipo: 'ok', titulo: `A diretoria passa a valer até ${formatarData(validade)}`, texto: 'O cargo que encurtava a diretoria foi substituído.' },
    }
  }
  return {
    linhas,
    validade,
    faixa: { tipo: 'ok', titulo: `A diretoria continua valendo até ${formatarData(fimDaDiretoria)}`, texto: 'A eleição parcial não muda a validade da diretoria.' },
  }
}

export type MudancaAoAceitar = { tipo: 'sai'; nome: string; ate: string } | { tipo: 'entra'; nome: string; posse: string | null }

/**
 * "Ao aceitar" a eleição parcial (9.30): quem sai deixa o cargo na véspera da posse do eleito DELE (cada eleito tem a
 * sua; sem ela, a da ata), como o banco grava; quem entra, entra já (posse até hoje) ou na posse (`posse`, a data
 * futura). m1 e m2 do portão de 09/12/2026.
 */
export function aoAceitarAParcial(
  eleitos: { nome: string; inicio: string | null; saiu?: string }[],
  posseDaAta: string,
  hoje = hojeIso(),
): MudancaAoAceitar[] {
  const posse = (e: { inicio: string | null }) => e.inicio || posseDaAta
  return [
    ...eleitos.flatMap((e) => (e.saiu ? [{ tipo: 'sai' as const, nome: e.saiu, ate: somarDias(posse(e), -1) }] : [])),
    ...eleitos.map((e) => ({ tipo: 'entra' as const, nome: e.nome, posse: posse(e) > hoje ? posse(e) : null })),
  ]
}

/**
 * Acrescentar cargo à mesma ata (9.27): a validade da diretoria não muda, a não ser que um cargo novo termine antes do
 * fim dela (vale o menor mandato). Sem cargo preenchido, nada a mostrar.
 */
export function faixaDoAcrescimo(ata: Pick<DocumentoIgreja, 'valido_de' | 'valido_ate'>, novos: CargoComDatas[]): Faixa | null {
  const prontos = novos.filter((n) => n.inicio && n.fim)
  if (prontos.length === 0 || !ata.valido_ate) return null
  const menor = prontos.reduce((a, b) => (b.fim < a.fim ? b : a))
  if (menor.fim < ata.valido_ate) {
    return {
      tipo: 'atencao',
      titulo: `A diretoria passa a valer até ${formatarData(menor.fim)}`,
      texto: `${menor.cargo} vai só até ${formatarData(menor.fim)}. É o menor mandato, então é ele que vale.`,
    }
  }
  const mesmo = prontos.every((n) => n.inicio === ata.valido_de && n.fim === ata.valido_ate)
  return {
    tipo: 'ok',
    titulo: `A diretoria continua valendo até ${formatarData(ata.valido_ate)}`,
    texto: mesmo ? 'Os cargos novos têm o mesmo mandato da ata. Nada de ata nova.' : 'Nada de ata nova: a diretoria continua com o mandato da ata.',
  }
}

/** Tirar o cargo lançado por engano (#244): até quando a diretoria passa a valer sem ele, pela conta do banco. */
export function faixaSemOCargo(ata: Pick<DocumentoIgreja, 'valido_ate'>, conta: Pick<CargoParaTirar, 'valido_ate' | 'fica_sem_presidente'>): Faixa {
  if (conta.fica_sem_presidente) {
    return { tipo: 'atencao', titulo: 'A diretoria fica sem Presidente', texto: 'Depois de tirar, acrescente o cargo certo à mesma ata.' }
  }
  const [hoje, depois] = [ata.valido_ate ?? '', conta.valido_ate]
  if (depois === hoje) return { tipo: 'ok', titulo: `A diretoria continua valendo até ${formatarData(hoje)}`, texto: 'Tirar este cargo não muda a validade da diretoria.' }
  return {
    tipo: depois > hoje ? 'ok' : 'atencao',
    titulo: `A diretoria passa a valer até ${formatarData(depois)}`,
    texto: depois > hoje ? `Hoje ela vale só até ${formatarData(hoje)}, por causa do cargo lançado por engano.` : 'Quem volta ao cargo tem o mandato menor, e vale o menor mandato.',
  }
}
