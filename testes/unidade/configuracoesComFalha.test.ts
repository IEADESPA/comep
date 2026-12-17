// As Configurações dizem quando a busca falhou, e o teclado não perde o lugar (issue #179, 17/12/2026): o início avisa o
// que não carregou (o "Falta preencher" não some calado); a reunião mensal não vira "Ainda não escrita." enquanto carrega
// ou sem internet; apagar um número das regras não vira 0; e em As listas o foco acompanha o botão que troca. O teste
// monta as telas e o cliente de verdade, com um servidor e um React de mentira (apoio/reactDeMentira.ts). Dados
// fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import { NAO_FOI_POSSIVEL } from '../../src/utilitarios/mensagemDeErro.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type Modulo = {
  Configuracoes: ComponentType
  ConfigAssembleias: ComponentType
  ConfigRegras: ComponentType
  ConfigListas: ComponentType
  Vencimentos: ComponentType<{ podeEditar: boolean }>
  ContextoSessao: { valor: ValorSessao | null }
  montarTela: typeof montarTela
}
type Pedido = { metodo: string; caminho: string; corpo: Record<string, unknown> | null }

const DADOS = '/rest/v1/dados_comep'
const PAGAMENTO = '/rest/v1/dados_pagamento'
const REGRAS = '/rest/v1/config_assembleias'
const BAIRROS = '/rest/v1/bairros'
const VALORES = '/rest/v1/valores_contribuicao'
const FINANCEIRO = '/rest/v1/config_financeiro'
const CARGA_INICIAL = '/rest/v1/rpc/fim_da_carga_inicial'

const dadosComep = { nome: 'COMEP fictício', sigla: 'COMEP', cnpj: null, endereco_sede: null, whatsapp: null, email: null, reunioes_mensais: 'Toda primeira quinta-feira, às 19h30' }
const regras = {
  anos_mandato: 4, membros_conselho_fiscal: 3, faltas_aviso: 2, faltas_pauta: 3, prazo_pedido_age_dias: 30,
  antecedencia_dias: 30, minutos_segunda_chamada: 30, dia_minimo_ago: 16, meses_ago: [4, 10],
}

describe('as Configurações quando a busca falha, e o teclado', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela>
  const fetchDeVerdade = globalThis.fetch
  let pedidos: Pedido[]
  let respostas: Record<string, unknown>
  /** Os caminhos que respondem com erro. */
  let comErro: string[]
  /** Os que ficam sem resposta. */
  let parados: string[]

  before(async () => {
    globalThis.fetch = (async (endereco: RequestInfo | URL, init?: RequestInit) => {
      const { pathname: caminho, searchParams } = new URL(String(endereco))
      const metodo = init?.method ?? 'GET'
      const corpo = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null
      pedidos.push({ metodo, caminho, corpo })
      if (parados.includes(caminho)) return new Promise<Response>(() => {})
      if (comErro.includes(`interrompida ${caminho}`)) throw new DOMException('Fetch is aborted', 'AbortError')
      const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { 'content-type': 'application/json' } })
      if (comErro.includes(caminho) || comErro.includes(`${metodo} ${caminho}`)) return json({ code: 'XX000', message: 'falha de mentira' }, 500)
      if (caminho === BAIRROS && metodo !== 'GET') {
        const lista = respostas[BAIRROS] as { id: string; nome: string }[]
        const id = searchParams.get('id')?.replace('eq.', '')
        respostas[BAIRROS] = (
          metodo === 'POST' ? [...lista, { id: 'b-acrescentado', nome: String(corpo?.nome) }] : corpo?.arquivado_em ? lista.filter((b) => b.id !== id) : lista.map((b) => (b.id === id ? { ...b, nome: String(corpo?.nome) } : b))
        ).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
      }
      return json(respostas[caminho] ?? (caminho.includes('/rpc/') ? null : []))
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
  })
  beforeEach(async () => {
    pedidos = []
    comErro = []
    parados = []
    respostas = {
      [DADOS]: dadosComep,
      [PAGAMENTO]: [{ pix_tipo: 'cnpj', pix_chave: '11222333000181', pix_nome: 'COMEP fictício', banco: null, agencia: null, conta: null }],
      [REGRAS]: regras,
      [FINANCEIRO]: { dia_vencimento_mensal: 10, dia_vencimento_anual: 30 },
      [BAIRROS]: ['Altamira', 'Centro', 'Liberdade', 'Nova Vida', 'Primavera', 'Rio Verde', 'União'].map((nome, i) => ({ id: `b${i}`, nome })),
      '/rest/v1/titulos_ministeriais': [{ id: 't1', nome: 'Pastor(a)', ordem: 10 }],
    }
    // a cada teste, o aplicativo carregado do zero (os Dados do COMEP ficam na memória dele)
    m = await montar<Modulo>(
      'configuracoes-com-falha',
      `export { Configuracoes, ConfigAssembleias, ConfigRegras } from './src/telas/administracao/Configuracoes'
       export { ConfigListas } from './src/telas/administracao/ConfigListas'
       export { Vencimentos } from './src/telas/financeiro/ConfigFinanceiro'
       export { ContextoSessao } from './src/estado/contexto'
       export { montarTela } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts' },
    )
    m.ContextoSessao.valor = {
      estado: { situacao: 'logado', sessao: { usuarioId: 'u-ficticio', email: 'presidencia@exemplo.invalido' } as never, conta: { tipo: 'ok', conta: { pessoaId: 'p-ficticia', nome: 'Irmã Fictícia', perfis: ['presidencia'] } } },
      sair: async () => {},
      saindo: false,
      recarregarConta: () => {},
    }
  })
  afterEach(() => tela.desmontar())

  const andar = async () => {
    for (let i = 0; i < 30; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }
  async function abrir(pagina: ComponentType) {
    tela = m.montarTela(h(pagina))
    await andar()
  }
  async function tocar(botao: string) {
    tela.tocar(tela.botao(botao))
    await andar()
  }

  describe('o início, em cartões (C3)', () => {
    it('os dados do COMEP que não chegaram: avisa, com o "Tentar de novo", e os cartões continuam', async () => {
      comErro = [DADOS]
      await abrir(m.Configuracoes)
      assert.ok(tela.texto().includes(`Não carregou: os dados do COMEP. ${NAO_FOI_POSSIVEL}`), tela.texto())
      assert.ok(tela.texto().includes('Regras do estatuto'), 'os cartões ficam')
      assert.ok(!tela.texto().includes('Falta preencher'))
      // a internet voltou
      comErro = []
      await tocar('Tentar de novo')
      assert.ok(!tela.texto().includes('Não carregou'), tela.texto())
      assert.ok(tela.texto().includes('Falta preencher'), tela.texto())
    })

    it('sem internet: diz tudo o que não carregou, cada coisa uma vez', async () => {
      comErro = [DADOS, PAGAMENTO, CARGA_INICIAL, '/rest/v1/titulos_ministeriais', BAIRROS, VALORES, FINANCEIRO]
      await abrir(m.Configuracoes)
      assert.ok(tela.texto().includes('Não carregou: os dados do COMEP, os dados para pagar, a data da carga inicial, as listas e a mensalidade.'), tela.texto())
      assert.ok(tela.texto().includes('Assembleias e reuniões'), 'os cartões ficam')
    })

    it('um dos dois da mensalidade, ou uma das duas listas, já avisa', async () => {
      comErro = [BAIRROS, FINANCEIRO]
      await abrir(m.Configuracoes)
      assert.ok(tela.texto().includes('Não carregou: as listas e a mensalidade.'), tela.texto())
    })

    it('a busca interrompida pelo navegador diz "tente de novo", e não "pode ter sido gravado"', async () => {
      comErro = [`interrompida ${CARGA_INICIAL}`]
      await abrir(m.Configuracoes)
      assert.ok(tela.texto().includes(`Não carregou: a data da carga inicial. ${NAO_FOI_POSSIVEL}`), tela.texto())
    })

    it('tudo chegou: nenhum aviso de falha', async () => {
      await abrir(m.Configuracoes)
      assert.equal(tela.botoes('Tentar de novo').length, 0)
      assert.ok(tela.texto().includes('Falta preencher') && tela.texto().includes('dia 10'), tela.texto())
    })
  })

  describe('a reunião mensal, em Assembleias e reuniões (C2)', () => {
    const NAO_ESCRITA = 'Ainda não escrita.'

    it('enquanto carrega, não diz que ela não foi escrita', async () => {
      parados = [DADOS]
      await abrir(m.ConfigAssembleias)
      assert.ok(!tela.texto().includes(NAO_ESCRITA), tela.texto())
      assert.ok(tela.texto().includes('Carregando…'), tela.texto())
    })

    it('se falhar: o erro com o "Tentar de novo"; depois, a reunião escrita', async () => {
      comErro = [DADOS]
      await abrir(m.ConfigAssembleias)
      assert.ok(!tela.texto().includes(NAO_ESCRITA), tela.texto())
      assert.ok(tela.texto().includes(NAO_FOI_POSSIVEL), tela.texto())
      comErro = []
      await tocar('Tentar de novo')
      assert.ok(tela.texto().includes('Toda primeira quinta-feira, às 19h30 O dia e o horário aparecem no site'), tela.texto())
    })

    it('se não foi escrita mesmo, continua dizendo', async () => {
      respostas[DADOS] = { ...dadosComep, reunioes_mensais: null }
      await abrir(m.ConfigAssembleias)
      assert.ok(tela.texto().includes(NAO_ESCRITA), tela.texto())
    })
  })

  describe('os números das regras (C4)', () => {
    const gravados = () => pedidos.filter((p) => p.caminho === REGRAS && p.metodo === 'PATCH').map((p) => p.corpo)

    it('apagar o número deixa o campo vazio, e o vazio não é gravado', async () => {
      await abrir(m.ConfigAssembleias)
      for (const rotulo of ['Antecedência mínima', 'Minutos até a 2ª chamada', 'A AGO pode ser a partir do dia']) {
        assert.notEqual(tela.campo(rotulo).props.value, '')
        tela.escrever(tela.campo(rotulo), '')
        await andar()
        assert.equal(tela.campo(rotulo).props.value, '', rotulo)
        assert.equal(tela.campo(rotulo).props.required, true, `${rotulo}: o navegador pede para preencher`)
      }
      tela.enviar()
      await andar()
      assert.deepEqual(gravados(), [])
    })

    it('o 0 escrito vale onde a regra aceita (antecedência e 2ª chamada), e o número novo é gravado', async () => {
      await abrir(m.ConfigAssembleias)
      assert.deepEqual(['Antecedência mínima', 'Minutos até a 2ª chamada', 'A AGO pode ser a partir do dia'].map((r) => tela.campo(r).props.min), [0, 0, 1])
      tela.escrever(tela.campo('Antecedência mínima'), '')
      await andar()
      tela.escrever(tela.campo('Antecedência mínima'), '0')
      await andar()
      tela.escrever(tela.campo('Minutos até a 2ª chamada'), '45')
      await andar()
      tela.enviar()
      await andar()
      assert.deepEqual(gravados(), [{ ...regras, antecedencia_dias: 0, minutos_segunda_chamada: 45 }])
    })

    it('o campo vazio não acende o aviso das faltas invertidas; o número trocado, sim', async () => {
      const INVERTIDAS = 'As faltas para avisar o associado não podem ser mais'
      await abrir(m.ConfigRegras)
      tela.escrever(tela.campo('Faltas seguidas às assembleias para homologar'), '')
      await andar()
      assert.ok(!tela.texto().includes(INVERTIDAS), tela.texto())
      tela.escrever(tela.campo('Faltas seguidas às assembleias para homologar'), '1')
      await andar()
      assert.ok(tela.texto().includes(INVERTIDAS), tela.texto())
    })
  })

  describe('As listas só com o teclado (C5)', () => {
    beforeEach(() => abrir(m.ConfigListas))
    /** A linha (o <li>) que tem este texto. */
    const linha = (texto: string) => tela.achar((n) => n.tipo === 'li' && JSON.stringify(n.filhos).includes(texto))

    it('ao abrir a tela, ninguém rouba o foco', () => {
      assert.equal(tela.foco, null)
    })

    it('"+ Novo" leva ao campo; "Cancelar" e "Adicionar" devolvem o foco ao "+ Novo"', async () => {
      await tocar('Novo em Bairros')
      assert.equal(tela.foco, 'Nome do bairro')
      await tocar('Cancelar')
      assert.equal(tela.foco, 'Novo em Bairros')
      await tocar('Novo em Bairros')
      tela.escrever(tela.campo('Nome do bairro'), 'Bairro Fictício')
      await andar()
      tela.enviar()
      await andar()
      assert.ok(tela.texto().includes('"Bairro Fictício" adicionado.'), tela.texto())
      assert.equal(tela.foco, 'Novo em Bairros')
    })

    it('"Mudar" leva ao nome; "Cancelar" e "Salvar" devolvem o foco ao item', async () => {
      await tocar('Mudar Centro')
      assert.equal(tela.foco, 'Nome')
      await tocar('Cancelar')
      assert.equal(tela.foco, 'Mudar Centro')
      await tocar('Mudar Centro')
      tela.escrever(tela.campo('Nome'), 'Centro Novo')
      await andar()
      tela.enviar()
      await andar()
      assert.equal(tela.foco, 'Mudar Centro Novo')
      assert.equal(linha('Alteração salva.').length, 1, 'a mensagem fica na linha do item')
    })

    it('a gravação que falhou: o foco volta ao botão, o que foi escrito fica e o erro aparece junto', async () => {
      comErro = [`PATCH ${BAIRROS}`, `POST ${BAIRROS}`]
      await tocar('Mudar Centro')
      tela.escrever(tela.campo('Nome'), 'Centro Novo')
      await andar()
      await tocar('Salvar')
      assert.equal(tela.foco, 'Salvar')
      assert.equal(tela.campo('Nome').props.value, 'Centro Novo')
      assert.equal(linha(NAO_FOI_POSSIVEL).length, 1, 'o erro fica na linha do item')
      await tocar('Cancelar')
      await tocar('Novo em Bairros')
      tela.escrever(tela.campo('Nome do bairro'), 'Outro')
      await andar()
      await tocar('Adicionar')
      assert.equal(tela.foco, 'Adicionar')
      assert.ok(tela.texto().includes(NAO_FOI_POSSIVEL), tela.texto())
    })

    it('"Arquivar" pergunta com o foco no "Não" (a tecla segurada não arquiva); o "Não" volta ao "Arquivar"', async () => {
      await tocar('Arquivar Centro')
      assert.equal(tela.foco, 'Não')
      await tocar('Não')
      assert.equal(tela.foco, 'Arquivar Centro')
      assert.equal(pedidos.filter((p) => p.metodo === 'PATCH').length, 0)
    })

    it('o item arquivado sai da lista: o foco vai para o título da lista, pela linha e pelo "Mudar"', async () => {
      await tocar('Arquivar Centro')
      await tocar('Confirmar — Arquivar Centro')
      assert.equal(tela.botoes('Mudar Centro').length, 0)
      assert.ok(tela.texto().includes('"Centro" arquivado.'), tela.texto())
      assert.equal(tela.foco, 'Bairros')
      await tocar('Mudar Liberdade')
      await tocar('Arquivar Liberdade')
      await tocar('Confirmar — Arquivar Liberdade')
      assert.equal(tela.botoes('Mudar Liberdade').length, 0)
      assert.equal(tela.foco, 'Bairros')
    })

    it('o item mudado que sairia dos 6 da vista continua à vista, com a mensagem e o foco, até o "Ver os 7" ou o "Ver menos"', async () => {
      await tocar('Mudar Altamira')
      tela.escrever(tela.campo('Nome'), 'Zona Nova')
      await andar()
      tela.enviar()
      await andar()
      assert.equal(tela.foco, 'Mudar Zona Nova')
      assert.equal(linha('Alteração salva.').length, 1)
      await tocar('Ver os 7')
      await tocar('Ver menos')
      assert.equal(tela.botoes('Mudar Zona Nova').length, 0)
    })

    it('"Ver os 7" e "Ver menos" ficam com o foco, mesmo depois de mudar um item', async () => {
      await tocar('Ver os 7')
      await tocar('Mudar União')
      await tocar('Cancelar')
      assert.equal(tela.foco, 'Mudar União')
      await tocar('Ver menos')
      assert.equal(tela.foco, 'Ver os 7')
      await tocar('Ver os 7')
      assert.equal(tela.foco, 'Ver menos')
    })

    it('a lista que não se atualizou depois de gravar: continua na tela, com o "Alteração salva." e o aviso', async () => {
      await tocar('Mudar Centro')
      comErro = [`GET ${BAIRROS}`]
      tela.enviar()
      await andar()
      assert.ok(tela.texto().includes('Alteração salva.') && tela.texto().includes('A tela não se atualizou.'), tela.texto())
      assert.equal(tela.foco, 'Mudar Centro')
    })
  })

  it('os Vencimentos dizem o que a diretoria decidiu, e não "padrão provisório" (C6)', async () => {
    tela = m.montarTela(h(m.Vencimentos, { podeEditar: true }))
    await andar()
    const texto = tela.texto().replace(/\s+/g, ' ')
    assert.ok(texto.includes('A diretoria decidiu: a mensalidade vence no dia 10, e a anuidade, na data da AGO que abre o exercício.'), texto)
    assert.ok(texto.includes('Convocada a AGO de abril, a anuidade passa a vencer na data dela: o associado tem os dias do edital para pagar.'), texto)
    assert.doesNotMatch(texto, /provisório|pergunta 18|14\/11/)
  })
})
