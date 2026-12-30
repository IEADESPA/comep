// A diretoria da igreja nas telas (rodada 40, aprovada em 08/12/2026; issues #125 e #126): o mandato com as duas
// datas e os atalhos (9.29, opção 2), o aviso do estatuto, a diretoria em vigor com as eleições parciais e os cargos
// acrescentados, o histórico e o "como a diretoria vai ficar". Rodar: npm test
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { DocumentoIgreja, MembroDiretoriaIgreja } from '../../src/dados/igrejas.ts'
import {
  anosExatos,
  aoAceitarAParcial,
  avisoDoEstatutoAoConferir,
  ehCargoDePresidente,
  estatutoParaConferir,
  cargosDaAtaPrincipal,
  cargosEmTexto,
  linhaNaFila,
  recolhidosNoCelular,
  comoFicaAParcial,
  contarAnos,
  datasDaLinha,
  diretoriaEmVigor,
  diretoriaInicial,
  documentosDoTipo,
  duracaoEmTexto,
  faixaDoAcrescimo,
  faixaDoMandato,
  faltaNaDiretoria,
  frasesDoAcesso,
  historicoDaDiretoria,
  membrosDaDiretoria,
  mudancasEsperando,
  mudarFim,
  mudarPosse,
  naOrdemDosCargos,
  ondeProcurarNaAta,
  pesoDoCargo,
} from '../../src/utilitarios/diretoria.ts'
import { fimDoMandato, somarDias } from '../../src/utilitarios/regularizacao.ts'

const HOJE = '2027-03-01'

function doc(parte: Partial<DocumentoIgreja> & { id: string }): DocumentoIgreja {
  return {
    igreja_id: 'igreja-1',
    tipo: 'ata_diretoria',
    descricao: null,
    arquivo_caminho: `igreja-1/${parte.id}.pdf`,
    situacao: 'conferido',
    motivo_recusa: null,
    criado_em: '2025-03-20T12:00:00Z',
    conferido_em: '2025-03-20T13:00:00Z',
    valido_de: null,
    valido_ate: null,
    natureza: null,
    muda_natureza: false,
    enviado_por: null,
    recompoe_id: null,
    partes: [],
    ...parte,
  }
}
let n = 0
function membro(parte: Partial<MembroDiretoriaIgreja> & { cargo: string; nome: string; documento_id: string }): MembroDiretoriaIgreja {
  return {
    id: `m-${++n}`,
    ordem: n,
    pessoa_id: null,
    inicio: '2025-03-15',
    fim: '2029-03-14',
    substitui_id: null,
    encerrado_em: null,
    acrescentado_em: null,
    acrescentado_por: null,
    conferencia: null,
    conferido_em: null,
    motivo_recusa: null,
    ...parte,
  }
}

// a ata de 15/03/2025 (3 cargos, até 14/03/2029), os vices acrescentados e a eleição parcial do tesoureiro em 07/02/2027
const ata = doc({ id: 'ata', valido_de: '2025-03-15', valido_ate: '2029-03-14' })
const presidente = membro({ cargo: 'Presidente', nome: 'Elias Fictício Barbosa', documento_id: 'ata' })
const secretaria = membro({ cargo: 'Secretária', nome: 'Ana Clara Fictícia Moreira', documento_id: 'ata' })
const jonas = membro({ cargo: 'Tesoureiro', nome: 'Jonas Fictício Batista Lima', documento_id: 'ata', encerrado_em: '2027-02-06' })
const vice1 = membro({
  cargo: '1º Vice-presidente',
  nome: 'Natan Fictício Ribeiro',
  documento_id: 'ata',
  acrescentado_em: '2026-12-08T14:00:00Z',
  conferencia: 'conferido',
  conferido_em: '2026-12-09T10:00:00Z',
})
const vice2 = membro({ ...vice1, id: 'm-vice2', ordem: 99, cargo: '2º Vice-presidente', nome: 'Raquel Fictícia Pinto' })
const parcial = doc({ id: 'parcial', recompoe_id: 'ata', valido_de: '2027-02-07', criado_em: '2027-02-08T12:00:00Z' })
const marcos = membro({ cargo: 'Tesoureiro', nome: 'Marcos Fictício Vieira Lopes', documento_id: 'parcial', inicio: '2027-02-07', substitui_id: jonas.id })

describe('o mandato da diretoria: as duas datas e os atalhos (9.29, opção 2)', () => {
  it('começa nos 4 anos: a posse puxa o fim', () => {
    const e = mudarPosse(diretoriaInicial([]), '2025-03-15')
    assert.equal(e.fim, '2029-03-14')
    assert.equal(e.anos, 4)
  })

  it('o atalho conta os anos a partir da posse; o fim digitado solta o atalho e a posse não mexe mais nele', () => {
    let e = contarAnos(mudarPosse(diretoriaInicial([]), '2025-03-15'), 3)
    assert.equal(e.fim, '2028-03-14')
    e = mudarFim(e, '2028-12-31')
    assert.equal(e.anos, null)
    e = mudarPosse(e, '2025-04-01')
    assert.equal(e.fim, '2028-12-31')
    // o fim digitado que bate com um número de anos acende o atalho de novo
    assert.equal(mudarFim(e, '2030-03-31').anos, 5)
  })

  it('anos exatos: só quando o fim é a posse mais N anos menos um dia', () => {
    assert.equal(anosExatos('2025-03-15', '2029-03-14'), 4)
    assert.equal(anosExatos('2025-03-15', '2028-12-31'), null)
    assert.equal(anosExatos('', '2028-12-31'), null)
  })

  it('o cargo personalizado tem as duas datas; os outros seguem as da ata', () => {
    let e = mudarFim(mudarPosse(diretoriaInicial([]), '2025-03-15'), '2028-12-31')
    e = { ...e, linhas: e.linhas.map((l, i) => (i === 2 ? { ...l, personalizado: true, posse: '2026-03-01', fim: '2027-12-31' } : l)) }
    assert.deepEqual(datasDaLinha(e, e.linhas[0]), { inicio: '2025-03-15', fim: '2028-12-31' })
    assert.deepEqual(datasDaLinha(e, e.linhas[2]), { inicio: '2026-03-01', fim: '2027-12-31' })
  })

  it('o que falta: o fim, e o fim depois da posse', () => {
    const e = { ...diretoriaInicial([]), linhas: [{ cargo: 'Presidente', pessoa_id: '', nome: 'Elias Fictício Barbosa', personalizado: false, posse: '', fim: '' }] }
    assert.equal(faltaNaDiretoria({ ...e, posse: '2025-03-15', fim: '', anos: null }), 'Informe o fim do mandato (a data da ata).')
    assert.equal(faltaNaDiretoria({ ...e, posse: '2025-03-15', fim: '2025-03-15', anos: null }), 'O fim do mandato vem depois da posse.')
    assert.equal(faltaNaDiretoria({ ...e, posse: '2025-03-15', fim: '2029-03-14', anos: 4 }), null)
    assert.deepEqual(membrosDaDiretoria({ ...e, posse: '2025-03-15', fim: '2029-03-14', anos: 4 }), [
      { cargo: 'Presidente', pessoa_id: null, nome: 'Elias Fictício Barbosa', inicio: '2025-03-15', fim: '2029-03-14' },
    ])
  })
})

describe('a faixa do mandato e o aviso do estatuto (pergunta 1: avisa e não barra)', () => {
  const todos = [
    { cargo: 'Presidente', inicio: '2025-03-15', fim: '2028-12-31' },
    { cargo: 'Secretária', inicio: '2025-03-15', fim: '2028-12-31' },
  ]
  it('todos iguais', () => {
    assert.deepEqual(faixaDoMandato(todos, null), {
      tipo: 'ok',
      titulo: 'A diretoria vale até 31/12/2028',
      texto: 'Todos os cargos de 15/03/2025 a 31/12/2028, como está na ata.',
    })
  })
  it('a exceção: vale o menor mandato', () => {
    const excecao = [todos[0], { cargo: 'Secretária', inicio: '2026-03-01', fim: '2027-12-31' }]
    assert.deepEqual(faixaDoMandato(excecao, 4), {
      tipo: 'atencao',
      titulo: 'A diretoria vale até 31/12/2027',
      texto: 'Secretária entrou depois, até 31/12/2027. É o menor mandato, então é ele que vale.',
    })
  })
  it('passa do estatuto: o aviso, com o tempo da ata', () => {
    const longo = todos.map((m) => ({ ...m, fim: '2030-12-31' }))
    assert.deepEqual(faixaDoMandato(longo, 4), {
      tipo: 'atencao',
      titulo: 'Passa dos 4 anos do estatuto',
      texto: 'De 15/03/2025 a 31/12/2030 são 5 anos, 9 meses e 17 dias. Confira a ata: se estiver certo, mande assim; a secretaria vê este aviso ao conferir.',
    })
    // sem o limite informado, nada a avisar
    assert.equal(faixaDoMandato(longo, null)?.tipo, 'ok')
  })
  it('a secretaria vê o aviso ao conferir (B1 do portão de 09/12/2026): o mesmo limite, com o texto de quem confere', () => {
    const longo = todos.map((m) => ({ ...m, fim: '2030-12-31' }))
    assert.deepEqual(avisoDoEstatutoAoConferir(longo, 4), {
      tipo: 'atencao',
      titulo: 'Passa dos 4 anos do estatuto',
      texto: 'De 15/03/2025 a 31/12/2030 são 5 anos, 9 meses e 17 dias, e o estatuto desta igreja diz até 4 anos. Confira na ata: se ela diz isso mesmo, pode aceitar (o aviso não barra).',
    })
    // os cargos com datas diferentes: diz qual passa
    const um = [todos[0], { cargo: 'Tesoureiro', inicio: '2026-03-01', fim: '2028-12-31' }]
    assert.deepEqual(avisoDoEstatutoAoConferir(um, 1), {
      tipo: 'atencao',
      titulo: 'Passa de 1 ano do estatuto',
      texto: 'Presidente: de 15/03/2025 a 31/12/2028 são 3 anos, 9 meses e 17 dias, e o estatuto desta igreja diz até 1 ano. Confira na ata: se ela diz isso mesmo, pode aceitar (o aviso não barra).',
    })
    // dentro do limite, sem o limite informado ou sem as datas: nada a avisar
    assert.equal(avisoDoEstatutoAoConferir(todos, 4), null)
    assert.equal(avisoDoEstatutoAoConferir(longo, null), null)
    assert.equal(avisoDoEstatutoAoConferir([{ cargo: 'Vogal', inicio: '', fim: '' }], 4), null)
    assert.equal(avisoDoEstatutoAoConferir([], 4), null)
    // o cargo sem as datas (como vem do banco) fica fora da conta, e o texto segue o dos que têm as datas
    assert.equal(avisoDoEstatutoAoConferir([...longo, { cargo: 'Vogal', inicio: null, fim: null }], 4)?.texto, avisoDoEstatutoAoConferir(longo, 4)?.texto)
  })
  it('os dias que passam do limite aparecem nos dois avisos (#257)', () => {
    // 4 anos a partir de 18/12/2026 acabam em 17/12/2030: até 31/12/2030 são 14 dias a mais
    const passa = [{ cargo: 'Presidente', inicio: '2026-12-18', fim: '2030-12-31' }]
    assert.equal(
      faixaDoMandato(passa, 4)?.texto,
      'De 18/12/2026 a 31/12/2030 são 4 anos e 14 dias. Confira a ata: se estiver certo, mande assim; a secretaria vê este aviso ao conferir.',
    )
    assert.equal(
      avisoDoEstatutoAoConferir(passa, 4)?.texto,
      'De 18/12/2026 a 31/12/2030 são 4 anos e 14 dias, e o estatuto desta igreja diz até 4 anos. Confira na ata: se ela diz isso mesmo, pode aceitar (o aviso não barra).',
    )
    // quando o aviso aparece não muda: no último dia do limite, não; um dia depois, sim
    const ate = (fim: string) => avisoDoEstatutoAoConferir([{ ...passa[0], fim }], 4)?.texto
    assert.equal(ate('2030-12-17'), undefined)
    assert.match(ate('2030-12-18') ?? '', /são 4 anos e 1 dia, e o estatuto/)
    // os anos exatos acima do limite seguem sem dias
    assert.match(ate('2031-12-17') ?? '', /são 5 anos, e o estatuto/)
  })
  it('o "Conferir e aceitar" espera o limite do estatuto lido; se a leitura falhou, fica desligado e mostra o erro (N6)', () => {
    assert.deepEqual(estatutoParaConferir({ situacao: 'carregando' }), { pronto: false, maxAnos: null, erro: null })
    assert.deepEqual(estatutoParaConferir({ situacao: 'erro', erro: 'Sem internet.' }), { pronto: false, maxAnos: null, erro: 'Sem internet.' })
    assert.deepEqual(estatutoParaConferir({ situacao: 'ok', dados: 4 }), { pronto: true, maxAnos: 4, erro: null })
    // sem o limite informado, também está pronto (nada a avisar)
    assert.deepEqual(estatutoParaConferir({ situacao: 'ok', dados: null }), { pronto: true, maxAnos: null, erro: null })
  })
  it('o tempo por extenso', () => {
    assert.equal(duracaoEmTexto('2025-03-15', '2029-03-14'), '4 anos')
    assert.equal(duracaoEmTexto('2025-03-15', '2030-12-31'), '5 anos, 9 meses e 17 dias')
    assert.equal(duracaoEmTexto('2025-01-01', '2026-01-31'), '1 ano e 1 mês')
    assert.equal(duracaoEmTexto('2025-01-01', '2025-11-30'), '11 meses')
    assert.equal(duracaoEmTexto('2025-01-01', '2025-01-20'), '20 dias')
    // a posse no fim do mês: o mês seguinte mais curto acaba no último dia dele
    assert.equal(duracaoEmTexto('2025-01-31', '2026-02-28'), '1 ano, 1 mês e 1 dia')
  })
  it('o tempo por extenso segue a conta do fim do mandato: anos exatos sem dias, e um dia depois, "e 1 dia" (#257)', () => {
    // todos os dias de posse de quatro anos, com o 29/02
    for (let posse = '2024-01-01'; posse < '2028-01-01'; posse = somarDias(posse, 1)) {
      for (const n of [1, 4, 20]) {
        const anos = n === 1 ? '1 ano' : `${n} anos`
        const fim = fimDoMandato(posse, n)
        assert.equal(duracaoEmTexto(posse, fim), anos, `${posse} a ${fim}`)
        assert.equal(duracaoEmTexto(posse, somarDias(fim, 1)), `${anos} e 1 dia`, `${posse} a ${somarDias(fim, 1)}`)
      }
    }
  })
})

describe('a diretoria em vigor com os acrescentados e a eleição parcial', () => {
  const recusado = membro({
    cargo: 'Vogal',
    nome: 'Pessoa Fictícia Vogal',
    documento_id: 'ata',
    acrescentado_em: '2026-11-01T10:00:00Z',
    conferencia: 'recusado',
    conferido_em: '2026-11-02T10:00:00Z',
    motivo_recusa: 'O vogal não está na ata',
  })
  const esperando = membro({ cargo: 'Conselheiro', nome: 'Pessoa Fictícia Conselheira', documento_id: 'ata', acrescentado_em: '2027-02-20T10:00:00Z', conferencia: 'pendente' })
  const diretoria = [presidente, secretaria, jonas, vice1, vice2, recusado, esperando, marcos]

  it('a ordem dos cargos: presidente, vices, secretário, tesoureiro e os outros (na ordem da ata)', () => {
    const nomes = ['Conselheiro', 'Tesoureira', '2º Vice-presidente', 'Secretário', 'Presidente', '1º Vice-presidente', 'Vogal']
    assert.deepEqual([...nomes].sort((a, b) => pesoDoCargo(a) - pesoDoCargo(b)), ['Presidente', '2º Vice-presidente', '1º Vice-presidente', 'Secretário', 'Tesoureira', 'Conselheiro', 'Vogal'])
  })

  it('o cargo de presidente da igreja: a mesma regra do banco (M7 do portão); o do conselho fiscal vai com os outros', () => {
    for (const c of ['Presidente', 'presidente da igreja', 'Pastor Presidente', 'Pastora presidente', 'Pr. Presidente', 'PRESIDENTE GERAL', 'Presidente da Diretoria', ' Presidente  da  igreja ']) {
      assert.equal(ehCargoDePresidente(c), true, c)
    }
    for (const c of ['Vice-presidente', '1º Vice-presidente', 'Presidente do conselho fiscal', 'Ex-presidente', 'Tesoureiro']) {
      assert.equal(ehCargoDePresidente(c), false, c)
    }
    // N3 da reconferência de 09/12/2026: o hífen e o "Diretor Presidente"
    for (const c of ['Pastor-presidente', 'Diretor Presidente', 'Diretor-presidente', 'Presidente da Igreja Missão Fictícia']) {
      assert.equal(ehCargoDePresidente(c), true, c)
    }
    // N1: o presidente de um grupo da igreja não é o da igreja
    for (const c of ['Presidente da associação de jovens', 'Presidente da diretoria do círculo de oração', 'Presidente da mocidade']) {
      assert.equal(ehCargoDePresidente(c), false, c)
    }
    // N13 da #147: a forma feminina; N10: o espaço que não quebra e a letra decomposta (a mesma regra do banco)
    for (const c of ['Presidenta', 'Pastora presidenta', 'Pra. Presidenta', 'Presidente\u00a0da igreja', 'Presidente da associac\u0327a\u0303o']) {
      assert.equal(ehCargoDePresidente(c), true, c)
    }
    for (const c of ['Vice-presidenta', 'Presidenta executiva', 'Presidente\u200bgeral']) {
      assert.equal(ehCargoDePresidente(c), false, c)
    }
    assert.equal(pesoDoCargo('Presidente da associação de jovens'), 4)
    assert.equal(pesoDoCargo('Pastor presidente'), 0)
    assert.equal(pesoDoCargo('Presidente do conselho fiscal'), 4)
  })

  it('a lista da diretoria (9.27): o acrescentado fica no lugar do cargo dele, não no fim; os outros, na ordem da ata', () => {
    const linhas = [
      { cargo: 'Presidente', ordem: 1 },
      { cargo: 'Secretária', ordem: 2 },
      { cargo: 'Tesoureiro', ordem: 3 },
      { cargo: 'Conselheiro', ordem: 4 },
      { cargo: '1º Vice-presidente', ordem: 5 },
      { cargo: '2º Vice-presidente', ordem: 6 },
      { cargo: 'Vogal', ordem: null },
    ]
    assert.deepEqual(
      naOrdemDosCargos(linhas).map((l) => l.cargo),
      ['Presidente', '1º Vice-presidente', '2º Vice-presidente', 'Secretária', 'Tesoureiro', 'Conselheiro', 'Vogal'],
    )
    // não muda a lista recebida
    assert.equal(linhas[1].cargo, 'Secretária')
  })

  it('o eleito entra no lugar de quem saiu; os acrescentados conferidos entram; o recusado e o que espera, não', () => {
    const { vigente, membros } = diretoriaEmVigor([ata, parcial], diretoria, HOJE)
    assert.equal(vigente?.id, 'ata')
    assert.deepEqual(
      membros.map((m) => m.nome),
      // na ordem dos cargos, como no desenho: presidente, vices, secretária, tesoureiro e os outros
      ['Elias Fictício Barbosa', 'Natan Fictício Ribeiro', 'Raquel Fictícia Pinto', 'Ana Clara Fictícia Moreira', 'Marcos Fictício Vieira Lopes'],
    )
  })

  it('antes da posse do eleito, quem sai continua (até a véspera)', () => {
    const { membros } = diretoriaEmVigor([ata, parcial], diretoria, '2027-02-06')
    assert.ok(membros.some((m) => m.nome === 'Jonas Fictício Batista Lima'))
    assert.ok(!membros.some((m) => m.nome === 'Marcos Fictício Vieira Lopes'))
  })

  it('a parcial esperando a secretaria não muda nada; a ata da parcial não é a "ata da diretoria" dos documentos', () => {
    const esperandoParcial = { ...parcial, situacao: 'pendente' as const, conferido_em: null }
    const { membros } = diretoriaEmVigor([ata, esperandoParcial], diretoria, HOJE)
    assert.ok(membros.some((m) => m.nome === 'Jonas Fictício Batista Lima'))
    const tipo = documentosDoTipo([ata, esperandoParcial], 'ata_diretoria', HOJE)
    assert.equal(tipo.esperando, undefined)
    assert.equal(tipo.atual?.id, 'ata')
    const recusada = { ...parcial, situacao: 'recusado' as const, criado_em: '2027-02-28T10:00:00Z' }
    assert.equal(documentosDoTipo([ata, recusada], 'ata_diretoria', HOJE).recusado, undefined)
  })

  it('o que espera a secretaria e o que voltou, para a tela da diretoria', () => {
    const espera = mudancasEsperando(ata, [ata, parcial, { ...parcial, id: 'p2', situacao: 'pendente', conferido_em: null }], diretoria)
    assert.deepEqual(espera.acrescentados.map((m) => m.cargo), ['Conselheiro'])
    assert.deepEqual(espera.parciais.map((d) => d.id), ['p2'])
    // o recusado de 02/11/2026 não aparece mais: depois dele vieram outros acrescentados
    assert.deepEqual(espera.recusados, [])
    const soORecusado = mudancasEsperando(ata, [ata], [presidente, recusado])
    assert.deepEqual(soORecusado.recusados.map((m) => m.motivo_recusa), ['O vogal não está na ata'])
  })

  it('o histórico: a ata, os acrescentados e a eleição parcial, em ordem', () => {
    assert.deepEqual(historicoDaDiretoria(ata, [ata, parcial], diretoria), [
      { tipo: 'ata', titulo: 'Ata da eleição · a diretoria toda', detalhe: '15/03/2025 · 3 cargos · mandato até 14/03/2029' },
      { tipo: 'acrescentados', titulo: 'Cargos acrescentados à mesma ata', detalhe: '08/12/2026 · 1º e 2º Vice-presidente' },
      { tipo: 'parcial', titulo: 'Eleição parcial · Tesoureiro', detalhe: '07/02/2027 · Jonas Fictício Batista Lima saiu, Marcos Fictício Vieira Lopes entrou' },
    ])
  })
})

describe('como a diretoria vai ficar com a eleição parcial (9.28)', () => {
  const vigor = [presidente, secretaria, { ...jonas, encerrado_em: null }]
  const principal = [presidente, secretaria, { ...jonas, encerrado_em: null }]

  it('quem sai na véspera da posse; quem entra até o fim da diretoria; a validade não muda', () => {
    const r = comoFicaAParcial(ata, principal, vigor, [{ substitui_id: jonas.id, cargo: 'Tesoureiro', nome: 'Marcos Fictício Vieira Lopes', inicio: '2027-02-07', fim: '2029-03-14' }])
    assert.deepEqual(
      r.linhas.map((l) => [l.cargo, l.nome, l.sai ?? null, l.detalhe]),
      [
        ['Presidente', 'Elias Fictício Barbosa', null, 'continua · até 14/03/2029'],
        ['Secretária', 'Ana Clara Fictícia Moreira', null, 'continua · até 14/03/2029'],
        ['Tesoureiro', 'Marcos Fictício Vieira Lopes', 'Jonas Fictício Batista Lima', 'Jonas Fictício Batista Lima até 06/02/2027 · Marcos Fictício Vieira Lopes de 07/02/2027 a 14/03/2029'],
      ],
    )
    assert.deepEqual(r.faixa, {
      tipo: 'ok',
      titulo: 'A diretoria continua valendo até 14/03/2029',
      texto: 'A eleição parcial não muda a validade da diretoria.',
    })
  })

  it('o eleito que termina antes: a diretoria passa a valer só até a véspera do cargo vago (pergunta 2)', () => {
    const r = comoFicaAParcial(ata, principal, vigor, [{ substitui_id: jonas.id, cargo: 'Tesoureiro', nome: 'Marcos Fictício Vieira Lopes', inicio: '2027-02-07', fim: '2028-12-31' }])
    assert.deepEqual(r.faixa, {
      tipo: 'atencao',
      titulo: 'O Tesoureiro termina antes da diretoria',
      texto: 'A diretoria ia até 14/03/2029. Com o cargo vago em 01/01/2029, ela passa a valer até 31/12/2028 (vale o menor mandato). Confira na ata.',
    })
  })

  it('o cargo que não existia entra no fim da lista', () => {
    const r = comoFicaAParcial(ata, principal, vigor, [{ cargo: 'Conselheiro', nome: 'Conselheiro Fictício Novo', inicio: '2027-02-07', fim: '2031-02-06' }])
    assert.deepEqual(r.linhas.at(-1)?.detalhe, 'cargo novo · de 07/02/2027 a 06/02/2031')
    assert.equal(r.faixa.tipo, 'ok')
  })
})

describe('"Ao aceitar" a eleição parcial (9.30): cada eleito com a posse dele (m1 e m2 do portão)', () => {
  it('quem sai deixa o cargo na véspera da posse do SEU eleito; quem toma posse depois de hoje entra na posse', () => {
    const r = aoAceitarAParcial(
      [
        { nome: 'Marcos Fictício Vieira Lopes', inicio: '2027-02-07', saiu: 'Jonas Fictício Batista Lima' },
        { nome: 'Rute Fictícia Prado', inicio: '2027-03-10', saiu: 'Ana Clara Fictícia Moreira' },
        { nome: 'Conselheiro Fictício Novo', inicio: '2027-02-07' },
      ],
      '2027-02-07',
      HOJE,
    )
    assert.deepEqual(r, [
      { tipo: 'sai', nome: 'Jonas Fictício Batista Lima', ate: '2027-02-06' },
      { tipo: 'sai', nome: 'Ana Clara Fictícia Moreira', ate: '2027-03-09' },
      { tipo: 'entra', nome: 'Marcos Fictício Vieira Lopes', posse: null },
      { tipo: 'entra', nome: 'Rute Fictícia Prado', posse: '2027-03-10' },
      { tipo: 'entra', nome: 'Conselheiro Fictício Novo', posse: null },
    ])
  })
  it('sem a posse do eleito, vale a da ata', () => {
    assert.deepEqual(aoAceitarAParcial([{ nome: 'Eleito Fictício', inicio: null, saiu: 'Quem Sai Fictício' }], '2027-04-01', HOJE), [
      { tipo: 'sai', nome: 'Quem Sai Fictício', ate: '2027-03-31' },
      { tipo: 'entra', nome: 'Eleito Fictício', posse: '2027-04-01' },
    ])
  })
})

describe('acrescentar cargo à mesma ata (9.27)', () => {
  it('com o mandato da ata: a diretoria continua valendo até o fim dela', () => {
    assert.deepEqual(faixaDoAcrescimo(ata, [{ cargo: '1º Vice-presidente', inicio: '2025-03-15', fim: '2029-03-14' }]), {
      tipo: 'ok',
      titulo: 'A diretoria continua valendo até 14/03/2029',
      texto: 'Os cargos novos têm o mesmo mandato da ata. Nada de ata nova.',
    })
  })
  it('o cargo que vai só até antes: a diretoria passa a valer até ele (o menor mandato)', () => {
    assert.deepEqual(faixaDoAcrescimo(ata, [{ cargo: 'Vogal', inicio: '2025-03-15', fim: '2028-12-31' }]), {
      tipo: 'atencao',
      titulo: 'A diretoria passa a valer até 31/12/2028',
      texto: 'Vogal vai só até 31/12/2028. É o menor mandato, então é ele que vale.',
    })
  })
  it('outra data, depois do fim: nada muda na validade', () => {
    assert.equal(faixaDoAcrescimo(ata, [{ cargo: 'Vogal', inicio: '2026-01-10', fim: '2030-01-09' }])?.titulo, 'A diretoria continua valendo até 14/03/2029')
    assert.equal(faixaDoAcrescimo(ata, [{ cargo: 'Vogal', inicio: '2026-01-10', fim: '2030-01-09' }])?.texto, 'Nada de ata nova: a diretoria continua com o mandato da ata.')
    assert.equal(faixaDoAcrescimo(ata, []), null)
  })
})

describe('os cargos da ata principal (a conta da validade na eleição parcial)', () => {
  it('os da eleição e os acrescentados conferidos, mesmo de quem já saiu; não os pendentes, os recusados nem os de outra ata', () => {
    const linhas = [
      membro({ id: 'p', cargo: 'Presidente', nome: 'Elias Barbosa', documento_id: 'ata' }),
      membro({ id: 't', cargo: 'Tesoureiro', nome: 'Jonas Batista Lima', documento_id: 'ata', encerrado_em: '2027-02-06' }),
      membro({ id: 'v', cargo: '1º Vice-presidente', nome: 'Natan Ribeiro', documento_id: 'ata', acrescentado_em: '2026-12-08T12:00:00Z', conferencia: 'conferido' }),
      membro({ id: 'x', cargo: '2º Vice-presidente', nome: 'Raquel Souza Pinto', documento_id: 'ata', acrescentado_em: '2026-12-08T12:00:00Z', conferencia: 'pendente' }),
      membro({ id: 'r', cargo: 'Vogal', nome: 'Pessoa Recusada', documento_id: 'ata', acrescentado_em: '2026-12-08T12:00:00Z', conferencia: 'recusado' }),
      membro({ id: 'e', cargo: 'Tesoureiro', nome: 'Marcos Vieira Lopes', documento_id: 'parcial' }),
    ]
    assert.deepEqual(
      cargosDaAtaPrincipal(ata, linhas).map((m) => m.id),
      ['p', 't', 'v'],
    )
  })
})

describe('a lista dos cargos em texto', () => {
  it('junta os vices do mesmo cargo ("1º e 2º Vice-presidente") e põe o "e" no fim', () => {
    assert.equal(cargosEmTexto(['Tesoureiro']), 'Tesoureiro')
    assert.equal(cargosEmTexto(['1º Vice-presidente', '2º Vice-presidente']), '1º e 2º Vice-presidente')
    assert.equal(cargosEmTexto(['1º Vice-presidente', '2º Vice-presidente', '3º Vice-presidente']), '1º, 2º e 3º Vice-presidente')
    assert.equal(cargosEmTexto(['Presidente', 'Secretária', 'Tesoureiro']), 'Presidente, Secretária e Tesoureiro')
    assert.equal(cargosEmTexto(['1º Vice-presidente', 'Tesoureiro']), '1º Vice-presidente e Tesoureiro')
  })
})

describe('onde procurar na ata os cargos acrescentados (9.30, m5 do portão)', () => {
  it('os vices, como no desenho; os outros cargos pelo nome', () => {
    assert.equal(ondeProcurarNaAta(['1º Vice-presidente', '2º Vice-presidente']), 'nos cargos de vice')
    assert.equal(ondeProcurarNaAta(['Vogal', 'Conselheiro']), 'nos cargos de vogal e conselheiro')
  })
})

describe('a linha da fila "Para conferir" (9.30)', () => {
  const comum = { igreja: { nome: 'Igreja Missão Rio Verde', cadastro: 'completo' as const } }
  it('os cargos acrescentados à ata: quantos, a ata, quais; conferem na página da diretoria', () => {
    const l = linhaNaFila({
      ...doc({ id: 'ata', valido_de: '2025-03-15', valido_ate: '2029-03-14' }),
      ...comum,
      acrescentados: [
        { id: 'v1', documento_id: 'ata', ordem: 2, cargo: '1º Vice-presidente', nome: 'Natan Ribeiro', acrescentado_em: '2026-12-08T13:00:00Z' },
        { id: 'v2', documento_id: 'ata', ordem: 3, cargo: '2º Vice-presidente', nome: 'Raquel Souza Pinto', acrescentado_em: '2026-12-08T13:00:00Z' },
      ],
    })
    assert.deepEqual(l, {
      tipo: 'Cargo acrescentado',
      texto: '2 cargos na ata de 15/03/2025 (1º e 2º Vice-presidente)',
      enviadoEm: '2026-12-08T13:00:00Z',
      conferir: '/igrejas/conferir/documentos/diretoria/ata',
    })
  })
  it('a eleição parcial, a ata nova e o documento', () => {
    const parcial = linhaNaFila({
      ...doc({ id: 'p', situacao: 'pendente', recompoe_id: 'ata', valido_de: '2026-12-05', criado_em: '2026-12-07T10:00:00Z' }),
      ...comum,
      cargos: [{ cargo: 'Tesoureiro', ordem: 1, arquivado_em: null }],
    })
    assert.deepEqual(parcial, { tipo: 'Eleição parcial', texto: 'Tesoureiro · ata de 05/12/2026', enviadoEm: '2026-12-07T10:00:00Z', conferir: '/igrejas/conferir/documentos/diretoria/p' })
    const nova = linhaNaFila({
      ...doc({ id: 'n', situacao: 'pendente', valido_de: '2027-01-01', valido_ate: '2030-12-31', criado_em: '2026-12-06T10:00:00Z' }),
      ...comum,
    })
    assert.deepEqual(nova, { tipo: 'Ata nova', texto: 'a diretoria toda · mandato até 31/12/2030', enviadoEm: '2026-12-06T10:00:00Z', conferir: '/igrejas/igreja-1/diretoria' })
    const alvara = linhaNaFila({
      ...doc({ id: 'a', tipo: 'alvara', situacao: 'pendente', valido_de: '2027-01-01', valido_ate: '2027-12-31', criado_em: '2026-12-05T10:00:00Z' }),
      ...comum,
    })
    assert.deepEqual(alvara, { tipo: 'Documento', texto: 'Alvará de 2027', enviadoEm: '2026-12-05T10:00:00Z', conferir: '/igrejas/igreja-1/documentos' })
  })
})

describe('a eleição parcial no celular: "+ N cargos que continuam" (9.28)', () => {
  it('mostra os 2 primeiros que continuam e recolhe os outros; o eleito fica sempre à vista', () => {
    // presidente, 1º vice, 2º vice e secretária continuam; o tesoureiro (o 5º) foi eleito
    assert.deepEqual(recolhidosNoCelular([true, true, true, true, false]), [2, 3])
    // antes de marcar, os 3 de depois dos 2 primeiros ficam recolhidos (o tesoureiro também)
    assert.deepEqual(recolhidosNoCelular([true, true, true, true, true]), [2, 3, 4])
    // o eleito no meio: os que continuam depois dele são os recolhidos
    assert.deepEqual(recolhidosNoCelular([true, true, false, true, true]), [3, 4])
  })
  it('sobrando só 1, não recolhe (o botão não pouparia nada); com 2 ou menos, também não', () => {
    assert.deepEqual(recolhidosNoCelular([true, true, true]), [])
    assert.deepEqual(recolhidosNoCelular([true, false, true, true]), [])
    assert.deepEqual(recolhidosNoCelular([true, true]), [])
    assert.deepEqual(recolhidosNoCelular([]), [])
  })
})

describe('o acesso de presidente da igreja ao aceitar a eleição parcial (N16 da #147)', () => {
  it('a página diz o que a conferência vai fazer com o acesso: passa, sai ou fica na dúvida', () => {
    assert.deepEqual(frasesDoAcesso([{ efeito: 'passa', de: 'Pessoa Fictícia Antiga', para: 'Pessoa Fictícia Eleita' }]), [
      'O acesso de presidente da igreja passa de Pessoa Fictícia Antiga para Pessoa Fictícia Eleita.',
    ])
    assert.deepEqual(frasesDoAcesso([{ efeito: 'passa', de: null, para: 'Pessoa Fictícia Eleita' }]), ['O acesso de presidente da igreja passa para Pessoa Fictícia Eleita.'])
    assert.deepEqual(frasesDoAcesso([{ efeito: 'sai', de: 'Pessoa Fictícia Antiga', para: 'Pessoa Fictícia Eleita' }]), [
      'Pessoa Fictícia Antiga deixa o acesso de presidente da igreja, e a igreja fica sem esse acesso até Pessoa Fictícia Eleita se associar ao COMEP.',
    ])
    assert.deepEqual(frasesDoAcesso([{ efeito: 'duvida', de: 'Pessoa Fictícia Antiga', para: 'Pessoa Fictícia Eleita' }]), [
      'O acesso de presidente da igreja continua com Pessoa Fictícia Antiga: pela ata, não dá para saber se quem preside a igreja mudou. Se mudou, marque o novo presidente na ficha do ministro.',
    ])
  })
  it('a parcial de outro cargo: nada sobre o acesso', () => {
    assert.deepEqual(frasesDoAcesso([]), [])
  })
})
