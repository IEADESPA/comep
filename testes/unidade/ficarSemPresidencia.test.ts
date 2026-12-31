// Diretoria › Encerrar o mandato (#102; respostas da coordenação de 31/12/2026): se a saída deixar o COMEP sem ninguém na Presidência, a
// tela avisa antes de confirmar, e o botão vira "Encerrar mesmo assim". Se não der para conferir, ela diz, e não trava. O teste usa a
// tela e o cliente de verdade, com um servidor e um React de mentira (apoio/reactDeMentira.ts). Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import type { Cargo, Mandato } from '../../src/dados/diretoria.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type Modulo = {
  LinhaMandato: ComponentType<{ m: Mandato; presidencia: boolean; meu: boolean; assembleias: []; aoConcluir: () => void }>
  montarTela: typeof montarTela
}

const mandato = (cargo: Cargo): Mandato => ({
  id: 'mandato-1', pessoa_id: 'p-1', nome: 'Paulo Fictício', cargo, orgao: 'conselho_diretor', inicio: '2020-01-01', fim: '2099-12-31',
  encerrado_em: null, motivo_encerramento: null, encontro_id: null, encontro_titulo: null, vigente: true,
})
const AVISO = (dia: string) =>
  `O COMEP vai ficar sem ninguém na Presidência a partir de ${dia}. Ninguém poderá dar perfis de acesso nem registrar a diretoria. Antes de encerrar, dê o perfil Presidência a outra pessoa, em Perfis de acesso. Sem isso, só a IEADESPA devolve a Presidência.`

describe('Encerrar o mandato: o COMEP fica sem ninguém na Presidência?', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela>
  /** Cada pergunta ao banco, com a resposta que o teste solta quando quer. */
  let perguntas: { pedido: { p_mandato_id: string; p_data: string }; responder: (r: boolean | 'falha') => void }[]
  const fetchDeVerdade = globalThis.fetch

  before(async () => {
    m = await montar<Modulo>(
      'ficar-sem-presidencia',
      `export { LinhaMandato } from './src/telas/diretoria/Diretoria'
       export { montarTela } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts' },
    )
    globalThis.fetch = ((endereco: RequestInfo | URL, init?: RequestInit) => {
      assert.match(String(endereco), /\/rpc\/fica_sem_presidencia/)
      return new Promise<Response>((pronto) =>
        perguntas.push({
          pedido: JSON.parse(String(init?.body)),
          responder: (r) => pronto(r === 'falha' ? Response.json({ code: 'XX000', message: 'falha de mentira' }, { status: 500 }) : Response.json(r)),
        }),
      )
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
  })
  beforeEach(() => {
    perguntas = []
  })
  afterEach(() => tela.desmontar())

  const andar = async () => {
    for (let i = 0; i < 30; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }
  const abrir = (cargo: Cargo, meu = false) => {
    tela = m.montarTela(h(m.LinhaMandato, { m: mandato(cargo), presidencia: !meu, meu, assembleias: [], aoConcluir: () => {} }))
  }
  const escolher = async (data: string) => {
    tela.escrever(tela.achar((n) => n.tipo === 'input' && n.props.type === 'date')[0], data)
    await andar()
  }
  const responder = async (r: boolean | 'falha', qual = perguntas.length - 1) => {
    perguntas[qual].responder(r)
    await andar()
  }
  const botao = () => {
    const b = tela.achar((n) => n.tipo === 'button')[0]
    return [b.filhos.join(''), Boolean(b.props.disabled)]
  }

  it('ninguém ficaria: o aviso aprovado, com a data, e "Encerrar mesmo assim", também na renúncia', async () => {
    for (const [cargo, meu] of [['presidente', false], ['vice_presidente', true]] as const) {
      abrir(cargo, meu)
      assert.deepEqual(botao(), ['Encerrar o mandato', false])
      await escolher('2030-12-28')
      assert.deepEqual(perguntas.at(-1)?.pedido, { p_mandato_id: 'mandato-1', p_data: '2030-12-28' })
      // enquanto confere, ainda não dá para confirmar sem ver o aviso
      assert.deepEqual(botao(), ['Encerrar o mandato', true])
      await responder(true)
      assert.ok(tela.texto().includes(AVISO('28/12/2030')), tela.texto())
      assert.deepEqual(botao(), ['Encerrar mesmo assim', false])
      if (!meu) tela.desmontar()
    }
  })

  it('fica alguém: nenhum aviso, e o botão de sempre', async () => {
    abrir('presidente')
    await escolher('2030-12-28')
    await responder(false)
    assert.ok(!tela.texto().includes('sem ninguém'))
    assert.deepEqual(botao(), ['Encerrar o mandato', false])
  })

  it('mudou a data: vale a resposta da data escolhida, mesmo que a de antes chegue depois', async () => {
    abrir('presidente')
    await escolher('2030-12-28')
    await escolher('2031-01-10')
    await responder(false, 1)
    await responder(true, 0)
    assert.ok(!tela.texto().includes('sem ninguém'), tela.texto())
    assert.deepEqual(botao(), ['Encerrar o mandato', false])
  })

  it('não deu para conferir: a tela diz, e não trava', async () => {
    abrir('presidente')
    await escolher('2030-12-28')
    await responder('falha')
    assert.ok(tela.texto().includes('Não deu para conferir se alguém continua na Presidência.'), tela.texto())
    assert.deepEqual(botao(), ['Encerrar o mandato', false])
  })

  it('os outros cargos e a data fora do mandato não perguntam nada', async () => {
    abrir('primeiro_tesoureiro')
    await escolher('2030-12-28')
    tela.desmontar()
    abrir('presidente')
    await escolher('0002-01-01')
    assert.equal(perguntas.length, 0)
    assert.deepEqual(botao(), ['Encerrar o mandato', false])
  })
})
