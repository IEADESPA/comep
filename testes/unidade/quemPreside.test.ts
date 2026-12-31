// Quem preside a igreja? A dúvida vira pendência da secretaria (#160; telas 9.31 e 9.32 da rodada 160, aprovadas em
// 21/12/2026):
//   * 9.31: o item a mais no "Precisa de você" do Início, só para a secretaria e a presidência, no alto da lista: no prazo,
//     "acertar até"; em atraso, o ladrilho de alerta, "atrasado há N dias" e o botão vermelho. Uma igreja = um item.
//   * 9.32: na ficha da igreja › Diretoria, o bloco no alto (o que a parcial diz, quem tem o acesso, a faixa e os dois
//     caminhos), o selo no cabeçalho da ficha, a janela do "Continua com ..." (com "Como você conferiu") e o "Mudou". Quem tem
//     o acesso não confirma o próprio (22/12/2026): no lugar do botão, a frase.
//   * #254 (28/12/2026): as mesmas telas na ata da diretoria toda, que o texto diz pelo nome.
// As telas e o cliente de verdade (testes/unidade/apoio/montar.ts), com o React, o roteador e o servidor de mentira.
// Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router'
import type { DuvidaQuemPreside } from '../../src/dados/igrejas.ts'
import type { MinhaConta } from '../../src/dados/perfis.ts'
import type { ContextoSessao, ValorSessao } from '../../src/estado/contexto.ts'
import type { ItemParaVoce, paraVoce } from '../../src/estado/resumos.ts'
import type { Concluir } from '../../src/telas/igrejas/componentes.tsx'
import { proximaCarga } from '../../src/utilitarios/carga.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'
import type { buscaPedida, cargaPronta } from './apoio/useCarregarDeMentira.ts'

const ENV = { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' }
const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Belem' })
const somar = (data: string, dias: number) => new Date(Date.parse(`${data}T12:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10)
const br = (data: string) => data.split('-').reverse().join('/')

const duvida = (campos: Partial<DuvidaQuemPreside> = {}): DuvidaQuemPreside => ({
  id: 'duvida-ficticia',
  documento_id: 'parcial-ficticia',
  igreja_id: 'igreja-ficticia',
  igreja: 'Igreja Missão Rio Verde',
  cargo: 'Presidente',
  eleito: 'Elias Barbosa Costa',
  eleito_ligado: false,
  posse: somar(hoje, -7),
  prazo: somar(hoje, 0),
  conferida_em: somar(hoje, -1),
  quem_tem_id: 'pessoa-ficticia',
  quem_tem: 'Elias Barbosa',
  quem_tem_numero: 21,
  parcial: true,
  cargo_tirado: false,
  ...campos,
})
const NO_PRAZO = duvida({ prazo: somar(hoje, 6), posse: somar(hoje, -1) })
/** #254: a mesma dúvida, vinda da ata da diretoria toda */
const DA_ATA = duvida({ parcial: false, documento_id: 'ata-ficticia', prazo: somar(hoje, 6), posse: somar(hoje, -1) })
const NINGUEM = 'Ninguém confirma o próprio acesso: outra pessoa da secretaria ou da presidência precisa fazer isso.'
const ATRASADA = duvida({ id: 'duvida-atrasada', igreja_id: 'igreja-atrasada', igreja: 'Ministério Fictício Vida Nova', prazo: somar(hoje, -2), posse: somar(hoje, -9), quem_tem: 'Pr. Natan Ficticio' })

// ---------------------------------------------------------------------
// 9.31: o item no "Precisa de você"
// ---------------------------------------------------------------------

type Inicio = { paraVoce: typeof paraVoce }
const conta = (...perfis: MinhaConta['perfis']): MinhaConta => ({ pessoaId: 'p-ficticia', nome: 'Rute Fictícia', perfis })
const LISTA = '/rest/v1/rpc/listar_duvidas_quem_preside'

describe('9.31: a pendência no "Precisa de você" do Início', () => {
  let m: Inicio
  const fetchDeVerdade = globalThis.fetch
  let pedidos: string[]
  let respostas: Record<string, unknown>
  let comErro: string[]

  before(async () => {
    m = await montar<Inicio>('quem-preside-inicio', `export { paraVoce } from './src/estado/resumos'`, ENV)
    globalThis.fetch = (async (endereco: RequestInfo | URL, init?: RequestInit) => {
      const caminho = new URL(String(endereco)).pathname
      pedidos.push(caminho)
      if (comErro.includes(caminho)) return new Response('{"code":"XX000","message":"falha de mentira"}', { status: 500, headers: { 'content-type': 'application/json' } })
      const corpo = respostas[caminho] ?? (caminho.includes('/rpc/') ? null : [])
      const linhas = Array.isArray(corpo) ? corpo.length : 1
      return new Response(init?.method === 'HEAD' ? null : JSON.stringify(corpo), { headers: { 'content-type': 'application/json', 'content-range': `0-0/${linhas}` } })
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
  })
  beforeEach(() => {
    pedidos = []
    respostas = {}
    comErro = []
  })

  const itens = async (c: MinhaConta) => {
    const r = await m.paraVoce(c)
    assert.equal(r.erro, null)
    return r.dados?.itens ?? []
  }
  const daDuvida = (lista: ItemParaVoce[]) => lista.filter((i) => i.chave.startsWith('quem-preside-'))

  it('a secretaria: uma igreja = um item, no alto da lista, no prazo e em atraso, e o "Acertar" abre a ficha › Diretoria', async () => {
    respostas = { [LISTA]: [ATRASADA, NO_PRAZO], '/rest/v1/pedidos_associacao': [{}, {}] }
    const lista = await itens(conta('secretaria'))
    assert.deepEqual(
      lista.slice(0, 2).map(({ chave, area, icone, forte, texto, acao, para, principal }) => ({ chave, area, icone, forte, texto, acao, para, principal })),
      [
        {
          chave: 'quem-preside-igreja-atrasada',
          area: 'pessoas',
          icone: 'alerta',
          forte: 'Quem preside o Ministério Fictício Vida Nova?',
          texto: `o prazo era ${br(somar(hoje, -2))} (atrasado há 2 dias) · o acesso continua com Pr. Natan Ficticio`,
          acao: 'Acertar',
          para: '/igrejas/igreja-atrasada/diretoria',
          principal: true,
        },
        {
          chave: 'quem-preside-igreja-ficticia',
          area: 'pessoas',
          icone: 'igreja',
          forte: 'Quem preside a Igreja Missão Rio Verde?',
          texto: `a eleição parcial conferida em ${br(somar(hoje, -1))} não deixa claro · acertar até ${br(somar(hoje, 6))}`,
          acao: 'Acertar',
          para: '/igrejas/igreja-ficticia/diretoria',
          principal: false,
        },
      ],
    )
    // e os outros itens continuam, depois
    assert.equal(lista[2].chave, 'inscricoes')
  })

  it('#254: a dúvida da ata da diretoria toda diz "a ata da diretoria"; em atraso, o texto é o mesmo', async () => {
    respostas = { [LISTA]: [DA_ATA, { ...ATRASADA, parcial: false }] }
    const [noPrazo, atrasada] = daDuvida(await itens(conta('secretaria')))
    assert.equal(noPrazo.texto, `a ata da diretoria conferida em ${br(somar(hoje, -1))} não deixa claro · acertar até ${br(somar(hoje, 6))}`)
    assert.equal(atrasada.texto, `o prazo era ${br(somar(hoje, -2))} (atrasado há 2 dias) · o acesso continua com Pr. Natan Ficticio`)
  })

  it('#244: a pergunta que nasceu de um cargo tirado diz o cargo e o dia da retirada', async () => {
    respostas = { [LISTA]: [duvida({ parcial: false, cargo_tirado: true, posse: hoje, prazo: somar(hoje, 7) })] }
    const [item] = daDuvida(await itens(conta('secretaria')))
    assert.equal(item.texto, `o cargo de Presidente foi tirado em ${br(hoje)}, por engano no lançamento · acertar até ${br(somar(hoje, 7))}`)
  })

  it('no dia do prazo ainda não é atraso; um dia depois, "atrasado há 1 dia"', async () => {
    respostas = { [LISTA]: [duvida({ prazo: hoje }), duvida({ igreja_id: 'outra', igreja: 'IBFAV Fictícia', prazo: somar(hoje, -1) })] }
    const [noDia, umDia] = daDuvida(await itens(conta('presidencia')))
    assert.deepEqual([noDia.icone, noDia.principal, noDia.texto?.endsWith(`acertar até ${br(hoje)}`)], ['igreja', false, true])
    assert.equal(umDia.forte, 'Quem preside IBFAV Fictícia?')
    assert.match(umDia.texto ?? '', /\(atrasado há 1 dia\)/)
  })

  it('só a secretaria e a presidência: a tesouraria e o ministro nem perguntam ao banco', async () => {
    respostas = { [LISTA]: [NO_PRAZO] }
    for (const c of [conta('tesouraria'), conta('ministro'), conta('conselho_fiscal')]) {
      pedidos = []
      assert.deepEqual(daDuvida(await itens(c)), [], c.perfis[0])
      assert.ok(!pedidos.includes(LISTA), c.perfis[0])
    }
  })

  it('a lista que não chega: o Início diz o que não carregou', async () => {
    comErro = [LISTA]
    const r = await m.paraVoce(conta('secretaria'))
    assert.deepEqual(r.dados?.faltou, ['as dúvidas sobre quem preside as igrejas'])
  })
})

// ---------------------------------------------------------------------
// 9.32: o bloco na ficha da igreja › Diretoria, o selo do cabeçalho e a janela
// ---------------------------------------------------------------------

type Ficha = {
  BlocoQuemPreside: ComponentType<{ duvida: DuvidaQuemPreside; eu: string | null; concluir: Concluir; recarregar: () => void }>
  SeloQuemPreside: ComponentType<{ duvida: DuvidaQuemPreside }>
  montarTela: typeof montarTela
}

describe('9.32: o bloco "Quem preside a igreja?" na ficha › Diretoria', () => {
  let m: Ficha
  let tela: ReturnType<typeof montarTela> | null = null
  const fetchDeVerdade = globalThis.fetch
  let gravou: { caminho: string; corpo: unknown }[]
  let responder: () => Response
  let concluiu: { erro: string | null; sucesso: string | undefined }[]
  let recarregou: number

  before(async () => {
    m = await montar<Ficha>(
      'quem-preside-ficha',
      `export { BlocoQuemPreside, SeloQuemPreside } from './src/telas/igrejas/QuemPreside'
       export { montarTela } from 'react'`,
      ENV,
      { react: 'testes/unidade/apoio/reactDeMentira.ts', 'react-router': 'testes/unidade/apoio/origemDeMentira.ts' },
    )
    globalThis.fetch = (async (endereco: RequestInfo | URL, init?: RequestInit) => {
      gravou.push({ caminho: new URL(String(endereco)).pathname, corpo: init?.body ? JSON.parse(String(init.body)) : null })
      return responder()
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
  })
  beforeEach(() => {
    tela?.desmontar()
    tela = null
    gravou = []
    concluiu = []
    recarregou = 0
    responder = () => new Response(null, { status: 204 })
  })

  const andar = async () => {
    for (let i = 0; i < 30; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }
  const abrir = (d: DuvidaQuemPreside, eu = 'outra-pessoa') => {
    tela = m.montarTela(h(m.BlocoQuemPreside, { duvida: d, eu, concluir: (r, sucesso) => void concluiu.push({ erro: r.erro, sucesso }), recarregar: () => void recarregou++ }))
    return tela
  }
  const textoDe = (t: ReturnType<typeof montarTela>, classe: string) =>
    t
      .achar((n) => String(n.props.className ?? '').split(' ').includes(classe))
      .map((n) => texto(n))
  const texto = (n: { filhos: unknown[] }): string => n.filhos.map((f) => (typeof f === 'string' ? f : texto(f as { filhos: unknown[] }))).join('')
  const links = (t: ReturnType<typeof montarTela>) => t.achar((n) => n.tipo === 'a').map((n) => ({ para: n.props.href, texto: texto(n).trim() }))

  it('no prazo: o que a eleição parcial diz, quem tem o acesso, a faixa laranja e os dois caminhos', () => {
    const t = abrir(NO_PRAZO)
    const prazo = br(somar(hoje, 6))
    assert.deepEqual(textoDe(t, 'quem-preside-titulo'), ['Quem preside a igreja?'])
    assert.deepEqual(textoDe(t, 'selo-novo'), [`Acertar até ${prazo}até ${prazo.slice(0, 5)}`])
    assert.deepEqual(textoDe(t, 'so-computador').filter((x) => x.startsWith('A eleição')), [
      `A eleição parcial com posse em ${br(somar(hoje, -1))}, conferida em ${br(somar(hoje, -1))}, elegeu Elias Barbosa Costa para Presidente, escrito só pelo nome. O sistema não sabe se é a mesma pessoa que tem hoje o acesso de presidente da igreja: Elias Barbosa, ministro nº 0021.`,
    ])
    assert.deepEqual(textoDe(t, 'so-celular').filter((x) => x.startsWith('A eleição')), [
      `A eleição parcial conferida em ${br(somar(hoje, -1))} elegeu Elias Barbosa Costa para Presidente, escrito só pelo nome. Não dá para saber se é Elias Barbosa (nº 0021), que tem hoje o acesso de presidente da igreja.`,
    ])
    const [faixa] = t.achar((n) => String(n.props.className) === 'faixa-resultado faixa-borda')
    assert.equal(texto(faixa), 'O acesso continua com Elias Barbosa até alguém acertarNada muda sozinho. Ele entra e manda os documentos da igreja como antes.')
    assert.deepEqual(textoDe(t, 'quem-preside-caminho'), [
      'Nada mudouElias Barbosa continua presidindo a igreja. Confira na ata ou com a igreja antes.Continua com Elias Barbosa',
      'MudouPasse o acesso pela ficha do ministro. Marcar ou desmarcar ali já acerta esta pendência.Mudou de presidente',
    ])
    assert.equal(t.botoes('Continua com Elias Barbosa').length, 1)
    assert.equal(t.botoes('Mudou de presidente').length, 1)
  })

  it('#254: na ata da diretoria toda, o bloco diz o que a ata traz; os dois caminhos são os mesmos', () => {
    const t = abrir(DA_ATA)
    const conferida = br(somar(hoje, -1))
    assert.deepEqual(textoDe(t, 'so-computador').filter((x) => x.startsWith('A ata')), [
      `A ata da diretoria com posse em ${conferida}, conferida em ${conferida}, traz Elias Barbosa Costa como Presidente, escrito só pelo nome. O sistema não sabe se é a mesma pessoa que tem hoje o acesso de presidente da igreja: Elias Barbosa, ministro nº 0021.`,
    ])
    assert.deepEqual(textoDe(t, 'so-celular').filter((x) => x.startsWith('A ata')), [
      `A ata da diretoria com posse em ${conferida}, conferida em ${conferida}, traz Elias Barbosa Costa como Presidente, escrito só pelo nome. Não dá para saber se é Elias Barbosa (nº 0021), que tem hoje o acesso de presidente da igreja.`,
    ])
    assert.doesNotMatch(t.texto(), /eleição parcial/)
    assert.equal(t.botoes('Continua com Elias Barbosa').length, 1)
    assert.equal(t.botoes('Mudou de presidente').length, 1)
  })

  it('em atraso: o selo e a faixa em vermelho; nada mudou sozinho', () => {
    const t = abrir(ATRASADA)
    assert.deepEqual(textoDe(t, 'chip'), [`atrasado desde ${br(somar(hoje, -1))}atrasado`])
    const [faixa] = t.achar((n) => String(n.props.className) === 'faixa-resultado faixa-perigo faixa-borda')
    const prazo = br(somar(hoje, -2))
    assert.deepEqual(
      faixa.filhos.filter((f) => typeof f !== 'string').map((f) => texto(f as never)),
      [
        `O prazo de 7 dias passou em ${prazo}`,
        `O prazo passou em ${prazo}: o acesso continua com Pr. Natan Ficticio`,
        'Nada mudou sozinho: o acesso continua com Pr. Natan Ficticio, e o item fica em atraso no Início até alguém acertar.',
      ],
    )
  })

  it('o eleito associado (a linha ligada ao cadastro): sem o "escrito só pelo nome"', () => {
    const t = abrir(duvida({ eleito: 'Eleito Fictício Ligado', eleito_ligado: true, cargo: 'Pastor titular' }))
    const [nb] = textoDe(t, 'so-computador').filter((x) => x.startsWith('A eleição'))
    assert.match(nb, /elegeu Eleito Fictício Ligado para Pastor titular\. O sistema não sabe se/)
    assert.doesNotMatch(nb, /escrito só pelo nome/)
  })

  it('quem tem o acesso não acerta o próprio: no lugar dos dois caminhos, a frase', () => {
    const t = abrir(NO_PRAZO, 'pessoa-ficticia')
    assert.deepEqual(textoDe(t, 'quem-preside-caminho'), [])
    assert.deepEqual(textoDe(t, 'quem-preside-texto').at(-1), NINGUEM)
    assert.equal(t.achar((n) => n.tipo === 'button').length, 0)
    // a dúvida e a faixa continuam
    assert.match(t.texto(), /O acesso continua com Elias Barbosa até alguém acertar/)
  })

  it('"Mudou de presidente": os dois casos ali mesmo, e o "Voltar", com o foco do teclado junto', async () => {
    const t = abrir(NO_PRAZO)
    t.tocar(t.botao('Mudou de presidente'))
    await andar()
    assert.deepEqual(textoDe(t, 'quem-preside-mudou-titulo'), ['Mudou: quem preside a igreja agora?'])
    assert.equal(t.foco, 'Mudou: quem preside a igreja agora?')
    assert.equal(t.achar((n) => String(n.props.className).includes('faixa-resultado')).length, 0)
    assert.deepEqual(links(t), [
      { para: '/ministros', texto: 'Procurar nos ministros' },
      { para: '/ministros/pessoa-ficticia/igreja', texto: 'Abrir a ficha de Elias Barbosa' },
    ])
    assert.deepEqual(textoDe(t, 'quem-preside-caso'), [
      'Já é ministro associado ao COMEPPrimeiro, na ficha de Elias Barbosa, toque em "Desmarcar presidente da igreja". Este aviso vai sumir. Falta marcar o novo presidente.Depois, na ficha do novo presidente, toque em "Marcar como presidente desta igreja". Se ele está em outra igreja, registre ali a troca de igreja, com "Presidente da nova igreja" marcado.Procurar nos ministros',
      'Ainda não é associadoNa ficha de Elias Barbosa, toque em "Desmarcar presidente da igreja". A igreja fica sem o acesso até o novo presidente se associar.Abrir a ficha de Elias Barbosa',
    ])
    assert.deepEqual(textoDe(t, 'quem-preside-nota'), ['Marcou ou desmarcou na ficha do ministro: esta pendência some sozinha, aqui e no Início.'])
    t.tocar(t.botao('Voltar'))
    await andar()
    assert.equal(t.botoes('Continua com Elias Barbosa').length, 1)
    assert.equal(t.foco, 'Mudou de presidente')
    assert.deepEqual(gravou, [])
  })

  it('"Continua com ...": a janela de confirmação, com "Como você conferiu" obrigatório; confirmado, a mensagem verde', async () => {
    const t = abrir(NO_PRAZO)
    t.tocar(t.botao('Continua com Elias Barbosa'))
    await andar()
    const [janela] = t.achar((n) => n.tipo === 'dialog')
    assert.ok(janela, 'a janela abriu')
    assert.equal(janela.props.className, 'janela-perfil janela-tirar janela-quem-preside')
    assert.deepEqual(textoDe(t, 'quem-preside-janela-titulo'), ['Elias Barbosa continua presidindo a igreja?'])
    assert.match(t.texto(), /Confirme só depois de conferir, na ata ou com a igreja, que quem preside a Igreja Missão Rio Verde não mudou\./)
    assert.deepEqual(
      t.achar((n) => n.tipo === 'li').map((n) => texto(n)),
      [
        'O acesso de presidente da igreja continua com Elias Barbosa (ministro nº 0021).',
        'A pendência sai do Início da secretaria e da presidência.',
        'Fica na auditoria: quem confirmou, quando e como conferiu.',
      ],
    )
    assert.deepEqual(t.achar((n) => n.tipo === 'label').map((n) => texto(n)), ['Como você conferiu'])
    const campo = t.achar((n) => n.tipo === 'textarea')[0]
    // sem escrever: o erro, e nada vai ao banco
    t.tocar(t.botao('Sim, continua com Elias Barbosa'))
    await andar()
    assert.match(t.texto(), /Escreva como você conferiu \(de 3 a 500 letras\): fica na auditoria\./)
    assert.deepEqual(gravou, [])
    t.escrever(campo, '  Liguei para a igreja e conferi a ata.  ')
    await andar()
    t.tocar(t.botao('Sim, continua com Elias Barbosa'))
    await andar()
    assert.deepEqual(gravou, [{ caminho: '/rest/v1/rpc/continua_quem_preside', corpo: { p_id: 'duvida-ficticia', p_documento_id: 'parcial-ficticia', p_como: 'Liguei para a igreja e conferi a ata.' } }])
    assert.deepEqual(concluiu, [{ erro: null, sucesso: 'Quem preside a igreja: acertado. O acesso continua com Elias Barbosa.' }])
    assert.equal(t.achar((n) => n.tipo === 'dialog').length, 0, 'a janela fechou')
  })

  it('o banco recusa: o erro fica na janela, e a ficha não muda', async () => {
    responder = () => new Response(JSON.stringify({ code: '42501', message: NINGUEM }), { status: 403, headers: { 'content-type': 'application/json' } })
    const t = abrir(NO_PRAZO)
    t.tocar(t.botao('Continua com Elias Barbosa'))
    await andar()
    t.escrever(t.achar((n) => n.tipo === 'textarea')[0], 'Conferi com a igreja.')
    await andar()
    t.tocar(t.botao('Sim, continua com Elias Barbosa'))
    await andar()
    assert.ok(t.texto().includes(NINGUEM))
    assert.deepEqual(concluiu, [])
    assert.equal(t.achar((n) => n.tipo === 'dialog').length, 1)
    t.tocar(t.botao('Voltar'))
    await andar()
    assert.equal(t.achar((n) => n.tipo === 'dialog').length, 0)
  })

  it('outra pessoa acertou antes: a janela fecha, e a ficha carrega de novo com a mensagem', async () => {
    responder = () => new Response('{"code":"P0001","message":"Esta pendência já foi acertada. Atualize a página."}', { status: 400, headers: { 'content-type': 'application/json' } })
    const t = abrir(NO_PRAZO)
    t.tocar(t.botao('Continua com Elias Barbosa'))
    await andar()
    t.escrever(t.achar((n) => n.tipo === 'textarea')[0], 'Conferi com a igreja.')
    await andar()
    t.tocar(t.botao('Sim, continua com Elias Barbosa'))
    await andar()
    assert.equal(t.achar((n) => n.tipo === 'dialog').length, 0, 'a janela fechou')
    assert.deepEqual(concluiu, [{ erro: null, sucesso: 'Esta pendência já foi acertada.' }])
  })

  it('chegou outra ata com a janela aberta: a janela fecha, a ficha carrega de novo e diz para conferir; nada foi acertado', async () => {
    const MUDOU = 'Chegou outra ata desta igreja, e esta pendência mudou. Confira de novo.'
    responder = () => new Response(JSON.stringify({ code: 'P0001', message: MUDOU }), { status: 400, headers: { 'content-type': 'application/json' } })
    const t = abrir(NO_PRAZO)
    t.tocar(t.botao('Continua com Elias Barbosa'))
    await andar()
    t.escrever(t.achar((n) => n.tipo === 'textarea')[0], 'Conferi com a igreja.')
    await andar()
    t.tocar(t.botao('Sim, continua com Elias Barbosa'))
    await andar()
    assert.equal(t.achar((n) => n.tipo === 'dialog').length, 0, 'a janela fechou')
    assert.deepEqual(concluiu.map((c) => c.erro), [MUDOU])
    assert.equal(recarregou, 1)
  })

  it('no meio do envio, o botão não perde o foco do teclado, e o segundo toque não manda de novo', async () => {
    let soltar = () => {}
    const espera = new Promise<void>((pronto) => (soltar = pronto))
    const deMentira = globalThis.fetch
    globalThis.fetch = (async (...a: Parameters<typeof fetch>) => {
      const r = await deMentira(...a)
      await espera
      return r
    }) as typeof fetch
    try {
      const t = abrir(NO_PRAZO)
      t.tocar(t.botao('Continua com Elias Barbosa'))
      await andar()
      t.escrever(t.achar((n) => n.tipo === 'textarea')[0], 'Conferi com a igreja.')
      await andar()
      t.tocar(t.botao('Sim, continua com Elias Barbosa'))
      await andar()
      assert.equal(t.foco, 'Sim, continua com Elias Barbosa')
      assert.equal(t.botao('Sim, continua com Elias Barbosa').props['aria-disabled'], true)
      t.tocar(t.botao('Sim, continua com Elias Barbosa'))
      await andar()
      soltar()
      await andar()
      assert.equal(gravou.length, 1)
      assert.equal(concluiu.length, 1)
    } finally {
      globalThis.fetch = deMentira
    }
  })

  it('o selo no cabeçalho da ficha: "acertar até dd/mm" no prazo, "atrasado" depois', () => {
    tela = m.montarTela(h(m.SeloQuemPreside, { duvida: NO_PRAZO }))
    assert.deepEqual(
      tela.achar((n) => n.tipo === 'span').map((n) => [n.props.className, texto(n)]),
      [['chip area-eventos', `Quem preside: acertar até ${br(somar(hoje, 6)).slice(0, 5)}`]],
    )
    tela.desmontar()
    tela = m.montarTela(h(m.SeloQuemPreside, { duvida: ATRASADA }))
    assert.deepEqual(
      tela.achar((n) => n.tipo === 'span').map((n) => [n.props.className, texto(n)]),
      [['chip area-pessoas', 'Quem preside: atrasado']],
    )
  })
})

// ---------------------------------------------------------------------
// A ficha inteira: a dúvida que não chegou, e quem está vendo
// ---------------------------------------------------------------------

type FichaInteira = {
  FichaIgreja: ComponentType
  ContextoSessao: typeof ContextoSessao
  buscaPedida: typeof buscaPedida
  cargaPronta: typeof cargaPronta
}

describe('9.32: a ficha da igreja com a dúvida', () => {
  let m: FichaInteira
  const fetchDeVerdade = globalThis.fetch
  let lista: () => Response
  let documentos: unknown[] = []
  let diretoria: unknown[] = []

  const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } })

  before(async () => {
    m = await montar<FichaInteira>(
      'quem-preside-ficha-inteira',
      `export { FichaIgreja } from './src/telas/igrejas/FichaIgreja'
       export { ContextoSessao } from './src/estado/contexto'
       export { buscaPedida, cargaPronta } from './testes/unidade/apoio/useCarregarDeMentira'`,
      ENV,
      { 'src/estado/useCarregar.ts': 'testes/unidade/apoio/useCarregarDeMentira.ts' },
    )
    globalThis.fetch = (async (endereco: RequestInfo | URL) => {
      const caminho = new URL(String(endereco)).pathname.replace('/rest/v1/', '')
      if (caminho === 'rpc/listar_duvidas_quem_preside') return lista()
      if (caminho === 'igreja_documentos') return json(documentos)
      if (caminho === 'igreja_diretoria') return json(diretoria)
      if (caminho === 'rpc/fichas_das_igrejas') return json([{ id: 'igreja-ficticia', nome: 'Igreja Missão Rio Verde', cadastro: 'completo', nomes_conhecidos: [], denominacao: null, bairro: null }])
      return json(caminho === 'rpc/situacao_da_igreja' ? { situacao: 'regular', vencidos: [], pendencias: [], perfil_bloqueado: false, mandato_ate: null } : [])
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
  })

  /** Abre a ficha da igreja numa aba, como a secretaria: a tela pede a busca, o servidor de mentira responde, e ela se desenha. */
  async function abrir(aba: string, pessoaId = 'outra-pessoa'): Promise<string> {
    const sessao: ValorSessao = {
      estado: { situacao: 'logado', sessao: { usuarioId: 'u-ficticio', email: 'secretaria@exemplo.invalido' } as never, conta: { tipo: 'ok', conta: { ...conta('secretaria'), pessoaId } } },
      sair: async () => {},
      saindo: false,
      recarregarConta: () => {},
    }
    const desenhar = () =>
      renderToStaticMarkup(
        h(MemoryRouter, { initialEntries: [`/igrejas/igreja-ficticia/${aba}`] }, h(m.ContextoSessao.Provider, { value: sessao }, h(Routes, null, h(Route, { path: '/igrejas/:id/:aba', element: h(m.FichaIgreja) })))),
      )
    m.cargaPronta.atual = { situacao: 'carregando' }
    desenhar()
    const carga = proximaCarga({ situacao: 'carregando' }, await m.buscaPedida.atual())
    assert.equal(carga.situacao, 'ok')
    // a mesma carga vai para todas as buscas da tela: aqui ela serve também às listas (vazias) da aba Diretoria
    m.cargaPronta.atual = { ...carga, dados: Object.assign([], (carga as { dados: object }).dados) } as typeof carga
    return desenhar()
  }

  it('a dúvida que não chegou: a ficha abre e diz o que não carregou, com o "Tentar de novo"', async () => {
    lista = () => json({ code: 'XX000', message: 'falha de mentira' }, 500)
    const html = await abrir('ministros')
    assert.match(html, /Não carregou: a dúvida sobre quem preside a igreja\./)
    assert.match(html, />Tentar de novo<\/button>/)
    assert.match(html, /Igreja Missão Rio Verde/)
    lista = () => json([])
    assert.doesNotMatch(await abrir('ministros'), /Não carregou/)
  })

  it('na aba Diretoria, quem tem o acesso vê a frase no lugar dos dois botões; outra pessoa vê os botões', async () => {
    lista = () => json([NO_PRAZO])
    const minha = await abrir('diretoria', 'pessoa-ficticia')
    assert.ok(minha.includes(NINGUEM))
    assert.doesNotMatch(minha, /<button[^>]*>(Continua com Elias Barbosa|Mudou de presidente)<\/button>/)
    const deOutra = await abrir('diretoria')
    assert.equal(deOutra.includes(NINGUEM), false)
    assert.match(deOutra, /<button[^>]*>Continua com Elias Barbosa<\/button>/)
  })

  it('#254: a ata da diretoria toda esperando, com a pergunta aberta: antes de aceitar, o aviso de que ela pode se fechar', async () => {
    const ata = { id: 'ata-esperando', igreja_id: 'igreja-ficticia', tipo: 'ata_diretoria', situacao: 'pendente', recompoe_id: null, valido_de: hoje, valido_ate: somar(hoje, 900), criado_em: `${hoje}T12:00:00Z`, partes: [] }
    const TITULO = 'Aceitar esta ata pode fechar a pergunta “Quem preside a igreja?”'
    const TEXTO = 'Ela traz Elias Barbosa como Presidente. Se não traz também outro presidente, a pergunta se fecha.'
    const cargo = (dias: number, extra: object = {}) => ({ id: `cargo${dias}`, documento_id: ata.id, ordem: 1, cargo: 'Presidente', pessoa_id: 'pessoa-ficticia', nome: 'Elias Barbosa', inicio: somar(hoje, dias), fim: somar(hoje, 900), ...extra })
    const casos: [string, unknown[], unknown[], string, unknown[], string | null][] = [
      ['a posse já veio', [ata], [cargo(0)], 'outra-pessoa', [NO_PRAZO], TEXTO],
      ['a posse ainda vem', [ata], [cargo(30)], 'outra-pessoa', [NO_PRAZO], `${TEXTO} Isso só acontece no dia da posse, ${br(somar(hoje, 30))}, e só se até lá não chegar outra ata com dúvida.`],
      ['a ata começa antes da pergunta, mas a posse dele é depois: vale a posse, como no banco', [{ ...ata, valido_de: somar(hoje, -5) }], [cargo(-5, { id: 'tes', cargo: 'Tesoureiro', pessoa_id: null }), cargo(0)], 'outra-pessoa', [NO_PRAZO], TEXTO],
      ['a ata começa hoje, mas a posse dele é mais antiga que a da pergunta', [ata], [cargo(-2)], 'outra-pessoa', [NO_PRAZO], null],
      ['ele não está como Presidente', [ata], [cargo(0, { cargo: 'Tesoureiro' })], 'outra-pessoa', [NO_PRAZO], null],
      ['o cargo de nome composto não fecha', [ata], [cargo(0, { cargo: 'Presidente e Pastor Titular' })], 'outra-pessoa', [NO_PRAZO], null],
      ['o nome dele escrito à mão não fecha', [ata], [cargo(0, { pessoa_id: null })], 'outra-pessoa', [NO_PRAZO], null],
      ['o cargo é de outra ata', [ata], [cargo(0, { documento_id: 'outra-ata' })], 'outra-pessoa', [NO_PRAZO], null],
      ['sem pergunta aberta', [ata], [cargo(0)], 'outra-pessoa', [], null],
      ['quem confere é quem tem o acesso: a ata não fecha', [ata], [cargo(0)], 'pessoa-ficticia', [NO_PRAZO], null],
      ['a eleição parcial', [{ ...ata, recompoe_id: 'ata-de-antes' }], [cargo(0)], 'outra-pessoa', [NO_PRAZO], null],
      ['a ata já conferida', [{ ...ata, situacao: 'conferido' }], [cargo(0)], 'outra-pessoa', [NO_PRAZO], null],
    ]
    try {
      for (const [caso, docs, cargos, eu, duvidas, esperado] of casos) {
        documentos = docs
        diretoria = cargos
        lista = () => json(duvidas)
        for (const aba of ['diretoria', 'documentos']) {
          const html = await abrir(aba, eu)
          assert.equal(html.includes(TITULO), esperado !== null, `${caso}, em ${aba}`)
          if (esperado) assert.ok(html.includes(`<span>${esperado}</span>`), `${caso}, em ${aba}`)
        }
      }
    } finally {
      documentos = []
      diretoria = []
    }
  })
})
