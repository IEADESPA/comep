// Configurações em cartões (configuracoes-2, 32.2, rodada 38): os resumos dos cartões do início, o aviso do que falta,
// a contagem de quem usa cada item de As listas e as linhas do rodapé do site (a prévia "Como aparece no site").
// Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ValorContribuicao } from '../../src/dados/configuracoes.ts'
import {
  faltasDosDados,
  juntarComE,
  linhasDoRodape,
  linhasDoRodapeDoSite,
  nomeESigla,
  ordenarPorUso,
  posicaoNaLista,
  resumoDaCarga,
  resumoDaMensalidade,
  resumoDasListas,
  resumoDosDados,
  textoDeUsos,
  textoDoAviso,
} from '../../src/utilitarios/configuracoes.ts'

const vazio = {
  nome: 'Conselho de Ministros Evangélicos de Parauapebas',
  sigla: 'COMEP',
  cnpj: null,
  endereco_sede: null,
  telefone: null,
  whatsapp: null,
  email: null,
  instagram: null,
  facebook: null,
  youtube: null,
  reunioes_mensais: null,
}

function valor(categoria: ValorContribuicao['categoria'], tipo: ValorContribuicao['tipo'], v: number, desde: string): ValorContribuicao {
  return {
    id: `${categoria}-${tipo}-${desde}`,
    categoria,
    tipo,
    valor: v,
    vigente_desde: desde,
    aprovado_em_assembleia: null,
    ata: null,
    observacao: null,
  } as ValorContribuicao
}

describe('juntarComE', () => {
  it('junta como se fala', () => {
    assert.equal(juntarComE([]), '')
    assert.equal(juntarComE(['o CNPJ']), 'o CNPJ')
    assert.equal(juntarComE(['o CNPJ', 'a sede']), 'o CNPJ e a sede')
    assert.equal(juntarComE(['o CNPJ', 'a sede', 'o logotipo']), 'o CNPJ, a sede e o logotipo')
  })
})

describe('o cartão Dados do COMEP', () => {
  it('diz o que falta, na ordem da tela; o espaço em branco conta como vazio', () => {
    assert.deepEqual(faltasDosDados(vazio), ['o CNPJ', 'a sede', 'o WhatsApp', 'o e-mail'])
    assert.deepEqual(
      faltasDosDados({ ...vazio, cnpj: '11222333000181', endereco_sede: '   ', whatsapp: '(94) 9 0000-0000', email: 'secretaria@comep.exemplo' }),
      ['a sede'],
    )
  })

  it('o resumo: o que falta, ou o que há quando está tudo preenchido', () => {
    assert.equal(resumoDosDados(['o CNPJ', 'a sede']), 'Falta o CNPJ e a sede')
    assert.equal(resumoDosDados(['o CNPJ', 'a sede', 'o WhatsApp']), 'Falta o CNPJ, a sede e o WhatsApp')
    assert.equal(resumoDosDados([]), 'O nome, o contato e as redes')
  })
})

describe('o aviso laranja do alto', () => {
  it('conta as coisas que faltam e some quando não falta nada', () => {
    assert.equal(textoDoAviso([]), null)
    assert.deepEqual(textoDoAviso(['os dados do COMEP (a secretaria preenche)']), {
      inicio: 'Falta 1 coisa:',
      resto: 'os dados do COMEP (a secretaria preenche).',
    })
    assert.deepEqual(textoDoAviso(['os dados do COMEP (a secretaria preenche)', 'os dados para pagar']), {
      inicio: 'Faltam 2 coisas:',
      resto: 'os dados do COMEP (a secretaria preenche) e os dados para pagar.',
    })
  })
})

describe('o cartão Carga inicial dos associados', () => {
  it('aberta até a data; depois, terminou; sem data, fechada', () => {
    assert.deepEqual(resumoDaCarga('2026-12-10', '2026-12-01'), { texto: 'Até 10/12/2026 · só a presidência muda', aberta: true })
    assert.deepEqual(resumoDaCarga('2026-12-10', '2026-12-10'), { texto: 'Até 10/12/2026 · só a presidência muda', aberta: true })
    assert.deepEqual(resumoDaCarga('2026-12-10', '2026-12-11'), { texto: 'Terminou em 10/12/2026 · só a presidência muda', aberta: false })
    assert.deepEqual(resumoDaCarga(null, '2026-12-01'), { texto: 'Fechada · só a presidência muda', aberta: false })
  })
})

describe('o cartão As listas', () => {
  it('quantos títulos e quantos bairros', () => {
    assert.equal(resumoDasListas(8, 24), 'Títulos de ministro (8) e bairros (24)')
  })
})

describe('o cartão Mensalidade e vencimentos', () => {
  // o real vem com o espaço que não quebra (R$ 20,00, com o U+00A0), para o valor não se partir na linha
  const resumo = (...args: Parameters<typeof resumoDaMensalidade>) => resumoDaMensalidade(...args).replaceAll('\u00a0', ' ')
  const valores = [
    valor('presidente_igreja', 'mensal', 40, '2027-01-01'),
    valor('nao_presidente', 'mensal', 20, '2027-01-01'),
    valor('nao_presidente', 'anual', 200, '2027-01-01'),
  ]

  it('a mensalidade de quem não preside igreja que vale hoje, o dia do vencimento e a taxa de inscrição', () => {
    assert.equal(resumo(valores, 10, '2027-02-01'), 'R$ 20,00 · dia 10 · taxa de inscrição')
  })

  it('antes de valer, diz desde quando (de 03/12 a 31/12/2026, nenhum valor vale ainda)', () => {
    assert.equal(resumo(valores, 10, '2026-12-03'), 'R$ 20,00 desde 01/01/2027 · dia 10 · taxa de inscrição')
  })

  it('o valor novo, quando chega, toma o lugar do antigo', () => {
    const comNovo = [...valores, valor('nao_presidente', 'mensal', 25, '2028-01-01')]
    assert.equal(resumo(comNovo, 10, '2027-06-01'), 'R$ 20,00 · dia 10 · taxa de inscrição')
    assert.equal(resumo(comNovo, 10, '2028-01-01'), 'R$ 25,00 · dia 10 · taxa de inscrição')
  })

  it('sem valor nem dia, fica só o que o cartão guarda', () => {
    assert.equal(resumo([], null, '2026-12-03'), 'taxa de inscrição')
  })
})

describe('As listas: quantos usam', () => {
  it('no singular, no plural e nenhum', () => {
    assert.equal(textoDeUsos(14, 'titulos_ministeriais'), '14 ministros')
    assert.equal(textoDeUsos(1, 'titulos_ministeriais'), '1 ministro')
    assert.equal(textoDeUsos(0, 'titulos_ministeriais'), 'nenhum ministro')
    assert.equal(textoDeUsos(6, 'bairros'), '6 igrejas')
    assert.equal(textoDeUsos(1, 'bairros'), '1 igreja')
    assert.equal(textoDeUsos(0, 'bairros'), 'nenhuma igreja')
  })

  it('o mais usado primeiro; no empate, pelo nome (com acento no lugar certo)', () => {
    const itens = [
      { id: 'a', nome: 'Primavera' },
      { id: 'b', nome: 'Centro' },
      { id: 'c', nome: 'Liberdade' },
      { id: 'd', nome: 'Água Azul' },
    ]
    const usos = new Map([
      ['a', 3],
      ['b', 6],
      ['c', 3],
    ])
    assert.deepEqual(
      ordenarPorUso(itens, usos).map((i) => i.nome),
      ['Centro', 'Liberdade', 'Primavera', 'Água Azul'],
    )
  })
})

describe('a prévia "Como aparece no site" (o desenho) e o rodapé do site', () => {
  const cheio = {
    ...vazio,
    whatsapp: '(94) 9 0000-0000',
    email: 'secretaria@comep.exemplo',
    reunioes_mensais: 'Toda primeira quinta-feira, às 19h30, na sede',
    cnpj: '11222333000181',
  }

  it('a prévia: a sigla e, embaixo, o nome, o contato e a reunião; o que está vazio não aparece', () => {
    assert.deepEqual(linhasDoRodape(vazio), { titulo: 'COMEP', linhas: ['Conselho de Ministros Evangélicos de Parauapebas'] })
    assert.deepEqual(linhasDoRodape(cheio), {
      titulo: 'COMEP',
      linhas: [
        'Conselho de Ministros Evangélicos de Parauapebas',
        'WhatsApp (94) 9 0000-0000 · secretaria@comep.exemplo',
        'Toda primeira quinta-feira, às 19h30, na sede',
      ],
    })
    assert.deepEqual(linhasDoRodape({ ...vazio, email: ' secretaria@comep.exemplo ' }).linhas.at(-1), 'secretaria@comep.exemplo')
  })

  it('o rodapé do site: as linhas da prévia e, no fim, a frase de sempre e o CNPJ (quando preenchido)', () => {
    const frase = 'Associação civil de natureza religiosa, sem fins lucrativos · Parauapebas, Pará'
    assert.deepEqual(linhasDoRodapeDoSite(vazio), {
      titulo: 'COMEP — Conselho de Ministros Evangélicos de Parauapebas',
      linhas: [frase],
    })
    assert.deepEqual(linhasDoRodapeDoSite(cheio), {
      titulo: 'COMEP — Conselho de Ministros Evangélicos de Parauapebas',
      linhas: [
        'WhatsApp (94) 9 0000-0000 · secretaria@comep.exemplo',
        'Toda primeira quinta-feira, às 19h30, na sede',
        frase,
        'CNPJ 11.222.333/0001-81',
      ],
    })
    // enquanto os dados não chegam (ou se não carregaram), o nome e a sigla de hoje
    assert.deepEqual(linhasDoRodapeDoSite(null), { titulo: 'COMEP — Conselho de Ministros Evangélicos de Parauapebas', linhas: [frase] })
  })

  it('o nome e a sigla do alto do site: os dos Dados do COMEP, ou os de hoje enquanto não carregam', () => {
    assert.deepEqual(nomeESigla(null), { nome: 'Conselho de Ministros Evangélicos de Parauapebas', sigla: 'COMEP' })
    assert.deepEqual(nomeESigla({ nome: 'Conselho Fictício de Ministros', sigla: 'CFM' }), {
      nome: 'Conselho Fictício de Ministros',
      sigla: 'CFM',
    })
    assert.deepEqual(nomeESigla({ nome: ' ', sigla: '' }), { nome: 'Conselho de Ministros Evangélicos de Parauapebas', sigla: 'COMEP' })
  })
})

describe('a posição de um título nas listas de escolha (As listas › Mudar)', () => {
  it('a posição 0 vale; só o campo vazio (ou o que não é número) volta ao 100 de sempre', () => {
    assert.equal(posicaoNaLista('0'), 0)
    assert.equal(posicaoNaLista('15'), 15)
    assert.equal(posicaoNaLista(' 7 '), 7)
    assert.equal(posicaoNaLista(''), 100)
    assert.equal(posicaoNaLista('  '), 100)
    assert.equal(posicaoNaLista('abc'), 100)
  })
})
