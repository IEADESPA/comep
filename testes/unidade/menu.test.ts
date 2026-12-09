// Telas novas (Fase 5.5): o menu de cada módulo ("o módulo toma a coluna", aprovado em 18/11/2026).
// Cada função liga a um endereço que existe; o endereço aberto acende a função certa. Rodar: npm test
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { funcoesVisiveis, ITENS_MENU, itensVisiveis, localizar, MODULOS, trilhaDe } from '../../src/componentes/menu.ts'
import { iniciaisDe, numeroDoRegistro } from '../../src/utilitarios/formatos.ts'

const onde = (caminho: string) => {
  const l = localizar(caminho)
  return l ? [l.modulo.chave, l.funcao?.chave ?? null, l.subfuncao?.titulo ?? null] : null
}

describe('o menu do módulo', () => {
  it('cada módulo e cada função usam um item do menu que existe', () => {
    for (const m of MODULOS) {
      assert.ok(ITENS_MENU.some((i) => i.caminho === m.item), m.titulo)
      for (const f of m.funcoes) {
        if (f.item) assert.ok(ITENS_MENU.some((i) => i.caminho === f.item), `${m.titulo} › ${f.titulo}`)
      }
    }
  })

  it('Ministros e inscrições: a ficha é de Ministros; o cadastro, as correções e os pedidos têm a função própria', () => {
    assert.deepEqual(onde('/ministros'), ['ministros', 'ministros', null])
    assert.deepEqual(onde('/ministros/0a1b'), ['ministros', 'ministros', null])
    assert.deepEqual(onde('/ministros/0a1b/acesso'), ['ministros', 'ministros', null])
    assert.deepEqual(onde('/ministros/novo'), ['ministros', 'cadastrar', null])
    assert.deepEqual(onde('/ministros/correcoes'), ['ministros', 'correcoes', null])
    assert.deepEqual(onde('/inscricoes'), ['ministros', 'pedidos', null])
    assert.deepEqual(onde('/inscricoes/9z'), ['ministros', 'pedidos', null])
  })

  it('as subfunções: a mais específica acende', () => {
    assert.deepEqual(onde('/financeiro/contribuicoes'), ['financeiro', 'contribuicoes', 'Situação dos ministros'])
    assert.deepEqual(onde('/financeiro/contribuicoes/cobrancas'), ['financeiro', 'contribuicoes', 'Cobranças do ano'])
    assert.deepEqual(onde('/financeiro/caixa'), ['financeiro', 'caixa', 'Lançamentos'])
    assert.deepEqual(onde('/financeiro/caixa/contas'), ['financeiro', 'caixa', 'Contas e saldos'])
    assert.deepEqual(onde('/financeiro/prestacao/mes-a-mes'), ['financeiro', 'prestacao', 'Mês a mês'])
    assert.deepEqual(onde('/financeiro/orcamento/plano'), ['financeiro', 'orcamento', 'Plano anual de trabalho'])
  })

  it('o recibo (rodada 39): a página do ministro e o recibo na tesouraria acendem Situação dos ministros', () => {
    assert.deepEqual(onde('/financeiro/contribuicoes/ministros/abc'), ['financeiro', 'contribuicoes', 'Situação dos ministros'])
    assert.deepEqual(onde('/financeiro/recibos/abc'), ['financeiro', 'contribuicoes', 'Situação dos ministros'])
  })

  it('o recibo da igreja (rodada 43): na tesouraria acende Caixa › Modelos exclusivos; a tesouraria da igreja vê Minha igreja', () => {
    assert.deepEqual(onde('/financeiro/caixa/modelos/recibos/abc'), ['financeiro', 'caixa', 'Modelos exclusivos'])
    assert.equal(
      trilhaDe('/financeiro/caixa/modelos/recibos/abc', localizar('/financeiro/caixa/modelos/recibos/abc'), 'Modelos exclusivos › Recibo'),
      'Início › Financeiro › Caixa › Modelos exclusivos › Recibo',
    )
    assert.equal(trilhaDe('/minha-igreja/recibos', null, 'Recibos'), 'Minha igreja › Recibos')
    assert.equal(trilhaDe('/minha-igreja/recibos/quem-ve', null, 'Recibos › Quem vê'), 'Minha igreja › Recibos › Quem vê')
    const caminhos = (perfis: Parameters<typeof itensVisiveis>[0]) => itensVisiveis(perfis).map((i) => i.caminho)
    assert.ok(caminhos(['ministro', 'tesouraria_igreja']).includes('/minha-igreja'), 'a tesouraria da igreja entra em Minha igreja')
    assert.ok(!caminhos(['ministro']).includes('/minha-igreja'), 'o ministro comum, não')
  })

  it('a trilha do alto: a subfunção, ou o fim que a tela põe no lugar dela (rodada 39)', () => {
    const trilha = (caminho: string, fim: string | null = null) => trilhaDe(caminho, localizar(caminho), fim)
    assert.equal(trilha('/financeiro/contribuicoes/ministros/abc'), 'Início › Financeiro › Contribuições › Situação dos ministros')
    assert.equal(
      trilha('/financeiro/recibos/abc', 'Ev. Samuel Araújo Pinto › Recibo'),
      'Início › Financeiro › Contribuições › Ev. Samuel Araújo Pinto › Recibo',
    )
    assert.equal(trilha('/financeiro/recibos/abc'), 'Início › Financeiro › Contribuições › Situação dos ministros')
    assert.equal(trilha('/configuracoes/dados', 'Dados do COMEP'), 'Início › Administração › Configurações › Dados do COMEP')
    assert.equal(trilha('/configuracoes'), 'Início › Administração › Configurações')
    assert.equal(trilhaDe('/minhas-mensalidades/recibos/abc', null, 'Recibo'), 'Minhas mensalidades › Recibo')
    assert.equal(trilhaDe('/meu-perfil', null), 'Meu perfil')
    assert.equal(trilhaDe('/meu-perfil/igreja', null, 'Minha igreja'), 'Meu perfil › Minha igreja')
  })

  it('o começo do módulo (que leva à primeira função) já é do módulo, sem função acesa', () => {
    assert.deepEqual(onde('/financeiro'), ['financeiro', null, null])
    assert.deepEqual(onde('/patrimonio'), ['patrimonio', null, null])
    assert.deepEqual(onde('/patrimonio/emprestimos/5'), ['patrimonio', 'pedidos', null])
  })

  it('assembleias: os pedidos de AGE e as faltas não se confundem com uma assembleia aberta', () => {
    assert.deepEqual(onde('/assembleias/abc/presenca'), ['assembleias', 'encontros', null])
    assert.deepEqual(onde('/assembleias/pedidos/7'), ['assembleias', 'pedidos', null])
    assert.deepEqual(onde('/assembleias/faltas'), ['assembleias', 'faltas', null])
    assert.deepEqual(onde('/assembleias/presenca/abc/portaria'), ['assembleias', 'presenca', null])
    assert.deepEqual(onde('/assembleias/conducao/abc'), ['assembleias', 'conducao', null])
    assert.deepEqual(onde('/assembleias/fechamento'), ['assembleias', 'fechamento', null])
  })

  it('fora dos módulos: Início, Módulos, Meu perfil e as telas pessoais ficam com o menu curto', () => {
    for (const caminho of ['/painel', '/modulos', '/meu-perfil', '/meu-perfil/senha', '/minha-credencial', '/minhas-mensalidades', '/minha-igreja/agenda', '/meu-pedido']) {
      assert.equal(localizar(caminho), null, caminho)
    }
  })

  it('cada um vê só as funções do seu perfil', () => {
    const financeiro = MODULOS.find((m) => m.chave === 'financeiro')!
    assert.ok(funcoesVisiveis(financeiro, ['tesouraria']).some((f) => f.chave === 'comprovantes'))
    assert.ok(!funcoesVisiveis(financeiro, ['conselho_fiscal']).some((f) => f.chave === 'comprovantes'))
    assert.equal(funcoesVisiveis(financeiro, ['ministro']).length, 0)

    const assembleias = MODULOS.find((m) => m.chave === 'assembleias')!
    assert.deepEqual(
      funcoesVisiveis(assembleias, ['ministro']).map((f) => f.chave),
      ['encontros', 'pedidos'],
    )
    // parte 14: presença, condução e fechamento entram como funções (as 7 do desenho)
    assert.deepEqual(
      funcoesVisiveis(assembleias, ['secretaria']).map((f) => f.chave),
      ['encontros', 'preparar', 'presenca', 'conducao', 'fechamento', 'faltas', 'pedidos'],
    )

    const patrimonio = MODULOS.find((m) => m.chave === 'patrimonio')!
    assert.ok(funcoesVisiveis(patrimonio, ['presidente_igreja']).some((f) => f.chave === 'pedir'))
    assert.ok(!funcoesVisiveis(patrimonio, ['conselho_fiscal']).some((f) => f.chave === 'pedir'))

    const administracao = MODULOS.find((m) => m.chave === 'administracao')!
    assert.deepEqual(
      funcoesVisiveis(administracao, ['tesouraria']).map((f) => f.chave),
      ['configuracoes'],
    )
  })

  it('as funções das Assembleias com os nomes e os ícones do desenho (rodada 15; revisão da parte 14, achado 10)', () => {
    const assembleias = MODULOS.find((m) => m.chave === 'assembleias')!
    assert.deepEqual(
      assembleias.funcoes.map((f) => [f.titulo, f.icone]),
      [
        ['Assembleias', 'assembleia'],
        ['Preparar', 'pedido'],
        ['Presença', 'qr'],
        ['Condução', 'votar'],
        ['Fechamento e ata', 'check'],
        ['Faltas e justificativas', 'alerta'],
        ['Pedidos de AGE', 'aviso'],
      ],
    )
  })

  it('as subfunções com perfis próprios: o Caixa › Modelos exclusivos é da tesouraria e da presidência (D-07)', () => {
    const financeiro = MODULOS.find((m) => m.chave === 'financeiro')!
    const subsDoCaixa = (perfis: Parameters<typeof funcoesVisiveis>[1]) =>
      (funcoesVisiveis(financeiro, perfis).find((f) => f.chave === 'caixa')?.subfuncoes ?? []).map((s) => s.caminho)
    assert.ok(subsDoCaixa(['tesouraria']).includes('/financeiro/caixa/modelos'))
    assert.ok(subsDoCaixa(['presidencia']).includes('/financeiro/caixa/modelos'))
    // o Conselho Fiscal vê o Caixa (só leitura), mas não a subfunção de receber o pagamento
    assert.ok(subsDoCaixa(['conselho_fiscal']).includes('/financeiro/caixa'))
    assert.ok(!subsDoCaixa(['conselho_fiscal']).includes('/financeiro/caixa/modelos'))
    // a lista do módulo não muda (a cópia filtrada é só de quem vê)
    assert.ok(financeiro.funcoes.find((f) => f.chave === 'caixa')!.subfuncoes!.some((s) => s.caminho === '/financeiro/caixa/modelos'))
  })
})

describe('as correções da igreja e as mudanças das igrejas (rodadas 33, 35 e 36)', () => {
  it('Para conferir abre em 3 subfunções, cada uma com a sua contagem; a análise da igreja nova fica em Igrejas novas', () => {
    assert.deepEqual(onde('/igrejas/conferir'), ['igrejas', 'conferir', 'Igrejas novas'])
    assert.deepEqual(onde('/igrejas/conferir/8f1d2c3b-0000-4000-8000-000000000001'), ['igrejas', 'conferir', 'Igrejas novas'])
    assert.deepEqual(onde('/igrejas/conferir/documentos'), ['igrejas', 'conferir', 'Documentos'])
    assert.deepEqual(onde('/igrejas/conferir/correcoes'), ['igrejas', 'conferir', 'Correções da igreja'])
    assert.deepEqual(onde('/igrejas/conferir/correcoes/8f1d2c3b-0000-4000-8000-000000000001'), ['igrejas', 'conferir', 'Correções da igreja'])
    const conferir = MODULOS.find((m) => m.chave === 'igrejas')!.funcoes.find((f) => f.chave === 'conferir')!
    assert.deepEqual(
      conferir.subfuncoes!.map((s) => s.pendencia),
      ['igrejasNovas', 'igrejasDocumentos', 'igrejasCorrecoes'],
    )
  })

  it('o pedido do ministro com documento se confere dentro de Correções pedidas', () => {
    assert.deepEqual(onde('/ministros/correcoes/8f1d2c3b-0000-4000-8000-000000000001'), ['ministros', 'correcoes', null])
  })

  it('"Mudanças das igrejas" só para a secretaria e a presidência, entre Correções pedidas e Cadastrar ministro', () => {
    const ministros = MODULOS.find((m) => m.chave === 'ministros')!
    assert.deepEqual(onde('/ministros/mudancas'), ['ministros', 'mudancas', null])
    assert.deepEqual(
      funcoesVisiveis(ministros, ['secretaria']).map((f) => f.chave),
      ['ministros', 'pedidos', 'correcoes', 'mudancas', 'cadastrar'],
    )
    assert.equal(funcoesVisiveis(ministros, ['tesouraria']).some((f) => f.chave === 'mudancas'), false)
  })
})

describe('a tabela dos ministros', () => {
  it('as iniciais deixam de fora o título abreviado', () => {
    assert.equal(iniciaisDe('Pr. Marcos Antônio Lima'), 'ML')
    assert.equal(iniciaisDe('Ana'), 'A')
    assert.equal(iniciaisDe('  ev.  Samuel Pires '), 'SP')
  })

  it('o nº de registro com quatro algarismos', () => {
    assert.equal(numeroDoRegistro(42), '0042')
    assert.equal(numeroDoRegistro(12345), '12345')
  })
})
