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

/** As linhas do erro que não são o erro: os avisos do npm e a sugestão do --debug do CLI. */
const NAO_E_O_ERRO = /^(npm (warn|notice)\b|Try rerunning the command)/i
/** O maior resumo, em letras. */
const MAIOR_RESUMO = 200

/**
 * O resumo do erro do Supabase CLI que vai para a tela (#211): só a primeira linha do erro, sem as cores do terminal,
 * sem o que vem entre aspas duplas (onde o Postgres repete o texto enviado), sem os segredos e com até 200 letras.
 */
export function resumoDoErro(texto, segredos) {
  const linha = String(texto)
    // eslint-disable-next-line no-control-regex -- de propósito: as cores do terminal começam pelo caractere ESC
    .replace(/\u001b\[[0-9;]*m/g, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l !== '' && !NAO_E_O_ERRO.test(l))
  if (!linha) return 'O Supabase CLI falhou, sem mensagem.'
  const resumo = mascararSegredos(linha.replace(/"[^"]*("|$)/g, '"…"'), segredos)
  return resumo.length > MAIOR_RESUMO ? `${resumo.slice(0, MAIOR_RESUMO - 1)}…` : resumo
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
