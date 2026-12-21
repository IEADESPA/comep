// O script que liga os avisos no celular (scripts/ligar-avisos.mjs): as travas e o formato das chaves.
// Revisão da parte 14 (23/11/2026), achado 4: sem trava para a produção nem para rodar de novo.
import assert from 'node:assert/strict'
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
  const SUGESTAO = 'Try rerunning the command with --debug to troubleshoot the error.'

  it('só a primeira linha do erro: sem os avisos do npm, sem as cores do terminal e sem a sugestão do --debug', () => {
    const erro = [
      'npm warn config Unknown user config "foo".',
      'npm notice New minor version of npm available!',
      '',
      '\u001b[31mAccess token not provided. Supply an access token by running `supabase login`.\u001b[39m',
      '\u001b[90mdetalhe em cinza\u001b[39m',
      SUGESTAO,
    ].join('\r\n')
    assert.equal(resumoDoErro(erro, []), 'Access token not provided. Supply an access token by running `supabase login`.')
  })

  it('o que vem entre aspas duplas sai, fechadas ou não (o Postgres repete ali o texto enviado)', () => {
    assert.equal(
      resumoDoErro('failed to execute query: error: syntax error at or near "perform" (SQLSTATE 42601)\nLINE 7: perform', []),
      'failed to execute query: error: syntax error at or near "…" (SQLSTATE 42601)',
    )
    assert.equal(
      resumoDoErro(`failed to execute query: error: unterminated quoted string at or near "'abc\ndef');`, []),
      'failed to execute query: error: unterminated quoted string at or near "…"',
    )
  })

  it('o resumo não leva os segredos, inteiros ou em parte, nem fora das aspas', () => {
    const { privada, segredo } = gerarChaves()
    const resumo = resumoDoErro(`failed: VAPID_PRIVADA=${privada} x-comep-envio ${segredo.slice(0, 20)}`, [privada, segredo])
    assert.equal(resumo, 'failed: VAPID_PRIVADA=**** x-comep-envio ****')
  })

  it('a linha comprida é cortada em 200 letras; sem mensagem, um aviso no lugar', () => {
    const resumo = resumoDoErro(`failed: ${'x'.repeat(500)}`, [])
    assert.equal(resumo.length, 200)
    assert.ok(resumo.endsWith('…'))
    assert.equal(resumoDoErro('', []), 'O Supabase CLI falhou, sem mensagem.')
    assert.equal(resumoDoErro(`\n  \n${SUGESTAO}\n`, []), 'O Supabase CLI falhou, sem mensagem.')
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
