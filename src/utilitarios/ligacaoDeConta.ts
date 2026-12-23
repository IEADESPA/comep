// "Tenho um código" (#112, telas 13.13 a 13.17, aprovadas em 22/12/2026): os textos, as contagens, a linha do tempo e o campo
// do código. Sem banco: testado em testes/unidade/tenhoUmCodigo.test.ts.
import { juntarComE } from './configuracoes.ts'
import { formatarDataDeInstante, formatarDiaEHora, numeroDoRegistro } from './formatos.ts'
import type { PassoDoPedido } from './passosDoPedido.ts'

export type CampoDaLigacao = 'nome' | 'cpf' | 'nome_mae' | 'nome_pai' | 'telefone' | 'email'
export type Comparacao = Record<CampoDaLigacao, 'igual' | 'difere' | 'so_na_conta' | 'so_no_cadastro' | 'vazio'>

/** Uma ligação preparada pela secretaria (o código nunca volta a aparecer). */
export type LigacaoDaFicha = {
  id: string
  /** desfeita: já estava ligada e foi desfeita depois */
  estado: 'esperando' | 'ligada' | 'desistida' | 'vencida' | 'trocada' | 'desfeita'
  conta_id: string
  conta_email: string | null
  conta_criada_em: string
  preparada_em: string
  preparada_por: string | null
  conferidos: CampoDaLigacao[]
  em_maos: boolean
  /** a conta fez um pedido de associação */
  tem_pedido: boolean
  expira_em: string
  ligado_em: string | null
  encerrada_em: string | null
  encerrada_por: string | null
}

/** Na ordem da tela. */
export const CAMPOS_DA_LIGACAO: readonly { campo: CampoDaLigacao; nome: string; oNome: string }[] = [
  { campo: 'nome', nome: 'Nome', oNome: 'o nome' },
  { campo: 'cpf', nome: 'CPF', oNome: 'o CPF' },
  { campo: 'nome_mae', nome: 'Nome da mãe', oNome: 'o nome da mãe' },
  { campo: 'nome_pai', nome: 'Nome do pai', oNome: 'o nome do pai' },
  { campo: 'telefone', nome: 'Telefone', oNome: 'o telefone' },
  { campo: 'email', nome: 'E-mail', oNome: 'o e-mail' },
]

const semPar = (d: Comparacao, campo: CampoDaLigacao) => d[campo] !== 'igual' && d[campo] !== 'difere'
const quantos = (n: number, um: string, varios: string) => (n === 0 ? null : `${n} ${n === 1 ? um : varios}`)

/** "2 iguais", "2 diferentes" e "2 sem comparação" (null: nenhum). */
export function contagens(d: Comparacao) {
  const campos = CAMPOS_DA_LIGACAO.map((c) => c.campo)
  return {
    iguais: quantos(campos.filter((c) => d[c] === 'igual').length, 'igual', 'iguais'),
    diferentes: quantos(campos.filter((c) => d[c] === 'difere').length, 'diferente', 'diferentes'),
    semComparacao: quantos(campos.filter((c) => semPar(d, c)).length, 'sem comparação', 'sem comparação'),
  }
}

/** O que não deu para conferir: "o CPF, os nomes da mãe e do pai, o telefone e o e-mail"; sem os artigos, "CPF e e-mail". */
export function semConferir(d: Comparacao, comArtigo: boolean): string {
  const pais = semPar(d, 'nome_mae') && semPar(d, 'nome_pai')
  const partes = CAMPOS_DA_LIGACAO.filter((c) => semPar(d, c.campo)).flatMap((c) => {
    if (pais && c.campo === 'nome_mae') return comArtigo ? 'os nomes da mãe e do pai' : 'nomes da mãe e do pai'
    if (pais && c.campo === 'nome_pai') return []
    return comArtigo ? c.oNome : c.oNome.replace('o ', '')
  })
  return juntarComE(partes)
}

/** A mensagem que a secretaria manda para o telefone da ficha. */
export function mensagemDoCodigo(codigo: string, expiraEm: string): string {
  return `COMEP: o seu código é ${codigo}. Vale até ${formatarDataDeInstante(expiraEm)}. Entre no sistema com o e-mail e a senha que você já criou, toque em "Tenho um código" e cole o código. Não passe este código a ninguém.`
}

// o que só quem já tem vida no COMEP tem
const DE_ASSOCIADO = ['perfis_acesso', 'mandatos', 'cobrancas', 'credenciais']

/** Por que a conta não pode ser ligada agora, e o que fazer (os motivos vêm do banco: a ficha primeiro, e depois a conta). */
export function motivosQueImpedem(motivos: readonly string[], numero: number | null, mesmoNome: boolean): { icone: 'relogio' | 'alerta' | 'texto'; forte: string; texto: string }[] {
  const ditos: ReturnType<typeof motivosQueImpedem> = []
  if (motivos.includes('ficha_desligado')) {
    ditos.push({ icone: 'alerta', forte: 'Esta ficha é de quem foi desligado do COMEP.', texto: 'Uma conta já aberta no site não se liga a ela: para voltar, a pessoa faz um pedido de associação, e a assembleia decide. O pedido que já estiver em análise continua.' })
  }
  if (motivos.includes('ficha_falecido')) ditos.push({ icone: 'alerta', forte: 'Esta ficha é de um associado falecido.', texto: 'Nenhuma conta se liga a ela. Confira se abriu a ficha certa.' })
  // o motivo é a ficha: o que a conta tem não muda nada
  if (ditos.length > 0) return ditos
  if (motivos.includes('associados')) {
    const quem = `Já é de outro associado${numero === null ? '' : ` (nº ${numeroDoRegistro(numero)})`}`
    ditos.push(mesmoNome ? { icone: 'alerta', forte: `${quem},`, texto: 'com o mesmo nome.' } : { icone: 'alerta', forte: `${quem}.`, texto: '' })
  }
  if (motivos.includes('pedido_na_assembleia')) {
    ditos.push({ icone: 'relogio', forte: 'O pedido de associação está na pauta da assembleia.', texto: 'Espere a decisão e volte aqui.' })
  }
  if (motivos.includes('pedido_de_correcao_sem_resposta')) ditos.push({ icone: 'texto', forte: 'Há um pedido de correção sem resposta.', texto: 'Responda primeiro e volte aqui.' })
  if (motivos.includes('pedido_do_titular_sem_resposta')) ditos.push({ icone: 'texto', forte: 'Há um pedido de privacidade sem resposta.', texto: 'Responda primeiro e volte aqui.' })
  if (motivos.includes('evento_inscricoes')) ditos.push({ icone: 'relogio', forte: 'A conta tem uma inscrição em evento.', texto: 'Combine com a pessoa, cancele a inscrição em Eventos e volte aqui. Depois, ela se inscreve de novo, se ainda houver prazo.' })
  if (motivos.includes('emprestimos')) ditos.push({ icone: 'alerta', forte: 'A conta tem um pedido de empréstimo.', texto: 'Avise a coordenação do sistema.' })
  if (motivos.includes('pedidos_age')) ditos.push({ icone: 'alerta', forte: 'A conta tem um pedido de assembleia.', texto: 'Avise a coordenação do sistema.' })
  if (ditos.length === 0) {
    ditos.push({
      icone: 'alerta',
      forte: 'Esta conta não pode ser ligada.',
      texto: motivos.some((m) => DE_ASSOCIADO.includes(m)) ? 'Ela já tem cargo, perfil, cobrança ou credencial no COMEP.' : 'Ela já tem outros registros no COMEP. Avise a coordenação do sistema.',
    })
  }
  return ditos
}

function oQueConferiu(l: LigacaoDaFicha, nome: string): string {
  const campos = CAMPOS_DA_LIGACAO.filter((c) => l.conferidos.includes(c.campo)).map((c) => c.oNome)
  const conferiu = campos.length === 0 ? '' : `conferiu ${juntarComE(campos)}, que ${campos.length === 1 ? 'era diferente' : 'eram diferentes'}, e `
  return `${conferiu}confirmou com ${nome}${l.em_maos ? '; entregou o código em mãos' : ''}`
}

/** A linha do tempo da ficha, da mais antiga para a mais nova (`ligacoes` vem do banco com a mais nova primeiro). */
export function linhaDoTempo(ligacoes: readonly LigacaoDaFicha[], nome: string, podeGerarOutro = true): PassoDoPedido[] {
  const contas = new Set<string>()
  return [...ligacoes].reverse().flatMap((l) => {
    const passos: PassoDoPedido[] = []
    const feito = (titulo: string, detalhe: string) => void passos.push({ titulo, detalhe, estado: 'feito' })
    if (!contas.has(l.conta_id)) feito(`${formatarDataDeInstante(l.conta_criada_em)} · ${nome} abriu a conta no site`, l.conta_email ?? 'sem e-mail')
    contas.add(l.conta_id)
    feito(`${formatarDiaEHora(l.preparada_em)} · ${l.preparada_por ?? 'A secretaria'} ligou a conta e gerou o código`, oQueConferiu(l, nome))
    if (l.ligado_em) feito(`${formatarDiaEHora(l.ligado_em)} · ${nome} digitou o código`, 'a conta passou para esta ficha, e o cadastro dela foi arquivado')
    const fim = l.encerrada_em ? `${formatarDiaEHora(l.encerrada_em)} · ` : ''
    if (l.estado === 'desistida') feito(`${fim}${l.encerrada_por ?? 'A secretaria'} desistiu desta ligação`, 'o código parou de valer, e nada mudou na ficha nem na conta')
    if (l.estado === 'vencida') feito(`${fim}O código venceu`, `${nome} não digitou a tempo, e nada mudou na ficha nem na conta`)
    if (l.estado === 'trocada') feito(`${fim}O código foi cancelado`, 'saiu outro no lugar dele, ou a pessoa passou a dirigir')
    if (l.estado === 'desfeita') feito(`${fim}A ligação foi desfeita`, 'a conta deixou de abrir esta ficha')
    if (l.estado === 'esperando') {
      passos.push({ titulo: `Falta ${nome} digitar o código`, detalhe: `vale até ${formatarDataDeInstante(l.expira_em)}${podeGerarOutro ? '; depois disso, gere outro' : ''}`, estado: 'agora' })
    }
    return passos
  })
}

const TAMANHO_DO_CODIGO = 12
const NA_MENSAGEM = /(?<![a-z0-9])[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}(?![a-z0-9])/i

/** O código que há no texto (a mensagem inteira, ou o que a pessoa vai digitando), em maiúsculas e sem os traços. */
export function lerCodigo(texto: string): string {
  return (NA_MENSAGEM.exec(texto)?.[0] ?? texto).replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, TAMANHO_DO_CODIGO)
}

export const codigoCompleto = (codigo: string) => codigo.length === TAMANHO_DO_CODIGO

/** O texto copiado traz um código: o da mensagem, ou só ele. */
export const temCodigo = (texto: string) => NA_MENSAGEM.test(texto) || texto.replace(/[^a-z0-9]/gi, '').length === TAMANHO_DO_CODIGO

/** "K7PM2QXR9TWH" → "K7PM-2QXR-9TWH", também pela metade. */
export const comTracos = (codigo: string) => codigo.match(/.{1,4}/g)?.join('-') ?? ''
