// Os scripts de ligação (scripts/ligar-avisos.mjs e scripts/ligar-apagar-anexos.mjs) quando o Supabase CLI falha
// (#211): a saída mostra só o resumo do erro, na última linha, e os arquivos temporários são apagados.
// Roda os scripts de verdade com um Supabase CLI de mentira (um `npx` falso no começo do PATH, que não fala com
// nenhum projeto) que repete as saídas gravadas do CLI 3.1.0 (apoio/saidas-supabase-cli.json), com os segredos que
// recebeu no lugar dos fictícios.
import assert from 'node:assert/strict'
import { execSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { after, before, describe, it } from 'node:test'

const RAIZ = join(import.meta.dirname, '../..')
const TESTE = 'abcdefghij0123456789'
const WINDOWS = process.platform === 'win32'
const SAIDAS = join(import.meta.dirname, 'apoio/saidas-supabase-cli.json')

// CLI_FALHA diz qual das saídas gravadas repetir ("permissao.query", por exemplo); os outros passos dão certo
const CLI_FALSO = `import { appendFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
const args = process.argv.slice(2)
const arquivo = (opcao) => readFileSync(args[args.indexOf(opcao) + 1].replace(/^"|"$/g, ''), 'utf8')
const passo = args.slice(1, 3).join(' ')
if (passo === '--version') {
  console.log('cli-falso')
  process.exit(0)
}
const fim = { 'secrets list': 'list', 'secrets set': 'set', 'db query': 'query' }[passo]
let segredo = ''
if (fim === 'set') {
  const env = arquivo('--env-file')
  appendFileSync(join(import.meta.dirname, 'vistos.env'), env)
  segredo = env.trim().split('=').at(-1)
}
if (fim === 'query') segredo = /create_secret\\('([^']+)'/.exec(arquivo('--file'))[1]
const saidas = JSON.parse(readFileSync(process.env.CLI_SAIDAS, 'utf8'))
const falha = process.env.CLI_FALHA
const emJson = args.join(' ').includes('--output-format json')
const nome = !falha.endsWith('.' + fim) ? 'certo.' + fim : emJson ? falha : 'permissao.query em texto'
const real = (t) =>
  t.replaceAll('SEGREDOFICTICIO0123456789abcdefghijklmnopqrstuvw', segredo).replaceAll('SEGREDOFICTICIO01234', segredo.slice(0, 20)).replaceAll('ficticio123', segredo)
process.stdout.write(real(saidas[nome].stdout))
process.stderr.write(real(saidas[nome].stderr))
process.exitCode = saidas[nome].saida
`

let pasta = ''
let falso = ''
let temporaria = ''
let ambiente: NodeJS.ProcessEnv = {}

before(() => {
  pasta = mkdtempSync(join(tmpdir(), 'comep-teste-cli-'))
  falso = join(pasta, 'cli')
  temporaria = join(pasta, 'tmp')
  mkdirSync(falso)
  mkdirSync(temporaria)
  writeFileSync(join(falso, 'cli-falso.mjs'), CLI_FALSO)
  writeFileSync(join(falso, 'npx.cmd'), '@node "%~dp0cli-falso.mjs" %*\r\n')
  writeFileSync(join(falso, 'npx'), '#!/bin/sh\nexec node "$(dirname "$0")/cli-falso.mjs" "$@"\n', { mode: 0o755 })
  const chave = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH'
  ambiente = {
    ...process.env,
    [chave]: `${falso}${delimiter}${process.env[chave] ?? ''}`,
    TEMP: temporaria,
    TMP: temporaria,
    TMPDIR: temporaria,
    CLI_SAIDAS: SAIDAS,
  }
  // a trava do teste: o npx que os scripts vão achar é o falso (senão, nada roda)
  const versao = execSync(`${WINDOWS ? 'npx.cmd' : 'npx'} supabase --version`, { env: ambiente, encoding: 'utf8' })
  assert.equal(versao.trim(), 'cli-falso')
})

after(() => rmSync(pasta, { recursive: true, force: true }))

/** Roda o script com o CLI falso, que falha como na saída gravada, e devolve a saída e os segredos que o CLI recebeu. */
function rodarScript(script: string, falha: string) {
  rmSync(join(falso, 'vistos.env'), { force: true })
  const r = spawnSync(process.execPath, [join(RAIZ, 'scripts', script), `--remote=${TESTE}`], {
    cwd: RAIZ,
    env: { ...ambiente, CLI_FALHA: falha },
    encoding: 'utf8',
  })
  const vistos = existsSync(join(falso, 'vistos.env')) ? readFileSync(join(falso, 'vistos.env'), 'utf8') : ''
  const segredos = Object.fromEntries(vistos.trim().split('\n').filter(Boolean).map((l) => l.split('=') as [string, string]))
  // os avisos do próprio Node (como o do shell no Windows) não são do script
  const linhas = r.stderr.split(/\r?\n/).filter((l) => l.trim() !== '' && !/^\((node:\d+|Use `node)/.test(l))
  return { status: r.status, saida: `${r.stdout}\n${r.stderr}`, stdout: r.stdout, ultima: linhas.at(-1), segredos }
}

/** Nenhum pedaço de 6 letras do segredo aparece no texto. */
function semPedaco(texto: string, segredo: string) {
  for (let i = 0; i + 6 <= segredo.length; i++) {
    assert.ok(!texto.includes(segredo.slice(i, i + 6)), `pedaço ${i} do segredo na saída:\n${texto}`)
  }
}

const SQL = 'O passo "supabase db query" falhou: unexpected status 400: Failed to run sql query: ERROR: '
const FALHAS = {
  'permissao.query': `${SQL}42501: permission denied for schema vault`,
  'sintaxe.query': `${SQL}42601: syntax error at or near "…"`,
  'cortado.query': `${SQL}42601: unterminated quoted string at or near "…"`,
  'secret400.set':
    'O passo "supabase secrets set" falhou: Unexpected error setting project secrets: Invalid secrets: [{"…"}]',
}

describe('os scripts de ligação quando o Supabase CLI falha (#211)', () => {
  for (const [script, nomes] of [
    ['ligar-avisos.mjs', ['VAPID_PRIVADA', 'ENVIO_SEGREDO']],
    ['ligar-apagar-anexos.mjs', ['APAGAR_SEGREDO']],
  ] as const) {
    for (const [falha, ultima] of Object.entries(FALHAS)) {
      it(`${script}, ${falha}: a última linha é o erro, sem os segredos, sem o SQL e sem a pilha do Node`, () => {
        const r = rodarScript(script, falha)
        assert.equal(r.status, 1, r.saida)
        for (const nome of nomes) {
          assert.ok((r.segredos[nome]?.length ?? 0) >= 43, `o CLI falso recebeu ${nome}`)
          semPedaco(r.saida, r.segredos[nome] ?? '')
        }
        assert.equal(r.ultima, ultima)
        assert.match(r.stdout, /· arquivos temporários apagados/)
        assert.doesNotMatch(r.saida, /Pronto|\n\s+at |create_secret/)
        assert.deepEqual(readdirSync(temporaria), [])
      })
    }
  }

  // a primeira chamada do ligar-avisos: é nela que caem a falta de login e a falta de rede
  const NA_LISTA = {
    '401.list': 'unexpected list secrets status 401: Unauthorized',
    'semlogin.list': 'Access token not provided. Supply an access token by running `supabase login`',
    'recusada.list': 'failed to list secrets: TransportError (sem conexão com o Supabase)',
  }
  for (const [falha, resumo] of Object.entries(NA_LISTA)) {
    it(`ligar-avisos.mjs, ${falha}: para na primeira chamada, com o erro na última linha e sem a pilha do Node`, () => {
      const r = rodarScript('ligar-avisos.mjs', falha)
      assert.equal(r.status, 1, r.saida)
      assert.equal(r.ultima, `O passo "supabase secrets list" falhou: ${resumo}`)
      assert.doesNotMatch(r.saida, /Pronto|\n\s+at |Node\.js v/)
      assert.deepEqual(r.segredos, {}, 'nada foi gravado')
      assert.deepEqual(readdirSync(temporaria), [])
    })
  }
})
