// O "Desde" do título ministerial no pedido em 3 passos (rodada 38, 13.9; decisão do coordenador de 28/11/2026): o
// candidato escreve só o ano, gravado como 01/01 daquele ano; a ficha mostra só o ano quando a data é 01/01.
// Rodar: npm test

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { anoDoDesde, desdeDoAno, erroDoAno, formatarDesde } from '../../src/utilitarios/desdeDoTitulo.ts'

describe('o "Desde" do título como ano', () => {
  it('o ano vira 01/01 daquele ano, e volta', () => {
    assert.equal(desdeDoAno('2016'), '2016-01-01')
    assert.equal(desdeDoAno(' 1998 '), '1998-01-01')
    assert.equal(desdeDoAno(''), '')
    assert.equal(anoDoDesde('2016-01-01'), '2016')
    assert.equal(anoDoDesde('2016-05-14'), '2016')
    assert.equal(anoDoDesde(null), '')
  })

  it('confere o ano: 4 números, nem antes de 1900 nem depois deste ano', () => {
    assert.equal(erroDoAno('2016', '2026-12-03'), null)
    assert.equal(erroDoAno('2026', '2026-12-03'), null)
    assert.equal(erroDoAno('', '2026-12-03'), null, 'o "Desde" é opcional')
    assert.match(erroDoAno('2027', '2026-12-03') ?? '', /não pode ser depois deste ano/)
    assert.match(erroDoAno('1899', '2026-12-03') ?? '', /ano com 4 números/)
    assert.match(erroDoAno('16', '2026-12-03') ?? '', /ano com 4 números/)
    assert.match(erroDoAno('20a6', '2026-12-03') ?? '', /ano com 4 números/)
  })

  it('a ficha mostra só o ano quando a data é 01/01; a data inteira, nos outros casos', () => {
    assert.equal(formatarDesde('2016-01-01'), '2016')
    assert.equal(formatarDesde('2016-05-14'), '14/05/2016')
    assert.equal(formatarDesde(null), '—')
  })
})
