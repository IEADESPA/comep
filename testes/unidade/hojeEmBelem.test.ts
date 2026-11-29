// O dia de hoje é o de Parauapebas (America/Belem), também das 21h à meia-noite, quando o UTC já é amanhã.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { afterEach, describe, it, mock } from 'node:test'
import { hojeIso } from '../../src/utilitarios/formatos.ts'

describe('o dia de hoje em Parauapebas', () => {
  afterEach(() => mock.timers.reset())

  it('às 23h30 de Belém, hoje ainda é o dia de Belém (no UTC já é amanhã)', () => {
    mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-28T23:30:00-03:00') })
    assert.equal(new Date().toISOString().slice(0, 10), '2026-11-29')
    assert.equal(hojeIso(), '2026-11-28')
  })

  it('à meia-noite e meia de Belém, já é o dia seguinte', () => {
    mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-29T00:30:00-03:00') })
    assert.equal(hojeIso(), '2026-11-29')
  })

  it('Privacidade: o nome do arquivo baixado ("meus-dados-comep-AAAA-MM-DD.json") usa o dia de Belém', () => {
    const fonte = readFileSync(new URL('../../src/telas/privacidade/Privacidade.tsx', import.meta.url), 'utf8')
    assert.match(fonte, /link\.download = `meus-dados-comep-\$\{hojeIso\(\)\}\.json`/)
    assert.doesNotMatch(fonte, /toISOString\(\)\.slice\(0, 10\)/)
  })
})
