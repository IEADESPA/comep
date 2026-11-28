// A carga das telas (src/utilitarios/carga.ts): o que a tela mostra quando a busca chega. A ficha do ministro recarrega
// depois de cada ação; se a recarga falha (sem conexão), a ficha fica com os dados de antes e o que foi digitado, com
// o erro num aviso em cima (reconferência do título suspenso, R-1, 28/11/2026). Rodar: npm test

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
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

// ---------------------------------------------------------------------
// As ligações nas telas, lidas do texto (como o estilos.test.ts e o emBreve.test.ts): a ficha do ministro pede a
// opção, e o MostrarCarga mostra o aviso em cima do conteúdo, que continua na tela.
// ---------------------------------------------------------------------

const lerFonte = (caminho: string) => readFileSync(new URL(`../../src/${caminho}`, import.meta.url), 'utf8')

/** O trecho entre a abertura e o fechamento do parêntese ou da chave que começa em `inicio`. */
function blocoDesde(texto: string, inicio: number): string {
  const abre = texto[inicio]
  const fecha = abre === '(' ? ')' : '}'
  let nivel = 0
  for (let i = inicio; i < texto.length; i++) {
    if (texto[i] === abre) nivel++
    else if (texto[i] === fecha && --nivel === 0) return texto.slice(inicio, i + 1)
  }
  throw new Error(`sem o fechamento de "${abre}"`)
}

describe('as telas usam a carga como combinado', () => {
  it('a ficha do ministro (a função Ficha) busca com a opção de manter os dados na falha da recarga', () => {
    const fonte = lerFonte('telas/ministros/DetalheMinistro.tsx')
    const ficha = fonte.indexOf('function Ficha(')
    assert.ok(ficha >= 0, 'a função Ficha sumiu de DetalheMinistro.tsx')
    const chamada = fonte.indexOf('useCarregar(', ficha)
    assert.ok(chamada >= 0, 'a Ficha não usa mais o useCarregar')
    const argumentos = blocoDesde(fonte, chamada + 'useCarregar'.length)
    assert.match(argumentos, /,\s*\{\s*manterNaFalhaDaRecarga:\s*true\s*\}\s*\)$/)
  })

  it('o MostrarCarga mostra o erro da recarga num aviso, com o "Tentar de novo", e mostra o conteúdo também', () => {
    const fonte = lerFonte('componentes/Basicos.tsx')
    const funcao = fonte.indexOf('export function MostrarCarga')
    assert.ok(funcao >= 0, 'o MostrarCarga sumiu de Basicos.tsx')
    const corpo = blocoDesde(fonte, fonte.indexOf('{', fonte.indexOf(') {', funcao)))
    const aviso = corpo.indexOf('{carga.erroDaRecarga && (')
    assert.ok(aviso >= 0, 'o aviso da recarga sumiu')
    const trechoDoAviso = blocoDesde(corpo, aviso + '{carga.erroDaRecarga && '.length)
    assert.match(trechoDoAviso, /role="alert"/)
    assert.match(trechoDoAviso, /A tela não se atualizou\./)
    assert.match(trechoDoAviso, /onClick=\{recarregar\}/)
    // o conteúdo vem depois do aviso, no mesmo retorno: a tela não é trocada pelo erro
    assert.ok(corpo.indexOf('{children(carga.dados)}', aviso) > aviso, 'o conteúdo não fica na tela com o aviso')
  })
})
