// A exclusão a pedido nas telas (23.7, 23.8 e 23.9; issues #213 e #97): a data e a situação vêm do banco, e, com a limpeza dos dados
// desligada (sem `sai_em`), nenhuma frase promete um dia. Quem saiu do COMEP vê uma página só, em qualquer endereço. A recusa de verdade
// é do banco (testes/banco/exclusao_a_pedido.test.ts). Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, describe, it } from 'node:test'
import { createElement as h, type ComponentType, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { MemoryRouter, Route, Routes } from 'react-router'
import type { buscarMinhaConta } from '../../src/dados/perfis.ts'
import type { EtapasDaExclusao, MinhaExclusao, PedidoDeExclusao } from '../../src/dados/privacidade.ts'
import type { ContextoSessao, ValorSessao } from '../../src/estado/contexto.ts'
import {
  avisoDaLista,
  chipDoPedido,
  etapasDoPedido,
  linhasDoPedido,
  NOME_DO_DADO,
  oQueAcontece,
  passosDaRetirada,
  passosDeApagar,
} from '../../src/utilitarios/exclusaoAPedido.ts'
import type { cargaPronta } from './apoio/useCarregarDeMentira.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

const minha = (m: Partial<MinhaExclusao> = {}): MinhaExclusao => ({
  situacao: 'nos_30_dias',
  so_esta_pagina: true,
  nome: 'Daniel Fictício Reis',
  numero: '0047',
  pedido_em: '2027-01-10T10:00:00-03:00',
  responder_ate: '2027-01-25',
  saiu_em: '2027-01-20',
  voltar_ate: '2027-02-18',
  sai_em: null,
  se_pedir_hoje: null,
  limpeza_ligada: false,
  conferindo: false,
  tem_pedido: false,
  sinal_de_volta: null,
  ...m,
})

const doPedido = (m: Partial<EtapasDaExclusao> = {}): EtapasDaExclusao => ({
  id: 'pedido-1',
  pessoa_id: 'p-outra',
  nome: 'Sílvia Fictícia Costa',
  numero: '0052',
  tipo: 'retirada',
  texto: null,
  resposta: null,
  criado_em: '2027-01-02T10:00:00-03:00',
  responder_ate: '2027-01-17',
  respondido_em: '2027-01-08T10:00:00-03:00',
  em_aberto: 0,
  etapa: 'nos_30_dias',
  do_pedido: false,
  tem_pedido: false,
  voltar_ate: '2027-02-06',
  sai_em: null,
  limpeza_ligada: false,
  falta: null,
  apagado_em: null,
  desistiu_em: null,
  pode_parar: true,
  tem_desligamento: true,
  pode_confirmar: false,
  volta_confirmada_em: null,
  respondido_por: 'Rute Fictícia',
  desistiu_por: null,
  como_desistiu: null,
  volta_confirmada_por: null,
  prazo_ate: '2027-02-06',
  saiu_do_comep: true,
  o_que_saiu: [],
  ...m,
})

const DIA = /\d\d\/\d\d\/\d{4}/

describe('sem a data marcada (a limpeza desligada), nenhuma frase promete o dia do apagamento', () => {
  it('os passos de quem ainda está no pedido: com o dia do banco, o dia; sem ele, "quando for marcada"', () => {
    assert.equal(passosDeApagar(true, '2027-02-14')[2].titulo, 'Em 14/02/2027, os dados são apagados')
    const sem = passosDeApagar(true, null)
    assert.equal(sem.length, 3)
    assert.doesNotMatch(JSON.stringify(sem), DIA)
    assert.match(sem[2].detalhe ?? '', /a data aparece em Privacidade quando for marcada/)
    // quem ainda não mandou o pedido não tem pedido para fechar nem para continuar
    assert.doesNotMatch(JSON.stringify(passosDeApagar(false, null)), /pedido de associação|Continuar com o pedido/)
  })

  it('os 5 passos da retirada, antes e depois de pedir', () => {
    const antes = passosDaRetirada(null, true)
    assert.deepEqual(antes.map((p) => p.estado), ['agora', 'depois', 'depois', 'depois', 'depois'])
    assert.equal(antes[4].titulo, 'Depois dos 30 dias, os dados começam a sumir')
    // vale o dia em que a pessoa tocou: o prazo é dela, e não da secretaria (coordenação, 31/12/2026)
    assert.equal(antes[3].detalhe, 'você entra e toca em "Mudei de ideia" dentro dos 30 dias, e a secretaria desfaz a sua saída')
    const depois = passosDaRetirada({ id: 'x', criado_em: '2027-01-10T10:00:00-03:00', responder_ate: '2027-01-25' }, false)
    assert.deepEqual(depois.map((p) => p.estado), ['feito', 'agora', 'depois', 'depois', 'depois'])
    assert.equal(depois[1].titulo, 'A secretaria responde até 25/01/2027')
    assert.equal(depois[4].titulo, 'Depois, os dados saem')
  })

  it('a página dos 30 dias: a data em que saem, ou só até quando dá para voltar atrás', () => {
    assert.deepEqual(oQueAcontece(minha({ sai_em: '2027-02-19', limpeza_ligada: true })), {
      titulo: 'Os seus dados começam a ser apagados em 19/02/2027',
      texto: 'Até lá, nada sai, e dá para voltar atrás.',
      dia: '2027-02-19',
    })
    const sem = oQueAcontece(minha())
    assert.equal(sem.titulo, 'Dá para voltar atrás até 18/02/2027')
    assert.match(sem.texto, /quando for marcada/)
    assert.match(oQueAcontece(minha({ limpeza_ligada: true, conferindo: true })).texto, /A secretaria ainda confere o seu cadastro/)
  })

  it('quem já pediu para voltar espera sem data nenhuma: o pedido vale mesmo que a secretaria demore', () => {
    assert.deepEqual(oQueAcontece(minha({ situacao: 'voltando', voltar_ate: null })), {
      titulo: 'O seu pedido de volta está com a secretaria',
      texto: 'A exclusão foi cancelada: nada é apagado. Você pediu no prazo: a secretaria desfaz o seu desligamento, sem assembleia.',
      dia: null,
    })
  })

  it('depois dos 30 dias: a volta é pela assembleia, e o "nos próximos dias" só com a limpeza ligada', () => {
    const desligada = oQueAcontece(minha({ situacao: 'passou' }))
    assert.match(desligada.texto, /pela assembleia/)
    assert.doesNotMatch(desligada.texto, /próximos dias/)
    assert.match(oQueAcontece(minha({ situacao: 'passou', limpeza_ligada: true })).texto, /nos próximos dias/)
  })
})

describe('a lista da secretaria (23.9)', () => {
  it('as duas linhas de cada situação', () => {
    assert.deepEqual(linhasDoPedido(doPedido({ sai_em: '2027-02-07', limpeza_ligada: true })), [
      'Retirada do consentimento · atendida em 08/01/2027 · nº\u00a00052', // o número nunca vai sozinho para a linha de baixo
      'Os dados saem em 07/02/2027 · até lá, dá para voltar atrás',
    ])
    assert.equal(linhasDoPedido(doPedido())[1], 'Dá para voltar atrás até 06/02/2027 · a data em que os dados saem ainda não foi marcada')
    // com algo por resolver, a linha não promete o dia
    assert.equal(
      linhasDoPedido(doPedido({ falta: 'mandato em vigor', sai_em: '2027-02-07', limpeza_ligada: true }))[1],
      'Dá para voltar atrás até 06/02/2027 · falta resolver: mandato em vigor',
    )
    assert.deepEqual(linhasDoPedido(doPedido({ do_pedido: true, tem_pedido: true, numero: null, sai_em: '2027-02-01', limpeza_ligada: true })), [
      'Desistiu do pedido de associação em 02/01/2027',
      'Os dados saem em 01/02/2027 · não precisa de resposta',
    ])
    assert.match(linhasDoPedido(doPedido({ etapa: 'pendente', responder_ate: '2099-01-17', respondido_em: null }))[1], /^Responder até 17\/01\/2099 · mensalidades em dia$/)
    assert.match(linhasDoPedido(doPedido({ etapa: 'pendente', responder_ate: '2020-01-17', respondido_em: null }))[1], /passou do prazo/)
    assert.equal(
      linhasDoPedido(doPedido({ etapa: 'voltando', voltar_ate: null, desistiu_em: '2027-01-15T10:00:00-03:00' }))[1],
      'Mudou de ideia em 15/01/2027 · desfaça a saída: a pessoa está esperando',
    )
  })

  it('quem deu um sinal de volta: a linha pede para confirmar e, depois, diz o dia; as etapas dizem quem confirmou', () => {
    const voltou = { etapa: 'voltou', voltar_ate: null, pode_parar: false } as const
    const sinal = 'Houve um sinal de volta depois do pedido: nada é apagado'
    assert.equal(linhasDoPedido(doPedido(voltou))[1], sinal)
    assert.equal(linhasDoPedido(doPedido({ ...voltou, pode_confirmar: true }))[1], `${sinal} · confirme com a pessoa se ela fica`)
    const confirmada = doPedido({ ...voltou, volta_confirmada_em: '2027-01-20T10:00:00-03:00', volta_confirmada_por: 'Rute Fictícia' })
    assert.equal(linhasDoPedido(confirmada)[1], `${sinal} · confirmado com a pessoa em 20/01/2027`)
    assert.deepEqual(etapasDoPedido(confirmada).at(-1), { titulo: 'Confirmado com a pessoa em 20/01/2027', detalhe: 'por Rute Fictícia', estado: 'feito' })
    assert.equal(etapasDoPedido(doPedido(voltou)).at(-1)?.titulo, 'Houve um sinal de volta')
  })

  it('o aviso embaixo da lista: "andam sozinhos" só quando nenhum outro espera a secretaria', () => {
    const espera = doPedido({ etapa: 'pendente', limpeza_ligada: true })
    const anda = doPedido({ limpeza_ligada: true })
    assert.deepEqual(avisoDaLista([espera, anda]), [
      '1 pedido espera a resposta.',
      'Os outros andam sozinhos: na data marcada, os dados saem, e a linha muda para "Apagado".',
    ])
    // quem quer voltar, ou deu um sinal de volta por confirmar, espera a secretaria: não anda sozinho
    assert.deepEqual(avisoDaLista([espera, espera, doPedido({ etapa: 'voltando', limpeza_ligada: true })]), ['2 pedidos esperam a resposta.', ''])
    assert.deepEqual(avisoDaLista([espera, doPedido({ etapa: 'voltou', pode_confirmar: true, limpeza_ligada: true })]), ['1 pedido espera a resposta.', ''])
    assert.deepEqual(avisoDaLista([doPedido({ etapa: 'pendente' })]), [
      '1 pedido espera a resposta.',
      'A data em que os dados saem aparece em cada linha quando for marcada.',
    ])
    assert.equal(avisoDaLista([anda]), null)
  })

  it('a retirada fechada sem atender é a de quem desistiu, como antes; a exclusão, "Não atendido"', () => {
    const fechada: PedidoDeExclusao = doPedido({ etapa: 'recusado', resposta: 'Telefonou (fictício).', prazo_ate: null, saiu_do_comep: false })
    assert.equal(chipDoPedido(fechada).texto, 'Desistiu')
    assert.equal(linhasDoPedido(fechada)[1], 'Desistiu em 08/01/2027: nada é apagado · Resposta: Telefonou (fictício).')
    assert.equal(chipDoPedido({ ...fechada, tipo: 'exclusao' }).texto, 'Não atendido')
  })

  it('as etapas, do pedido até os pagamentos', () => {
    const passos = etapasDoPedido(doPedido({ etapa: 'apagado', apagado_em: '2027-02-07T03:00:00-03:00', o_que_saiu: ['foto', 'cpf', 'login'] }))
    assert.deepEqual(
      passos.map((p) => [p.titulo, p.detalhe, p.estado]),
      [
        ['Pediu em 02/01/2027', 'retirada do consentimento, sem motivo', 'feito'],
        ['Atendido em 08/01/2027', 'por Rute Fictícia; desligamento a pedido (Art. 8º, I)', 'feito'],
        ['30 dias para voltar atrás', 'até 06/02/2027; não voltou', 'feito'],
        ['Dados apagados em 07/02/2027', 'a foto, o CPF e o login', 'feito'],
        ['Os pagamentos', 'ficam pelo prazo que a lei contábil manda', 'agora'],
      ],
    )
    // com a limpeza desligada, os dados "saem" sem dia
    const semDia = etapasDoPedido(doPedido()).find((p) => p.titulo.startsWith('Os dados saem'))
    assert.equal(semDia?.titulo, 'Os dados saem')
    assert.equal(semDia?.detalhe, 'a data ainda não foi marcada')
    // a volta para tudo ali
    assert.deepEqual(etapasDoPedido(doPedido({ etapa: 'voltando', voltar_ate: null, desistiu_em: '2027-01-15T10:00:00-03:00' })).at(-1), {
      titulo: 'Desfazer a saída',
      detalhe: 'a pessoa pediu no prazo e está esperando',
      estado: 'agora',
    })
  })

  it('todo tipo de dado que a limpeza apaga tem nome em português', async () => {
    const { readdirSync, readFileSync } = await import('node:fs')
    const pasta = new URL('../../supabase/migrations/', import.meta.url)
    const sql = readdirSync(pasta).filter((a) => a >= '20261222').map((a) => readFileSync(new URL(a, pasta), 'utf8')).join('\n')
    const corpo = sql.slice(sql.lastIndexOf('function interno.limpeza_o_que_sai'))
    const tipos = new Set([...corpo.slice(0, corpo.indexOf('$$;')).matchAll(/^\s*\('(?:todos|associado|nunca_associado|[a-z_]+)',\s*'[^']+',\s*'(?:[^']|'')*',\s*'[^']*',\s*'([a-z_]+)'/gm)].map((m) => m[1]))
    assert.ok(tipos.size > 5, `achou os tipos (${tipos.size})`)
    assert.deepEqual([...tipos].filter((x) => !(x in NOME_DO_DADO)), [])
  })
})

type Telas = {
  PortaoDaExclusao: ComponentType
  Layout: ComponentType
  RetirarConsentimento: ComponentType
  MinhaPrivacidadeAba: ComponentType
  PedidosDeExclusao: ComponentType<{ pedidos: PedidoDeExclusao[]; eu: string; concluir: () => boolean }>
  ContextoSessao: typeof ContextoSessao
  cargaPronta: typeof cargaPronta
  PrivacidadeDoPedido: ComponentType<{ pessoaId: string }>
  ApagarOsMeusDados: ComponentType
  MemoryRouter: typeof MemoryRouter
  Routes: typeof Routes
  Route: typeof Route
}

describe('quem saiu do COMEP vê uma página só', () => {
  let t: Telas
  const globais = globalThis as { window?: unknown }
  before(async () => {
    // o tema e o menu recolhido leem o aparelho: aqui, um sem nada guardado
    globais.window ??= { matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) }
    t = await montar<Telas>(
      'exclusao-a-pedido',
      `export { PortaoDaExclusao } from './src/telas/privacidade/OsSeusDados'
       export { PrivacidadeDoPedido, ApagarOsMeusDados } from './src/telas/privacidade/PrivacidadeDoPedido'
       export { RetirarConsentimento } from './src/telas/privacidade/RetirarConsentimento'
       export { MinhaPrivacidadeAba } from './src/telas/privacidade/Privacidade'
       export { PedidosDeExclusao } from './src/telas/privacidade/PedidosDeExclusao'
       export { Layout } from './src/componentes/Layout'
       export { ContextoSessao } from './src/estado/contexto'
       export { MemoryRouter, Routes, Route } from 'react-router'
       export { cargaPronta } from './testes/unidade/apoio/useCarregarDeMentira'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      {
        'src/estado/useCarregar.ts': 'testes/unidade/apoio/useCarregarDeMentira.ts',
        'src/componentes/AvisoVersaoNova.tsx': 'testes/unidade/apoio/semAvisoDaVersao.ts',
      },
    )
  })

  after(() => delete globais.window)

  function abrir(caminho: string, saiu: MinhaExclusao | null, tela: ReactNode = 'AS OUTRAS TELAS'): string {
    const sessao: ValorSessao = {
      estado: {
        situacao: 'logado',
        sessao: { usuarioId: 'u-ficticio', email: 'pessoa@exemplo.invalido' } as never,
        conta: { tipo: 'ok', conta: { pessoaId: 'p-ficticia', nome: 'Daniel Fictício Reis', perfis: [], igrejasEmQueSouParte: [], saiu } },
      },
      sair: async () => {},
      saindo: false,
      recarregarConta: () => {},
    }
    return renderToStaticMarkup(
      h(
        t.MemoryRouter,
        { initialEntries: [caminho] },
        h(
          t.ContextoSessao.Provider,
          { value: sessao },
          h(t.Routes, null, h(t.Route, { element: h(t.PortaoDaExclusao) }, h(t.Route, { path: '*', element: tela }))),
        ),
      ),
    )
  }

  it('no endereço de sempre, a página dele, com o menu de uma linha; em qualquer outro, nada das outras telas', () => {
    const html = abrir('/painel', minha())
    assert.ok(html.includes('Você saiu do COMEP') && html.includes('Mudei de ideia: quero voltar') && html.includes('Baixar os meus dados (PDF)'))
    assert.ok(!html.includes('Meu pedido') && !html.includes('Módulos') && !html.includes('Meu perfil'), 'o menu só tem "Os seus dados"')
    assert.ok(html.includes('Saiu em 20/01/2027'))
    for (const caminho of ['/meu-perfil', '/meu-pedido', '/ministros', '/configuracoes/termo', '/modulos']) {
      assert.ok(!abrir(caminho, minha()).includes('AS OUTRAS TELAS'), caminho)
    }
  })

  it('depois dos 30 dias, ou já com o pedido de volta, não há botão para voltar', () => {
    for (const situacao of ['passou', 'voltando'] as const) assert.ok(!abrir('/painel', minha({ situacao })).includes('quero voltar'), situacao)
  })

  it('quem não saiu segue para as telas dele', () => assert.equal(abrir('/meu-perfil', null), 'AS OUTRAS TELAS'))

  it('"O que fica guardado" diz tudo o que fica, também no celular, na página dos 30 dias e antes de retirar o consentimento', () => {
    t.cargaPronta.atual = { situacao: 'ok', dados: { nome: 'Daniel Fictício Reis', numero: 47, em_aberto: 0, pedido: null, limpezaLigada: false } }
    const retirar = renderToStaticMarkup(h(t.MemoryRouter, null, h(t.RetirarConsentimento)))
    for (const html of [retirar, abrir('/painel', minha())]) {
      const quadro = /<section class="([^"]*)" aria-labelledby="titulo-fica-guardado">(.*?)<\/section>/s.exec(html)
      assert.ok(quadro, 'o quadro aparece')
      assert.ok(!quadro[1].includes('so-computador'), 'também no celular')
      // as frases aprovadas em 31/12/2026
      for (const fica of [
        'Até o COMEP definir o prazo: o título, as igrejas, as atas e o histórico de mudanças, que guarda também o que estava escrito antes, como um telefone antigo.',
        'Também: as anotações da secretaria (que podem ter um telefone), os aceites do termo e o seu nome nas inscrições em eventos.',
        'Os pagamentos: pelo prazo que a lei contábil manda.',
      ]) assert.ok(quadro[2].includes(fica), fica)
    }
    assert.ok(retirar.includes('a foto, o CPF, o nome dos pais, o telefone, o e-mail e o seu login'))
  })

  it('"O que fica guardado" de quem está só no pedido', () => {
    t.cargaPronta.atual = { situacao: 'ok', dados: { exclusao: minha({ situacao: 'nenhuma', so_esta_pagina: false }), pedido: null, termo: null } }
    const html = abrir('/meu-perfil/privacidade/apagar', null, h(t.ApagarOsMeusDados))
    assert.ok(html.includes('Até o COMEP definir o prazo: as anotações da secretaria (que podem ter um telefone), o aceite do termo e o histórico de mudanças, que guarda também o que estava escrito antes.'))
  })

  it('a aba Privacidade de quem está no pedido: os três botões; depois de pedir, só voltar atrás e baixar', () => {
    const pedido = { id: 'x', situacao: 'enviado', declaracoes_em: '2027-01-05T19:42:00-03:00' }
    const termo = { versao: 2, vale_a_partir: '2027-01-01' }
    const desenhar = (exclusao: MinhaExclusao) => {
      t.cargaPronta.atual = { situacao: 'ok', dados: { exclusao, pedido, termo } }
      return renderToStaticMarkup(h(t.MemoryRouter, null, h(t.PrivacidadeDoPedido, { pessoaId: 'p-ficticia' })))
    }
    const antes = desenhar(minha({ situacao: 'nenhuma', so_esta_pagina: false, saiu_em: null, numero: null }))
    for (const texto of ['Baixar os meus dados (PDF)', '>Corrigir<', '>Apagar os meus dados<', 'Versão 2']) assert.ok(antes.includes(texto), texto)
    assert.ok(!antes.includes('30 dias depois, tudo o que você mandou é apagado'), 'com a limpeza desligada, sem a promessa')
    // o termo de hoje ainda não valia no dia do pedido: a versão não aparece, para não dizer uma errada
    termo.vale_a_partir = '2027-01-06'
    assert.ok(!desenhar(minha({ situacao: 'nenhuma' })).includes('Versão 2'))

    const depois = desenhar(minha({ tem_pedido: true, sai_em: '2027-02-14', limpeza_ligada: true }))
    assert.ok(depois.includes('Os seus dados serão apagados em 14/02/2027.') && depois.includes('Continuar com o pedido'))
    assert.ok(!depois.includes('>Corrigir<') && !depois.includes('>Apagar os meus dados<'))
    assert.ok(!desenhar(minha({ situacao: 'passou', tem_pedido: true })).includes('Continuar com o pedido'))

    const sinal = 'pedido de associação em 23/12/2026'
    const voltou = desenhar(minha({ situacao: 'nenhuma', so_esta_pagina: false, sinal_de_volta: sinal }))
    assert.ok(voltou.includes(`houve um sinal de volta: ${sinal}. Por isso, nada é apagado.`) && voltou.includes('>Apagar os meus dados<'))
    assert.ok(!antes.includes('sinal de volta'))
  })

  it('a aba Privacidade de quem retirou o consentimento e deu um sinal de volta diz o que houve e como sair de novo', () => {
    const p = { aceites: [], pedidos: [], quem_mexeu: [], receber_whatsapp: false, aparecer_aniversariantes: false }
    const desenhar = (sinal_de_volta: string | null) => {
      // a mesma carga serve às três leituras da aba: a lista vazia é a de quem mexeu nos dados
      t.cargaPronta.atual = { situacao: 'ok', dados: Object.assign([], p, { sinal_de_volta }) }
      return renderToStaticMarkup(h(t.MemoryRouter, null, h(t.MinhaPrivacidadeAba)))
    }
    const html = desenhar('aceite do termo em 23/12/2026')
    assert.ok(html.includes('Os seus dados não vão ser apagados.'))
    assert.ok(html.includes('houve um sinal de volta: aceite do termo em 23/12/2026. Por isso, nada é apagado. Se ainda quiser sair, peça de novo nesta página; se quer ficar, confirme com a secretaria.'))
    assert.ok(!desenhar(null).includes('sinal de volta'))
  })

  it('na lista da secretaria, o botão "Confirmado com a pessoa" só para quem falta confirmar', () => {
    const desenhar = (m: Partial<EtapasDaExclusao>) =>
      renderToStaticMarkup(h(t.MemoryRouter, null, h(t.PedidosDeExclusao, { pedidos: [doPedido({ etapa: 'voltou', pode_parar: false, ...m })], eu: 'p-ficticia', concluir: () => true })))
    const falta = desenhar({ pode_confirmar: true })
    assert.ok(falta.includes('>Confirmado com a pessoa<') && !falta.includes('Ver as etapas'))
    const feito = desenhar({ volta_confirmada_em: '2027-01-20T10:00:00-03:00' })
    assert.ok(!feito.includes('>Confirmado com a pessoa<') && feito.includes('Ver as etapas'))
  })
})

describe('"Confirmado com a pessoa" pergunta antes: confirmada uma linha, a lista muda de ordem embaixo do dedo', () => {
  type Modulo = { PedidosDeExclusao: Telas['PedidosDeExclusao']; montarTela: typeof montarTela }
  const fetchDeVerdade = globalThis.fetch
  let m: Modulo
  let gravou: [string, unknown][]
  before(async () => {
    m = await montar<Modulo>(
      'volta-confirmada',
      `export { PedidosDeExclusao } from './src/telas/privacidade/PedidosDeExclusao'
       export { montarTela } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts', 'react-router': 'testes/unidade/apoio/semEndereco.ts' },
    )
  })
  afterEach(() => {
    globalThis.fetch = fetchDeVerdade
  })
  const andar = async () => {
    for (let i = 0; i < 30; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }

  it('o primeiro toque só pergunta, "Não" desiste, o segundo clique do clique duplo não confirma, e o "Confirmar" grava a pessoa da linha', async (t) => {
    gravou = []
    globalThis.fetch = (async (endereco: RequestInfo | URL, init?: RequestInit) => {
      gravou.push([new URL(String(endereco)).pathname, JSON.parse(String(init?.body))])
      return new Response('null', { status: 200, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    const pedidos = [doPedido({ etapa: 'voltou', pode_parar: false, pode_confirmar: true })]
    const tela = m.montarTela(h(m.PedidosDeExclusao, { pedidos, eu: 'p-ficticia', concluir: () => true }))
    t.after(() => tela.desmontar())
    const abre = 'Confirmado com a pessoa'
    const confirma = 'Confirmar — a pessoa fica'

    tela.clicar(tela.botao(abre))
    await andar()
    tela.clicar(tela.botao(confirma), { vez: 2 })
    await andar()
    assert.deepEqual(gravou, [])
    tela.clicar(tela.botao('Não'))
    await andar()
    assert.deepEqual([gravou.length, tela.botoes(confirma).length, tela.botoes(abre).length], [0, 0, 1])

    tela.clicar(tela.botao(abre))
    await andar()
    tela.clicar(tela.botao(confirma))
    await andar()
    assert.deepEqual(gravou, [['/rest/v1/rpc/confirmar_volta', { p_pessoa_id: 'p-outra' }]])
  })
})

describe('a conta de quem entrou pergunta se é a página única', () => {
  const fetchDeVerdade = globalThis.fetch
  afterEach(() => {
    globalThis.fetch = fetchDeVerdade
  })

  /** `minha_exclusao` responde com isto (null: a função não existe ainda; 500: o servidor falhou). */
  async function conta(resposta: { status: number; corpo: unknown }, perfis: string[] = []) {
    const chamadas: string[] = []
    globalThis.fetch = (async (entrada: RequestInfo | URL) => {
      const url = String(entrada instanceof Request ? entrada.url : entrada)
      chamadas.push(url)
      const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } })
      if (url.includes('/rpc/minha_exclusao')) return json(resposta.corpo, resposta.status)
      if (url.includes('/rpc/meus_perfis')) return json(perfis)
      if (url.includes('/pessoas')) return json({ id: 'p-ficticia', nome: 'Daniel Fictício Reis', perfis_acesso: [] })
      return json([])
    }) as typeof fetch
    const { buscarMinhaConta: buscar } = await montar<{ buscarMinhaConta: typeof buscarMinhaConta }>(
      'conta-saiu',
      `export { buscarMinhaConta } from './src/dados/perfis'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
    )
    return { r: await buscar('u-ficticio'), perguntou: chamadas.some((u) => u.includes('minha_exclusao')) }
  }

  it('sem perfil nenhum: pergunta, e guarda a situação de quem saiu', async () => {
    const { r } = await conta({ status: 200, corpo: minha() })
    assert.equal(r.tipo === 'ok' && r.conta.saiu?.situacao, 'nos_30_dias')
  })

  it('quem só está no pedido não cai na página única', async () => {
    const { r } = await conta({ status: 200, corpo: minha({ so_esta_pagina: false }) })
    assert.equal(r.tipo === 'ok' && r.conta.saiu, null)
  })

  it('a pergunta que falhou vira o erro com "Tentar de novo", e não a tela de quem está dentro', async () => {
    const { r } = await conta({ status: 500, corpo: { message: 'falhou', code: 'XX000' } })
    assert.equal(r.tipo, 'erro')
  })
})
