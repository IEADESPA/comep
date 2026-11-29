// O ministro "em regularização" (a regra de 27/11/2026; o mínimo das telas, correção do portão de 28/11/2026): o selo
// e o texto na ficha, na lista de Ministros e no Meu perfil, com o prazo e a igreja que ele escreveu. Rodar: npm test
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { igrejaNaLista, prazoDoSelo, regularizacaoNaFicha, regularizacaoNoPerfil } from '../../src/utilitarios/ministroEmRegularizacao.ts'

const noPrazo = { igreja_informada: 'Igreja Missão Rio Verde', prazo: '2027-04-28', prazo_vencido: false }
const vencido = { ...noPrazo, prazo_vencido: true }

describe('o ministro em regularização nas telas', () => {
  it('na ficha (a secretaria e a presidência): o prazo e a igreja que ele escreveu', () => {
    assert.equal(regularizacaoNaFicha(noPrazo), 'Em regularização até 28/04/2027: escreveu "Igreja Missão Rio Verde", que ainda não está no sistema.')
    assert.equal(
      regularizacaoNaFicha(vencido),
      'Em regularização, com o prazo vencido em 28/04/2027: escreveu "Igreja Missão Rio Verde", que ainda não está no sistema.',
    )
  })

  it('no Meu perfil (o próprio ministro): o que falta e quem faz', () => {
    assert.equal(
      regularizacaoNoPerfil(noPrazo),
      'Você está em regularização até 28/04/2027: a igreja que você escreveu ("Igreja Missão Rio Verde") ainda não está no sistema. Quando ela for cadastrada e ativada, a secretaria liga o seu cadastro a ela.',
    )
    assert.equal(
      regularizacaoNoPerfil(vencido),
      'O prazo para ligar o seu cadastro a uma igreja terminou em 28/04/2027: a igreja que você escreveu ("Igreja Missão Rio Verde") ainda não está no sistema. Fale com a secretaria do COMEP.',
    )
  })

  it('na lista de Ministros: a igreja escrita "a ligar" e o prazo no selo', () => {
    assert.equal(igrejaNaLista(noPrazo), 'Igreja Missão Rio Verde (a ligar)')
    assert.equal(prazoDoSelo(noPrazo), 'Em regularização até 28/04/2027')
    assert.equal(prazoDoSelo(vencido), 'Em regularização, prazo vencido em 28/04/2027')
  })
})
