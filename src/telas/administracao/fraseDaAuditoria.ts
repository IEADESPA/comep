// O registro da auditoria em português (#180): a frase de "O que fez" e o painel "O antes e o depois". As áreas, os campos e os
// códigos vêm de src/dados/nomesDaAuditoria.ts.
import type { RegistroAuditoria } from '../../dados/auditoria'
import { nomeDoExercicio } from '../../dados/financeiro'
import { formatarReais } from '../../dados/configuracoes'
import { ARQUIVOS, AREAS, CAMPOS, codigosDe, EM_REAIS, ligacaoDe, nomeDoCampo, UNIDADE, type Linha, type Modelo } from '../../dados/nomesDaAuditoria'
import { tamanhoParaLer } from '../../utilitarios/correcao'
import { diaIsoDeInstante, formatarCnpj, formatarData, numeroDoRegistro } from '../../utilitarios/formatos'
import { daIgreja, mesEAno } from '../../utilitarios/recibo'
import { telefoneFormatado } from '../../utilitarios/whatsapp'

export type Registro = Pick<RegistroAuditoria, 'tabela' | 'operacao' | 'dados_antes' | 'dados_depois'>
/** O nome de cada ligação (a pessoa, a igreja, o evento…), pelo id. Falta o de quem a conta não pode ver. */
export type Nomes = Record<string, string>

export type Campo = { campo: string; valor: string }
/** Um par do "O antes e o depois". `campo` é null quando o par é do registro inteiro (criou, arquivou). */
export type Par = { campo: string | null; antes: string | Campo[]; depois: string | Campo[] }

const SEM_NOME = 'Nome não disponível'
const VAZIO = 'Não preenchido'
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAIOR_NA_FRASE = 60

const emLista = new Intl.ListFormat('pt-BR', { type: 'conjunction' })
const maiuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1)
const nomeDoMes = (mes: number) => new Date(2026, mes - 1).toLocaleDateString('pt-BR', { month: 'long' })
const vazio = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)
const igual = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/** "18/11/2026, às 10:42", no fuso de Parauapebas. */
export function diaEHoraPorExtenso(instante: string): string {
  const hora = new Date(instante).toLocaleTimeString('pt-BR', { timeZone: 'America/Belem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  return `${formatarData(diaIsoDeInstante(instante))}, às ${hora}`
}

/** O rótulo do campo no painel: "o telefone" → "Telefone"; "a marca de jubilado" → "Jubilado". */
const rotulo = (nome: string) => maiuscula(nome.replace(/^(o|a|os|as) /, '').replace(/^marca de /, ''))

/**
 * Um valor como se escreve. `frase` é como ele entra no meio da frase; null quando não entra (o texto comprido, o arquivo, o
 * que fica protegido, o nome que a conta não vê).
 */
function ler(tabela: string, coluna: string, v: unknown, nomes: Nomes): { painel: string; frase: string | null } | null {
  if (vazio(v)) return null
  const igualNosDois = (texto: string) => ({ painel: texto, frase: texto })
  const soNoPainel = (texto: string) => ({ painel: texto, frase: null })

  if (typeof v === 'string' && v.startsWith('(protegido')) return soNoPainel('Protegido: não aparece aqui')
  if (ARQUIVOS.has(coluna)) return soNoPainel('Arquivo guardado')
  if (ligacaoDe(tabela, coluna)) return nomes[v as string] ? igualNosDois(nomes[v as string]) : soNoPainel(SEM_NOME)

  if (Array.isArray(v)) {
    const partes = v.map((item) => (coluna === 'meses_ago' ? nomeDoMes(Number(item)) : coluna === 'meses_do_anual' ? mesEAno(String(item)) : (codigosDe(tabela, coluna)?.[String(item)] ?? String(item))))
    return igualNosDois(emLista.format(partes))
  }
  if (typeof v === 'object') return soNoPainel('Conteúdo guardado')
  if (typeof v === 'boolean') return igualNosDois(v ? 'Sim' : 'Não')

  if (EM_REAIS.has(coluna)) return igualNosDois(formatarReais(v as number))
  if (coluna === 'exercicio') return igualNosDois(nomeDoExercicio(Number(v)))
  if (coluna === 'competencia' || coluna === 'mes') return igualNosDois(mesEAno(String(v)))
  if (coluna === 'numero_registro') return igualNosDois(numeroDoRegistro(Number(v)))
  if (coluna === 'tamanho') return igualNosDois(tamanhoParaLer(Number(v)))
  if (UNIDADE[coluna]) return igualNosDois(`${v} ${UNIDADE[coluna][Number(v) === 1 ? 0 : 1]}`)
  if (typeof v === 'number') return igualNosDois(String(v).replace('.', ','))

  const texto = String(v)
  const codigo = codigosDe(tabela, coluna)?.[texto]
  if (codigo) return igualNosDois(codigo)
  if (/^\d{4}-\d\d-\d\dT/.test(texto)) return igualNosDois(diaEHoraPorExtenso(texto))
  if (/^\d{4}-\d\d-\d\d$/.test(texto)) return igualNosDois(formatarData(texto))
  if (coluna === 'cnpj' || coluna === 'igreja_cnpj') return igualNosDois(formatarCnpj(texto))
  if (coluna === 'telefone' || coluna === 'whatsapp') return igualNosDois(telefoneFormatado(texto))
  if (ID.test(texto)) return soNoPainel(SEM_NOME)
  return { painel: texto, frase: texto.length <= MAIOR_NA_FRASE && !texto.includes('\n') ? `“${texto}”` : null }
}

/** O texto do modelo com os valores da linha; o trecho entre colchetes some quando falta um valor. */
function preencher(texto: string, tabela: string, linha: Linha, nomes: Nomes): string {
  const valor = (coluna: string, artigo: string | undefined) => {
    // no modelo, as aspas já estão escritas onde cabem, e o texto comprido entra inteiro
    const lido = ler(tabela, coluna, linha[coluna], nomes)
    if (!lido || lido.painel === SEM_NOME || lido.painel.startsWith('Protegido')) return null
    if (!artigo) return lido.painel
    const da = daIgreja(lido.painel)
    return artigo === 'da:' ? `${da} ${lido.painel}` : da === 'de' ? lido.painel : `${da.slice(1)} ${lido.painel}`
  }
  const LACUNA = /\{(da:|a:)?(\w+)\}/g
  return texto
    .replace(/\[([^\]]*)\]/g, (_, trecho: string) => ([...trecho.matchAll(LACUNA)].some((l) => valor(l[2], l[1]) === null) ? '' : trecho))
    .replace(LACUNA, (_, artigo: string | undefined, coluna: string) => valor(coluna, artigo) ?? '')
}

/** Põe o registro no lugar do {} do modelo, com a contração: "d{}" → "da mensalidade…", "n{}" → "no pedido…". */
const comACoisa = (modelo: string, coisa: string) =>
  modelo.replace(/(\b[dn])?\{\}/g, (_, preposicao: string | undefined) => (!preposicao ? coisa : coisa.startsWith('um') ? `${preposicao === 'd' ? 'de' : 'em'} ${coisa}` : preposicao + coisa))

/** As colunas que mudaram (ou, sem o antes, as preenchidas), na ordem do dicionário. */
function colunas(r: Registro): { tudo: string[]; visiveis: string[] } {
  const antes = r.dados_antes ?? {}
  const depois = r.dados_depois ?? {}
  const tudo = [...new Set([...Object.keys(antes), ...Object.keys(depois)])].filter((c) => !igual(antes[c], depois[c]))
  const ordem = Object.keys(CAMPOS)
  const lugar = (c: string) => ordem.indexOf(c) + (c.endsWith('_id') ? -ordem.length : 0) // a quem e a que se refere, primeiro
  return { tudo, visiveis: tudo.filter((c) => nomeDoCampo(r.tabela, c) !== null).sort((a, b) => lugar(a) - lugar(b)) }
}

/** O motivo que entrou agora (o de dar um perfil, o de tirar, o da recusa): aparece inteiro, à parte das mudanças. */
const motivoNovo = (r: Registro, c: string) => c.startsWith('motivo') && vazio(r.dados_antes?.[c]) && typeof r.dados_depois?.[c] === 'string' && !codigosDe(r.tabela, c)

/** "Financeiro", "Configurações": o módulo em que aconteceu. */
export const ondeFoi = (tabela: string): string => AREAS[tabela]?.onde ?? 'Sistema'

/** "Mudou o prazo do pedido de assembleia de 30 para 45 dias", "Deu o perfil Secretaria a Lucas Moraes". */
export function fraseDoRegistro(r: Registro, nomes: Nomes): string {
  const area = AREAS[r.tabela] ?? { coisa: 'um registro' }
  const antes = r.dados_antes ?? {}
  const depois = r.dados_depois ?? {}
  const linha = r.dados_depois ?? antes
  const modelo = (m: Modelo) => (typeof m === 'string' ? m : m(linha))
  // o que a pessoa escreveu só entra no fim, e nunca é lido como modelo
  const frase = (m: Modelo) => preencher(comACoisa(modelo(m), modelo(area.coisa)), r.tabela, linha, nomes)

  if (r.operacao === 'DELETE') return frase('Apagou {}')
  if (r.operacao === 'INSERT' && area.criar) return frase(area.criar)

  const { tudo, visiveis } = colunas(r)
  const mudancas = Object.entries(area.quando ?? {})
  const propria = mudancas.find(([regra]) => {
    const [coluna, valor] = regra.split('=')
    if (!tudo.includes(coluna)) return false
    if (valor === undefined) return !vazio(depois[coluna])
    return valor === '' ? vazio(depois[coluna]) && !vazio(antes[coluna]) : String(depois[coluna]) === valor
  })
  const arquivou = r.operacao === 'UPDATE' && tudo.includes('arquivado_em') && !propria?.[0].startsWith('arquivado_em')
  if (arquivou && vazio(antes.arquivado_em) !== vazio(depois.arquivado_em)) return frase(depois.arquivado_em ? 'Arquivou {}' : 'Desarquivou {}')
  if (propria) return frase(propria[1])
  if (r.operacao === 'INSERT') return frase('Registrou {}')

  const semMotivo = visiveis.filter((c) => !motivoNovo(r, c))
  const campos = semMotivo.length > 0 ? semMotivo : visiveis
  if (campos.length === 0) return frase('Atualizou {}')
  const nome = (c: string) => nomeDoCampo(r.tabela, c)!
  const deQuem = 'unica' in area && area.unica ? '' : ' d{}'
  if (campos.length > 1) {
    const ditos = campos.length > 4 ? [...campos.slice(0, 3).map(nome), `mais ${campos.length - 3} dados`] : campos.map(nome)
    return frase(`Mudou ${emLista.format(ditos)}${deQuem}`)
  }

  const [c] = campos
  const marca = nome(c).match(/^a marca de (.+)$/)?.[1]
  if (marca) return frase(`${depois[c] ? 'Marcou' : 'Desmarcou'} “${marca}”${deQuem && ' n{}'}`)
  const a = ler(r.tabela, c, antes[c], nomes)
  const b = ler(r.tabela, c, depois[c], nomes)
  if (!b) return frase(`Tirou ${nome(c)}${deQuem}`)
  if (!a) return frase(`Preencheu ${nome(c)}${deQuem}`) + (b.frase ? `: ${b.frase}` : '')
  if (a.frase === null || b.frase === null) return frase(`Mudou ${nome(c)}${deQuem}`)
  const unidade = UNIDADE[c] && ` ${UNIDADE[c][1]}`
  const de = unidade && a.frase.endsWith(unidade) && b.frase.endsWith(unidade) ? a.frase.slice(0, -unidade.length) : a.frase
  return `${frase(`Mudou ${nome(c)}${deQuem}`)} de ${de} para ${b.frase}`
}

/** O painel: um par para cada mudança, e os motivos que a pessoa escreveu. */
export function antesEDepois(r: Registro, nomes: Nomes): { pares: Par[]; motivos: Campo[] } {
  const antes = r.dados_antes ?? {}
  const depois = r.dados_depois ?? {}
  const { tudo, visiveis } = colunas(r)
  const motivos = visiveis.filter((c) => motivoNovo(r, c))
  const campos = visiveis.filter((c) => !motivos.includes(c))
  const nome = (c: string) => rotulo(nomeDoCampo(r.tabela, c)!)
  // o "não" de um campo que nasceu assim não diz nada
  const lista = (dados: Linha): Campo[] => campos.filter((c) => !vazio(dados[c]) && dados[c] !== false).map((c) => ({ campo: nome(c), valor: ler(r.tabela, c, dados[c], nomes)!.painel }))

  const pares: Par[] = []
  if (r.operacao === 'INSERT') pares.push({ campo: null, antes: 'Ainda não existia.', depois: lista(depois) })
  else if (r.operacao === 'DELETE') pares.push({ campo: null, antes: lista(antes), depois: 'Não existe mais.' })
  else {
    if (tudo.includes('arquivado_em') && vazio(antes.arquivado_em) !== vazio(depois.arquivado_em)) {
      pares.push({ campo: null, antes: antes.arquivado_em ? 'Arquivado' : 'Em uso', depois: depois.arquivado_em ? 'Arquivado' : 'Em uso' })
    }
    for (const c of campos) {
      const a = ler(r.tabela, c, antes[c], nomes)?.painel ?? VAZIO
      const b = ler(r.tabela, c, depois[c], nomes)?.painel ?? VAZIO
      const oQue = a !== b ? null : ARQUIVOS.has(c) ? 'O arquivo' : typeof depois[c] === 'object' ? 'O conteúdo' : null
      pares.push(oQue ? { campo: nome(c), antes: `${oQue} anterior`, depois: `${oQue} novo` } : { campo: nome(c), antes: a, depois: b })
    }
  }
  return { pares, motivos: motivos.map((c) => ({ campo: nome(c), valor: ler(r.tabela, c, depois[c], nomes)!.painel })) }
}
