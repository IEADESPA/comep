// Os scripts de ligação (scripts/ligar-avisos.mjs e scripts/ligar-apagar-anexos.mjs) quando o Supabase CLI falha
// (#211): a saída mostra só o resumo do erro, na última linha, e os arquivos temporários são apagados.
// Roda os scripts de verdade com um Supabase CLI de mentira (um `npx` falso no começo do PATH, que não fala com
// nenhum projeto): o `secrets set` passa e o `db query` falha, repetindo o SQL recebido no erro.
import assert from 'node:assert/strict'
import { execSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { after, before, describe, it } from 'node:test'

const RAIZ = join(import.meta.dirname, '../..')
const TESTE = 'abcdefghij0123456789'
const WINDOWS = process.platform === 'win32'
const ERRO_DO_PASSO =
  'O passo "supabase db query" falhou: failed to execute query: error: syntax error at or near "…" (SQLSTATE 42601)'

const CLI_FALSO = `import { appendFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
const args = process.argv.slice(2)
const arquivo = (opcao) => readFileSync(args[args.indexOf(opcao) + 1].replace(/^"|"$/g, ''), 'utf8')
const passo = args.slice(1, 3).join(' ')
if (passo === '--version') console.log('cli-falso')
else if (passo === 'secrets list') console.log('NAME | DIGEST')
else if (passo === 'secrets set') appendFileSync(join(import.meta.dirname, 'vistos.env'), arquivo('--env-file'))
else if (passo === 'db query') {
  const sql = arquivo('--file')
  const pedaco = /create_secret\\('([^']+)'/.exec(sql)[1].slice(0, 20)
  process.stderr.write([
    'npm warn config Unknown user config "foo".',
    'failed to execute query: error: syntax error at or near "\\'' + pedaco + '" (SQLSTATE 42601)',
    "LINE 7:     perform vault.update_secret(v_id, '" + pedaco + '...',
    sql,
    'Try rerunning the command with --debug to troubleshoot the error.',
  ].join('\\n') + '\\n')
  process.exit(1)
} else process.exit(2)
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
  }
  // a trava do teste: o npx que os scripts vão achar é o falso (senão, nada roda)
  const versao = execSync(`${WINDOWS ? 'npx.cmd' : 'npx'} supabase --version`, { env: ambiente, encoding: 'utf8' })
  assert.equal(versao.trim(), 'cli-falso')
})

after(() => rmSync(pasta, { recursive: true, force: true }))

/** Roda o script com o CLI falso e devolve a saída e os segredos que o CLI recebeu. */
function rodarScript(script: string) {
  rmSync(join(falso, 'vistos.env'), { force: true })
  const r = spawnSync(process.execPath, [join(RAIZ, 'scripts', script), `--remote=${TESTE}`], {
    cwd: RAIZ,
    env: ambiente,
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

describe('os scripts de ligação quando o Supabase CLI falha (#211)', () => {
  it('ligar-avisos: a última linha é o resumo do erro, sem os segredos e sem a pilha do Node', () => {
    const r = rodarScript('ligar-avisos.mjs')
    assert.equal(r.status, 1, r.saida)
    assert.equal(r.segredos.ENVIO_SEGREDO?.length, 48, 'o CLI falso recebeu os Secrets')
    for (const nome of ['VAPID_PRIVADA', 'ENVIO_SEGREDO']) semPedaco(r.saida, r.segredos[nome] ?? '')
    assert.equal(r.ultima, ERRO_DO_PASSO)
    assert.match(r.stdout, /· arquivos temporários apagados/)
    assert.doesNotMatch(r.saida, /Pronto|\n\s+at /)
    assert.deepEqual(readdirSync(temporaria), [])
  })

  it('ligar-apagar-anexos: a última linha é o resumo do erro, sem o segredo e sem a pilha do Node', () => {
    const r = rodarScript('ligar-apagar-anexos.mjs')
    assert.equal(r.status, 1, r.saida)
    assert.equal(r.segredos.APAGAR_SEGREDO?.length, 48, 'o CLI falso recebeu o Secret')
    semPedaco(r.saida, r.segredos.APAGAR_SEGREDO ?? '')
    assert.equal(r.ultima, ERRO_DO_PASSO)
    assert.match(r.stdout, /· arquivos temporários apagados/)
    assert.doesNotMatch(r.saida, /Pronto|\n\s+at /)
    assert.deepEqual(readdirSync(temporaria), [])
  })
})
