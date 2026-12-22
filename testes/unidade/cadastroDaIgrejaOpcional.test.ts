// O passo "Documentos" do cadastro da igreja (issue #130): cada cartão diz "opcional" uma vez só. O "Outro documento"
// repetia a palavra: no título, que já diz quando o documento vai, e na linha de baixo. O teste monta o passo a passo com
// o React de mentira e vai até os documentos, como a secretaria e como o presidente da igreja. Dados fictícios.
// Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, describe, it } from 'node:test'
import { createElement as h } from 'react'
import type { PassoAPassoIgreja } from '../../src/telas/igrejas/CadastrarIgreja.tsx'
import { montar } from './apoio/montar.ts'
import type { montarTela, No } from './apoio/reactDeMentira.ts'

type Modulo = { PassoAPassoIgreja: typeof PassoAPassoIgreja; montarTela: typeof montarTela }

const ENV = { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia', BASE_URL: '/' }
const LISTAS = { denominacoes: [{ id: 'd-ficticia', nome: 'Denominação Fictícia' }], bairros: [], ministros: [] } as unknown as Parameters<typeof PassoAPassoIgreja>[0]['listas']

const texto = (n: No | string): string => (typeof n === 'string' ? n : n.filhos.map(texto).join(' '))

const andar = async () => {
  for (let i = 0; i < 20; i++) await new Promise<void>((pronto) => setImmediate(pronto))
}

describe('"opcional" uma vez só em cada documento do cadastro da igreja (#130)', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela> | undefined
  const fetchDeAntes = globalThis.fetch

  before(async () => {
    globalThis.fetch = () => Promise.reject(new TypeError('sem rede no teste'))
    m = await montar<Modulo>(
      'cadastro-da-igreja-opcional',
      `export { PassoAPassoIgreja } from './src/telas/igrejas/CadastrarIgreja'
       export { montarTela } from 'react'`,
      ENV,
      { react: 'testes/unidade/apoio/reactDeMentira.ts', 'react-router': 'testes/unidade/apoio/abaDeMentira.ts' },
    )
  })
  afterEach(() => tela?.desmontar())
  after(() => void (globalThis.fetch = fetchDeAntes))

  for (const quem of ['secretaria', 'pastor'] as const) {
    it(`quem cadastra: ${quem}`, async () => {
      const t = (tela = m.montarTela(h(m.PassoAPassoIgreja, { quem, listas: LISTAS })))
      t.escrever(t.campo('Nome da igreja'), 'Igreja Fictícia')
      t.escrever(t.campo('CNPJ'), '11.222.333/0001-81')
      t.escrever(t.achar((n) => n.tipo === 'select')[0], 'd-ficticia')
      t.escrever(t.campo('Organização religiosa'), 'on')
      await andar()
      for (let passo = 0; passo < 3; passo++) {
        t.enviar()
        await andar()
      }
      const cartoes = t.achar((n) => n.props.className === 'cartao-documento')
      const vezes = cartoes.map((c) => [c.props['aria-label'], texto(c).split('opcional').length - 1])
      assert.deepEqual(vezes, [
        ['Estatuto da igreja', 0],
        ['Cartão CNPJ', 0],
        ['Ata da eleição da diretoria', 0],
        ['Alvará de licenciamento', 1],
        ['Outro documento', 1],
      ])
    })
  }
})
