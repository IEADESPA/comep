// O texto do verso da credencial (issue #163): não fala mais da validade, que está na frente. A migração troca o texto
// padrão e o gravado; o gravado, só se ninguém o tiver mudado. Rodar: node --test testes/banco/credencial_verso.test.ts

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { aplicarMigracao, criarBanco } from './ambiente.ts'

const MIGRACAO = '20261223130000'
const ANTES =
  'Credencial pessoal e intransferível de associado do Conselho de Ministros Evangélicos de Parauapebas (COMEP), válida até o fim do mandato da diretoria. ' +
  'A situação atual — ativo e em dia com a contribuição — é conferida pelo QR Code.'
/** Aprovado pela coordenação em 22/12/2026, letra por letra. */
const APROVADO =
  'Credencial pessoal e intransferível de associado do Conselho de Ministros Evangélicos de Parauapebas (COMEP). ' +
  'A situação atual (se está ativo e em dia com a contribuição) é conferida pelo QR Code.'

const linha = async (db: PGlite) =>
  (await db.query<{ texto_verso: string; fim_mandato: string | null }>('select texto_verso, fim_mandato::text from public.config_credencial')).rows
const padrao = async (db: PGlite) =>
  (
    await db.query<{ texto: string }>(
      `select column_default as texto from information_schema.columns
        where table_schema = 'public' and table_name = 'config_credencial' and column_name = 'texto_verso'`,
    )
  ).rows[0].texto

describe('o texto do verso da credencial (#163)', () => {
  it('ninguém mudou o texto: o gravado e o padrão passam a ser o aprovado, e a data do mandato fica', async () => {
    const db = await criarBanco({ antesDe: MIGRACAO })
    await db.query("update public.config_credencial set fim_mandato = '2027-04-28'")
    assert.deepEqual(await linha(db), [{ texto_verso: ANTES, fim_mandato: '2027-04-28' }])
    await aplicarMigracao(db, MIGRACAO)
    assert.deepEqual(await linha(db), [{ texto_verso: APROVADO, fim_mandato: '2027-04-28' }])
    const { rows } = await db.query<{ texto: string }>(`select ${await padrao(db)} as texto`)
    assert.equal(rows[0].texto, APROVADO)
  })

  it('a secretaria já escreveu o dela: fica como está, mesmo quando muda uma letra só', async () => {
    const db = await criarBanco({ antesDe: MIGRACAO })
    const dela = ANTES.replace('pelo QR Code.', 'no QR Code.')
    await db.query('update public.config_credencial set texto_verso = $1', [dela])
    await aplicarMigracao(db, MIGRACAO)
    assert.deepEqual(await linha(db), [{ texto_verso: dela, fim_mandato: null }])
  })
})
