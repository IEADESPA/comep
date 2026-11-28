// A carga das telas (src/utilitarios/carga.ts): o que a tela mostra quando a busca chega. A ficha do ministro recarrega
// depois de cada ação; se a recarga falha (sem conexão), a ficha fica com os dados de antes e o que foi digitado, com
// o erro num aviso em cima (reconferência do título suspenso, R-1, 28/11/2026). Rodar: npm test

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { proximaCarga, type Carga } from '../../src/utilitarios/carga.ts'

type Ficha = { nome: string }
const SEM_CONEXAO = 'Sem conexão com o servidor. Verifique a internet e tente de novo.'
const carregando: Carga<Ficha> = { situacao: 'carregando' }
const aberta: Carga<Ficha> = { situacao: 'ok', dados: { nome: 'Pb. Natan Fictício' } }
const deuCerto = (nome: string) => ({ dados: { nome }, erro: null }) as const
const falhou = { dados: null, erro: SEM_CONEXAO } as const
const manter = { manterNaFalhaDaRecarga: true }

describe('a carga da tela', () => {
  it('a primeira busca: os dados, ou o erro com o "Tentar de novo" (com ou sem manter)', () => {
    assert.deepEqual(proximaCarga(carregando, deuCerto('Pb. Natan Fictício')), aberta)
    assert.deepEqual(proximaCarga(carregando, falhou), { situacao: 'erro', erro: SEM_CONEXAO })
    // não há dados de antes para manter
    assert.deepEqual(proximaCarga(carregando, falhou, manter), { situacao: 'erro', erro: SEM_CONEXAO })
  })

  it('a ficha (manter): a recarga que falha fica com os dados de antes, e o erro vai para o aviso', () => {
    const depois = proximaCarga(aberta, falhou, manter)
    assert.deepEqual(depois, { situacao: 'ok', dados: { nome: 'Pb. Natan Fictício' }, erroDaRecarga: SEM_CONEXAO })
    // os mesmos dados (o mesmo objeto): a tela não se remonta, e o formulário fica com o que foi digitado
    assert.equal(depois.situacao === 'ok' && depois.dados, aberta.situacao === 'ok' && aberta.dados)
    // falha de novo: continua com os dados, e o aviso traz o erro novo
    assert.deepEqual(proximaCarga(depois, { dados: null, erro: 'Outro erro fictício.' }, manter), {
      situacao: 'ok',
      dados: { nome: 'Pb. Natan Fictício' },
      erroDaRecarga: 'Outro erro fictício.',
    })
    // a conexão volta e o "Tentar de novo" dá certo: os dados novos, sem o aviso
    assert.deepEqual(proximaCarga(depois, deuCerto('Pb. Natan Fictício (novo)'), manter), {
      situacao: 'ok',
      dados: { nome: 'Pb. Natan Fictício (novo)' },
    })
  })

  it('as outras telas (sem manter) seguem como antes: a recarga que falha troca a tela pelo erro', () => {
    assert.deepEqual(proximaCarga(aberta, falhou), { situacao: 'erro', erro: SEM_CONEXAO })
    assert.deepEqual(proximaCarga(aberta, falhou, {}), { situacao: 'erro', erro: SEM_CONEXAO })
  })
})
