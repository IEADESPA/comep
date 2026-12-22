// As regras do scripts/ligar-avisos.mjs, separadas para o teste (testes/unidade/ligarAvisos.test.ts).
// Aqui não se grava nada nem se chama o Supabase.
import { generateKeyPairSync, randomBytes } from 'node:crypto'

/** O projeto da produção (o mesmo do docs/lancamento.md): os avisos de lá só se ligam no lançamento. */
export const REF_PRODUCAO = 'xwdnhdbpdpluotxjiawf'

/** As opções da linha de comando. */
export function lerArgumentos(argv) {
  const valor = (nome) => argv.find((a) => a.startsWith(`--${nome}=`))?.slice(nome.length + 3) ?? null
  const ref = valor('remote')
  return {
    ref,
    contato: valor('contato') ?? 'https://ieadespa.github.io/comep/',
    producao: ref === REF_PRODUCAO,
    lancamento: argv.includes('--e-o-lancamento'),
    trocar: argv.includes('--trocar-as-chaves'),
  }
}

/** O que impede de começar (a mensagem), ou null se pode seguir. */
export function conferirArgumentos(a) {
  if (!a.ref || !/^[a-z0-9]{20}$/.test(a.ref)) {
    return 'Diga o projeto: node scripts/ligar-avisos.mjs --remote=<ref do projeto> (20 letras e números).'
  }
  if (!/^(https:\/\/|mailto:)/.test(a.contato)) {
    return 'O contato é o endereço do site (https://...) ou um mailto:.'
  }
  if (a.producao && !a.lancamento) {
    return 'Este é o projeto da produção: a produção só no lançamento (docs/lancamento.md). No dia, rode com --e-o-lancamento.'
  }
  return null
}

/** O começo do nome da pasta temporária dos arquivos com os segredos (em os.tmpdir(), só da conta de quem roda). */
export const PREFIXO_DA_PASTA = 'comep-avisos-'

/** As pastas temporárias que uma rodada anterior deixou para trás (caiu no meio): o script apaga antes de começar. */
export function sobrasDeQueda(nomes) {
  return nomes.filter((nome) => nome.startsWith(PREFIXO_DA_PASTA) && nome.length > PREFIXO_DA_PASTA.length)
}

/** O menor pedaço de um segredo que sai do texto. */
const MENOR_PEDACO = 6

/** O texto com cada segredo, inteiro ou em parte (6 letras ou mais), trocado por ****. */
export function mascararSegredos(texto, segredos) {
  let t = String(texto)
  for (const s of segredos.filter(Boolean)) {
    // do maior pedaço para o menor: o segredo inteiro primeiro
    for (let tamanho = s.length; tamanho >= Math.min(MENOR_PEDACO, s.length); tamanho--) {
      for (let i = 0; i + tamanho <= s.length; i++) t = t.split(s.slice(i, i + tamanho)).join('****')
    }
  }
  return t
}

/** O maior resumo, em letras. */
const MAIOR_RESUMO = 200
/** Quando a API responde com erro: o começo que o CLI põe e, depois dos dois-pontos, a resposta da API (em JSON). */
const RESPOSTA_DA_API = /^(unexpected (?:[a-z]+ )*status \d{3}|unexpected error setting project secrets): (.*)$/is
/** As mensagens do próprio CLI que dizem o erro sem repetir nada do que foi enviado: só este pedaço vai para a tela. */
const MENSAGENS_DO_CLI = [
  /^Access token not provided\. Supply an access token by running `supabase login`/,
  /^Invalid access token format/,
]
/** A falta de rede, também dita pelo próprio CLI. */
const SEM_REDE = /^failed to [a-z ]+: (?:HttpClientError: )?Transport ?error\b/i

/** O erro que o CLI escreve com --output-format json ({ code, message }), ou null. */
function erroDoCli(saida) {
  for (const linha of saida.split(/\r?\n/)) {
    const lido = lerJson(linha)
    if (lido?._tag === 'Error' && typeof lido.error?.message === 'string') return lido.error
  }
  return null
}

function lerJson(texto) {
  try {
    return JSON.parse(texto)
  } catch {
    return null
  }
}

/**
 * A primeira linha da mensagem da API, sem o SQL: o Postgres repete o texto enviado entre aspas, na "LINE n:" e no
 * "CONTEXT:". Com as aspas sem par, sai tudo dali até o fim.
 */
function semSql(mensagem) {
  return mensagem
    .trim()
    .split(/[\r\n]/)[0]
    .replace(/\p{Cc}/gu, '')
    .replace(/\b(LINE \d+|CONTEXT):.*$/, '…')
    .replace(/"(?:[^"]*"[^"]*")*[^"]*$|".*"/, '"…"')
    .replace(/(?<![\p{L}\d])'.*$/u, "'…'")
    .replace(/\s+/g, ' ')
}

/**
 * O resumo do erro do Supabase CLI que vai para a tela (#211), a partir do que ele escreve com --output-format json.
 * Só saem os formatos conhecidos: a resposta da API (a primeira linha da mensagem dela), a falta de login e a falta de
 * rede. De qualquer outro erro, só o código dele. Sempre sem os segredos e com até 200 letras.
 */
export function resumoDoErro(saida, segredos) {
  const erro = erroDoCli(String(saida))
  if (!erro) {
    return 'o Supabase CLI parou sem dizer o erro no formato esperado. Confira se "npx supabase --version" funciona nesta pasta.'
  }
  const resumo = mascararSegredos(textoConhecido(erro), segredos)
  return resumo.length > MAIOR_RESUMO ? `${resumo.slice(0, MAIOR_RESUMO - 1)}…` : resumo
}

function textoConhecido({ code, message }) {
  const [, comeco, resposta] = RESPOSTA_DA_API.exec(message) ?? []
  if (comeco) {
    const daApi = lerJson(resposta)?.message
    const detalhe = typeof daApi === 'string' ? semSql(daApi) : ''
    return detalhe ? `${comeco}: ${detalhe}` : `${comeco} (a resposta veio sem detalhe)`
  }
  const semRede = SEM_REDE.exec(message)
  if (semRede) return `${semRede[0]} (sem conexão com o Supabase)`
  for (const conhecida of MENSAGENS_DO_CLI) {
    const achada = conhecida.exec(message)
    if (achada) return achada[0]
  }
  return `erro que este script não reconhece${/^[A-Za-z]{1,60}$/.test(code) ? ` (${code})` : ''}`
}

/** A lista dos Secrets (só os nomes e o resumo, nunca o valor) já tem as chaves do envio? */
export function jaLigado(listaDosSecrets) {
  return /\b(VAPID_PUBLICA|VAPID_PRIVADA|ENVIO_SEGREDO)\b/.test(listaDosSecrets)
}

/**
 * O par de chaves do envio (VAPID, curva P-256: a pública não comprimida, em base64url) e o segredo do cabeçalho
 * x-comep-envio (48 caracteres). Se algo sair com o tamanho errado, para antes de gravar.
 */
export function gerarChaves() {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  const pub = publicKey.export({ format: 'jwk' })
  const pri = privateKey.export({ format: 'jwk' })
  const bytes = (s) => Buffer.from(s, 'base64url')
  const publica = Buffer.concat([Buffer.from([4]), bytes(pub.x), bytes(pub.y)]).toString('base64url')
  const privada = pri.d
  const segredo = randomBytes(36).toString('base64url')
  if (bytes(publica).length !== 65 || bytes(privada).length !== 32 || segredo.length !== 48) {
    throw new Error('As chaves saíram com o tamanho errado: nada foi gravado.')
  }
  return { publica, privada, segredo }
}
