// O script que liga os avisos no celular (scripts/ligar-avisos.mjs): as travas e o formato das chaves.
// Revisão da parte 14 (23/11/2026), achado 4: sem trava para a produção nem para rodar de novo.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import {
  conferirArgumentos,
  gerarChaves,
  jaLigado,
  lerArgumentos,
  mascararSegredos,
  PREFIXO_DA_PASTA,
  REF_PRODUCAO,
  resumoDoErro,
  sobrasDeQueda,
} from '../../scripts/ligar-avisos-regras.mjs'

const TESTE = 'abcdefghij0123456789'

describe('ligar os avisos no celular: as travas', () => {
  it('sem o projeto, ou com um projeto mal escrito, não faz nada', () => {
    assert.match(conferirArgumentos(lerArgumentos([])) ?? '', /Diga o projeto/)
    assert.match(conferirArgumentos(lerArgumentos(['--remote=curto'])) ?? '', /Diga o projeto/)
    assert.match(conferirArgumentos(lerArgumentos([`--remote=${TESTE}`, '--contato=http://inseguro'])) ?? '', /contato/)
    assert.equal(conferirArgumentos(lerArgumentos([`--remote=${TESTE}`])), null)
  })

  it('a produção só com --e-o-lancamento (a confirmação digitada vem depois)', () => {
    const semAviso = lerArgumentos([`--remote=${REF_PRODUCAO}`])
    assert.equal(semAviso.producao, true)
    assert.match(conferirArgumentos(semAviso) ?? '', /produção só no lançamento/)
    const noLancamento = lerArgumentos([`--remote=${REF_PRODUCAO}`, '--e-o-lancamento'])
    assert.equal(conferirArgumentos(noLancamento), null)
    assert.equal(lerArgumentos([`--remote=${TESTE}`]).producao, false)
  })

  it('rodar de novo (os Secrets já existem) só com --trocar-as-chaves', () => {
    const lista = 'NAME            | DIGEST\nVAPID_PUBLICA   | 1a2b...\nENVIO_SEGREDO   | 3c4d...\n'
    assert.equal(jaLigado(lista), true)
    assert.equal(jaLigado('NAME | DIGEST\nOUTRO_SEGREDO | 9f9f\n'), false)
    assert.equal(lerArgumentos([`--remote=${TESTE}`]).trocar, false)
    assert.equal(lerArgumentos([`--remote=${TESTE}`, '--trocar-as-chaves']).trocar, true)
  })
})

describe('ligar os avisos no celular: os segredos não sobram nem aparecem (revisão da parte 14, achado 4)', () => {
  it('o erro do Supabase CLI vai para a tela sem a chave privada nem o segredo (o SQL do Vault tem o segredo)', () => {
    const { privada, segredo } = gerarChaves()
    const erro = `ERROR: syntax error at or near "perform"\nLINE 7: perform vault.update_secret(v_id, '${segredo}');\nVAPID_PRIVADA=${privada}`
    const limpo = mascararSegredos(erro, [privada, segredo, ''])
    assert.ok(!limpo.includes(segredo) && !limpo.includes(privada), limpo)
    assert.match(limpo, /update_secret\(v_id, '\*\*\*\*'\)/)
    assert.match(limpo, /VAPID_PRIVADA=\*\*\*\*/)
    assert.equal(mascararSegredos('nada de segredo aqui', [segredo]), 'nada de segredo aqui')
  })

  it('os segredos saem também em parte (6 letras ou mais), e o segredo curto sai inteiro', () => {
    const { privada, segredo } = gerarChaves()
    const texto = `a: ${segredo.slice(3, 23)} | b: ${privada.slice(-6)} | c: ${segredo.slice(0, 5)} | d: curto`
    assert.equal(mascararSegredos(texto, [privada, segredo]), `a: **** | b: **** | c: ${segredo.slice(0, 5)} | d: curto`)
    assert.equal(mascararSegredos('d: abc', ['abc']), 'd: ****')
  })

  it('as pastas que uma queda no meio deixou (com os arquivos dos segredos) são achadas para apagar', () => {
    assert.equal(PREFIXO_DA_PASTA, 'comep-avisos-')
    assert.deepEqual(sobrasDeQueda(['comep-avisos-a1B2c3', 'outra-pasta', 'comep-avisos-Zz9', 'comep-avisos', 'xcomep-avisos-1']), [
      'comep-avisos-a1B2c3',
      'comep-avisos-Zz9',
    ])
  })
})

describe('ligar os avisos no celular: o resumo do erro do Supabase CLI (#211)', () => {
  // As saídas do Supabase CLI 3.1.0 de verdade (com --output-format json) contra uma API falsa, com dados fictícios
  type Saida = { saida: number; stdout: string; stderr: string }
  const CLI = JSON.parse(readFileSync(new URL('./apoio/saidas-supabase-cli.json', import.meta.url), 'utf8')) as Record<string, Saida>
  const SEGREDO = 'SEGREDOFICTICIO0123456789abcdefghijklmnopqrstuvw'
  const resumo = (nome: string) => resumoDoErro(CLI[nome]?.stdout ?? assert.fail(nome), [SEGREDO, 'ficticio123'])
  /** A saída do CLI quando a API responde com esta mensagem. */
  const respostaDaApi = (message: unknown) =>
    JSON.stringify({ _tag: 'Error', error: { code: 'DbQueryUnexpectedStatusError', message: `unexpected status 400: ${JSON.stringify({ message })}` } })
  const PASSO = 'unexpected status 400: '

  const ESPERADOS = {
    'sintaxe.query': 'unexpected status 400: Failed to run sql query: ERROR: 42601: syntax error at or near "…"',
    'cortado.query': 'unexpected status 400: Failed to run sql query: ERROR: 42601: unterminated quoted string at or near "…"',
    'permissao.query': 'unexpected status 400: Failed to run sql query: ERROR: 42501: permission denied for schema vault',
    '401.query': 'unexpected status 401: Unauthorized',
    '401.set': 'Unexpected error setting project secrets: Unauthorized',
    '401.list': 'unexpected list secrets status 401: Unauthorized',
    'secret400.set': 'Unexpected error setting project secrets: Invalid secrets: [{"…"}]',
    '500.query': 'unexpected status 500 (a resposta veio sem detalhe)',
    'recusada.query': 'failed to execute query: HttpClientError: Transport error (sem conexão com o Supabase)',
    'recusada.set': 'failed to set secrets: TransportError (sem conexão com o Supabase)',
    'recusada.list': 'failed to list secrets: TransportError (sem conexão com o Supabase)',
    'semlogin.query': 'Access token not provided. Supply an access token by running `supabase login`',
    'semlogin.set': 'Access token not provided. Supply an access token by running `supabase login`',
    'semlogin.list': 'Access token not provided. Supply an access token by running `supabase login`',
    'tokenruim.list': 'Invalid access token format',
    'semarquivo.query': 'erro que este script não reconhece (DbQueryReadFileError)',
  }
  for (const [nome, esperado] of Object.entries(ESPERADOS)) {
    it(`a saída de verdade do CLI: ${nome}`, () => assert.equal(resumo(nome), esperado))
  }

  it('sem o JSON do erro (o npx que falhou, o CLI em texto, nada), uma mensagem genérica, sem repetir a saída', () => {
    const generica = 'o Supabase CLI parou sem dizer o erro no formato esperado. Confira se "npx supabase --version" funciona nesta pasta.'
    const emTexto = CLI['permissao.query em texto']
    for (const t of ['', '[]', 'null', '{"_tag":"Error"}', '{"_tag":"Error","error":{"message":7}}', `${emTexto?.stdout}${emTexto?.stderr}`]) {
      assert.equal(resumoDoErro(t, []), generica, t)
    }
  })

  it('acha o JSON do erro mesmo com outras linhas em volta', () => {
    assert.equal(resumoDoErro(`\r\n◇  Setting secrets...\r\n${CLI['401.set']?.stdout}\r\nfim`, []), resumo('401.set'))
  })

  it('o SQL não aparece: nem o que vem entre aspas (fechadas ou não), nem a linha do SQL, nem o contexto', () => {
    const casos = {
      'near "perform" and "x" at end': 'near "…" at end',
      'near "a" and "b perform x': 'near "…"',
      "near 'perform vault.x('a', 'b');' at end": "near '…'",
      "can't connect": "can't connect",
      'failed: LINE 8: perform vault.x()': 'failed: …',
      'failed CONTEXT: SQL statement x': 'failed …',
      '\n\nprimeira\rsegunda\nterceira': 'primeira',
    }
    for (const [mensagem, esperado] of Object.entries(casos)) {
      assert.equal(resumoDoErro(respostaDaApi(mensagem), []), PASSO + esperado)
    }
    const fora = JSON.stringify({ _tag: 'Error', error: { code: 'OutroErro', message: 'failed: perform vault.x()' } })
    assert.equal(resumoDoErro(fora, []), 'erro que este script não reconhece (OutroErro)')
    const codigoRuim = JSON.stringify({ _tag: 'Error', error: { code: 'perform vault.x()', message: 'x' } })
    assert.equal(resumoDoErro(codigoRuim, []), 'erro que este script não reconhece')
  })

  it('o resumo não leva os segredos, inteiros ou em parte, nem fora das aspas, nem o controle do terminal', () => {
    const { privada, segredo } = gerarChaves()
    const r = resumoDoErro(respostaDaApi(`a ${privada} b ${segredo.slice(0, 20)}\u001b[31m c`), [privada, segredo])
    assert.equal(r, `${PASSO}a **** b ****[31m c`)
  })

  it('a linha comprida é cortada em 200 letras; a resposta sem mensagem diz que não há detalhe', () => {
    const r = resumoDoErro(respostaDaApi('x'.repeat(500)), [])
    assert.equal(r.length, 200)
    assert.ok(r.endsWith('…'))
    for (const m of ['', '  \n ', 7, ['x']]) assert.equal(resumoDoErro(respostaDaApi(m), []), 'unexpected status 400 (a resposta veio sem detalhe)')
  })

  it('a lista dos Secrets do CLI em JSON diz se o projeto já tem as chaves', () => {
    assert.equal(jaLigado(CLI['ligado.list']?.stdout ?? ''), true)
    assert.equal(jaLigado(CLI['certo.list']?.stdout ?? ''), false)
  })
})

describe('ligar os avisos no celular: as chaves', () => {
  it('a pública tem 65 bytes (não comprimida, começa com 4), a privada 32 e o segredo 48 letras', () => {
    const { publica, privada, segredo } = gerarChaves()
    const bytes = (s: string) => Buffer.from(s, 'base64url')
    assert.equal(bytes(publica).length, 65)
    assert.equal(bytes(publica)[0], 4)
    assert.equal(bytes(privada).length, 32)
    assert.match(segredo, /^[A-Za-z0-9_-]{48}$/)
    // cada vez, chaves novas
    assert.notEqual(gerarChaves().segredo, segredo)
  })
})
