// A igreja que o ministro escreveu no pedido (rodada 38, 13.11, aprovada em 27/11/2026): na reunião, o sistema junta
// os nomes parecidos ("com ou sem 'Igreja', abreviado ou não") para a secretaria ligar todos de uma vez depois.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { chaveDaIgreja, igrejaPeloNome, mesmaIgreja } from '../../src/utilitarios/nomeDeIgreja.ts'

describe('o nome da igreja escrita no pedido', () => {
  it('junta com ou sem "Igreja", abreviado ou não, com ou sem acento e maiúscula', () => {
    assert.equal(mesmaIgreja('Igreja Missão Rio Verde', 'Ig. Missão Rio Verde'), true)
    assert.equal(mesmaIgreja('Igreja Missão Rio Verde', 'missao rio verde'), true)
    assert.equal(mesmaIgreja('IGREJA MISSÃO RIO VERDE', 'Igr Missão  Rio Verde '), true)
    assert.equal(mesmaIgreja('Igreja Batista Esperança', 'Igreja Batista da Esperança'), true)
  })

  it('não junta igrejas diferentes', () => {
    assert.equal(mesmaIgreja('Igreja Missão Rio Verde', 'Missão Verde Vida'), false)
    assert.equal(mesmaIgreja('Igreja Missão Rio Verde', 'Igreja Missão Rio Verde II'), false)
  })

  it('nome vazio, ou só "Igreja", não junta com nada', () => {
    assert.equal(chaveDaIgreja(''), '')
    assert.equal(chaveDaIgreja('Igreja'), '')
    assert.equal(mesmaIgreja('Igreja', 'Ig.'), false)
    assert.equal(mesmaIgreja('', ''), false)
  })

  it('a chave tira o "Igreja", os sinais e as palavras de ligação', () => {
    assert.equal(chaveDaIgreja('Ig. Evangélica Assembleia de Deus — Bairro da Paz'), 'evangelica assembleia deus bairro paz')
  })

  it('o pedido em 3 passos: o nome escrito acha a igreja do sistema, ou vai como ele escreveu (13.9)', () => {
    const igrejas = [
      { id: 'a', nome: 'Igreja Missão Rio Verde' },
      { id: 'b', nome: 'Assembleia de Deus Bairro da Paz' },
    ]
    assert.equal(igrejaPeloNome('missao rio verde', igrejas)?.id, 'a')
    assert.equal(igrejaPeloNome('Ig. Assembleia de Deus — Bairro da Paz', igrejas)?.id, 'b')
    assert.equal(igrejaPeloNome('Igreja Missão Rio Verde II', igrejas), null, 'outra igreja: vai como ele escreveu')
    assert.equal(igrejaPeloNome('', igrejas), null)
    assert.equal(igrejaPeloNome('Igreja', igrejas), null)
  })
})
