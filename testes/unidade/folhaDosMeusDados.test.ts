// A folha do "Baixar os meus dados (PDF)" (#98), a de verdade (FolhaDosMeusDados.tsx), com dados de mentira: o alto com o
// COMEP, as datas e o dinheiro no jeito brasileiro, o registro arquivado com a data e o que não tem registro. Se ela traz
// tudo o que o banco guarda, e nada de outra pessoa, quem confere é testes/banco/meus_dados.test.ts.
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { MeusDados } from '../../src/dados/privacidade.ts'
import type { DadosComep } from '../../src/dados/site.ts'
import { montar } from './apoio/montar.ts'

type Papel = ComponentType<{ dados: MeusDados; comep: DadosComep | null }>

const SEM_NADA = Object.fromEntries(
  [
    'sessoes', 'codigos', 'tentativas_cpf', 'perfis', 'associacao', 'pedidos_associacao', 'recados', 'titulos', 'igrejas', 'igrejas_a_ligar',
    'trocas_de_igreja', 'diretorias', 'acessos_da_igreja', 'pontos_de_encontro', 'igrejas_cadastradas', 'mandatos', 'comissoes',
    'eventos_responsavel', 'assinaturas', 'planos', 'contribuicoes', 'pagamentos_informados', 'recibos', 'credenciais', 'presencas',
    'justificativas', 'pauta_sobre_mim', 'deliberacoes_sobre_mim', 'votos', 'pedidos_age', 'assinaturas_age', 'inscricoes', 'emprestimos',
    'cadastros_anteriores', 'correcoes', 'pedidos_titular', 'termos', 'termos_adiados', 'escolhas', 'preferencias', 'aparelhos', 'avisos', 'arquivos', 'historico',
  ].map((lista) => [lista, []]),
) as unknown as MeusDados

const DADOS: MeusDados = {
  ...SEM_NADA,
  gerado_em: '2026-12-18T02:30:00Z', // 23h30 do dia 17 em Parauapebas
  cadastro: {
    nome: 'Mateus Fictício',
    email: 'mateus@exemplo.invalid',
    telefone: null,
    cpf: null,
    nome_mae: null,
    nome_pai: null,
    tem_foto: false,
    criado_em: '2026-11-30T12:40:00Z',
  },
  conta: null,
  contribuicoes: [
    {
      tipo: 'mensal',
      competencia: '2027-04-01',
      exercicio: 2027,
      categoria: 'nao_presidente',
      vencimento: '2027-04-10',
      valor: 1234.5,
      situacao: 'paga',
      cancelada_como: null,
      pago_em: '2027-04-09',
      valor_pago: 1234.5,
      forma_pagamento: 'PIX',
      confirmado_em: null,
      meses_do_anual: null,
      estorno: null,
      reajustes: [],
      arquivado_em: '2027-05-01T12:00:00Z',
    },
  ],
}

describe('a folha dos meus dados', () => {
  let Papel: Papel
  const folha = (dados: MeusDados, comep: DadosComep | null = null) =>
    renderToStaticMarkup(createElement(Papel, { dados, comep }))
      .replace(/<[^>]+>/g, '\n')
      .replaceAll('&quot;', '"')
      .replace(/\n+/g, '\n')

  before(async () => {
    ;({ PapelDosMeusDados: Papel } = await montar<{ PapelDosMeusDados: Papel }>(
      'papel-dos-meus-dados',
      `export { PapelDosMeusDados } from './src/telas/privacidade/FolhaDosMeusDados.tsx'`,
    ))
  })

  it('o alto: o COMEP, o nome da pessoa e a hora de Parauapebas em que o arquivo foi tirado', () => {
    const texto = folha(DADOS)
    assert.match(texto, /COMEP\nConselho de Ministros Evangélicos de Parauapebas\nOs meus dados no COMEP\nMateus Fictício\n\. Tirado do sistema em \n?17\/12\/2026, 23h30/)
    // com os dados da entidade, o CNPJ e a sede
    const comep = { nome: 'Conselho de Exemplo', sigla: 'CE', cnpj: '00000000000000', endereco_sede: 'Rua Exemplo, 100' } as DadosComep
    assert.match(folha(DADOS, comep), /CE\nConselho de Exemplo\nCNPJ 00\.000\.000\/0000-00 · Rua Exemplo, 100/)
  })

  it('a data em dd/mm/aaaa, o dinheiro em reais com vírgula, e o que saiu de uso diz desde quando', () => {
    const texto = folha(DADOS).replaceAll(' ', ' ')
    assert.match(texto, /Abril de 2027 · exercício 2027\/2028 · [^\n]+ \(só no histórico desde 01\/05\/2027, 09h00\)\n10\/04\/2027\nR\$ 1\.234,50\nPaga\n09\/04\/2027 · R\$ 1\.234,50 · PIX/)
  })

  it('quem ligou a conta à ficha leva também o cadastro que nasceu com ela, com o título aprovado (#112); os outros não veem a parte', () => {
    const anterior = { ...DADOS.cadastro, nome: 'Mateus da Conta', telefone: '94900001122', tem_foto: true, criado_em: '2027-01-10T12:00:00Z', arquivado_em: '2027-01-17T01:00:00Z' }
    assert.match(
      folha({ ...DADOS, cadastros_anteriores: [anterior] }),
      /O seu cadastro anterior\nNasceu quando você abriu a conta no site, em 10\/01\/2027\. Foi arquivado em 16\/01\/2027, quando a conta foi ligada à sua ficha\.\nMateus da Conta\nTelefone\n\(94\) 90000-1122\n/,
    )
    assert.ok(!folha(DADOS).includes('cadastro anterior'))
  })

  it('a cobrança cancelada diz por quê, também a que passou a R$ 0,00 (#172)', () => {
    const cancelada = { ...DADOS.contribuicoes[0], situacao: 'cancelada', cancelada_como: 'isenta', pago_em: null, valor_pago: null, forma_pagamento: null } as const
    const texto = folha({ ...DADOS, contribuicoes: [cancelada] }).replaceAll('\u00a0', ' ')
    assert.match(texto, /Cancelada · porque o valor passou a R\$ 0,00\n/)
  })

  it('a votação sobre o desligamento mostra os votos; com menos de 5 votos secretos, só o resultado (#109)', () => {
    const votacao = { encontro: 'AGE fictícia', inicio: '2026-12-03T22:00:00Z', inciso: 'II', maioria: 'tres_quintos', votantes: 9, aprovada: false } as const
    const inteiro = folha({ ...DADOS, deliberacoes_sobre_mim: [{ ...votacao, a_favor: 2, contra: 6, abstencoes: 1 }] })
    assert.match(inteiro, /Votos\n2 a favor, 6 contra e 1 abstenções, de 9 votantes\nResultado\nNão aprovado\n/)
    const reservado = folha({ ...DADOS, deliberacoes_sobre_mim: [{ ...votacao, a_favor: null, contra: null, abstencoes: null }] })
    assert.match(reservado, /Votos\nVoto secreto com menos de 5 votos: o placar não aparece, para ninguém descobrir o voto de ninguém\.\nResultado\nNão aprovado\n/)
    assert.doesNotMatch(reservado, /null|a favor/)
  })

  it('o CPF e o telefone com a pontuação de sempre, também no pedido de correção', () => {
    const pedido = (campo: 'cpf' | 'telefone', valor_atual: string | null, valor_pedido: string): MeusDados['correcoes'][number] => ({
      de: 'mim', pedi_eu: true, campo, valor_atual, valor_pedido, texto: `Era ${valor_atual} e é ${valor_pedido}`, igreja: null, situacao: 'pendente',
      resposta: null, pedido_em: '2026-12-03T12:00:00Z', respondido_em: null, anexos: [], arquivado_em: null,
    })
    const texto = folha({
      ...DADOS,
      cadastro: { ...DADOS.cadastro, telefone: '94900000001', cpf: '00000000000' },
      correcoes: [pedido('cpf', '00000000000', '11111111111'), pedido('telefone', '94900000001', '9433000000')],
    })
    assert.match(texto, /Telefone\n\(94\) 90000-0001\n/)
    assert.match(texto, /Como estava\n000\.000\.000-00\nComo deve ficar\n111\.111\.111-11\nTexto do pedido\nEra 000\.000\.000-00 e é 111\.111\.111-11\n/)
    assert.match(texto, /Como estava\n\(94\) 90000-0001\nComo deve ficar\n\(94\) 3300-0000\nTexto do pedido\nEra \(94\) 90000-0001 e é \(94\) 3300-0000\n/)
  })

  it('avisa, para todos e com as mesmas palavras, que a secretaria pode ter anotações que não vêm aqui, e como pedir por elas', () => {
    const frase =
      'A secretaria pode ter anotações internas, de trabalho, que não vêm neste arquivo. Quer saber se há alguma sobre você? Peça à secretaria.'
    for (const dados of [DADOS, { ...DADOS, contribuicoes: [] }]) assert.ok(folha(dados).includes(frase))
  })

  it('a nota dos avisos vale também para os antigos, que o sino não mostra mais', () => {
    const aviso = { titulo: 'O seu pagamento foi confirmado', texto: null, quando: '2025-01-10T12:00:00Z', lida_em: null, arquivado_em: null }
    const texto = folha({ ...DADOS, avisos: [aviso] })
    assert.match(texto, /Dos avisos automáticos, vem só o título, porque o texto pode citar outra pessoa\. O sino mostra o texto dos mais novos\./)
    assert.doesNotMatch(texto, /Você o lê no sino/)
  })

  it('o que está vazio não vira linha em branco, e a folha diz onde não há registro', () => {
    const texto = folha(DADOS)
    assert.doesNotMatch(texto, /Telefone|Nome da mãe|undefined|null/)
    assert.match(texto, /Sem nada guardado\nO sistema não tem registro seu em: A sua associação; .*Quem mexeu nos seus dados\./)
    assert.doesNotMatch(texto.slice(texto.indexOf('Sem nada guardado')), /As suas contribuições/)
  })
})
