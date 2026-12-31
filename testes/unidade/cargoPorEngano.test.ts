// #244 (telas aprovadas em 31/12/2026): tirar da diretoria da igreja o cargo lançado por engano, e devolver.
//   * a conta de "como a diretoria vai ficar" e as frases, sem o banco;
//   * o formulário, a lista dos tirados e a janela de devolver, com o cliente de verdade e o servidor de mentira;
//   * a pergunta "Quem preside a igreja?" que nasceu de um cargo tirado, na ficha e no Início; o histórico da Minha igreja.
// As regras valem no banco (testes/banco/cargo_por_engano.test.ts). Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h } from 'react'
import type { CargoParaTirar, CargoTirado, DocumentoIgreja, DuvidaQuemPreside, MembroDiretoriaIgreja } from '../../src/dados/igrejas.ts'
import type * as Tirar from '../../src/telas/igrejas/TirarCargo.tsx'
import type { BlocoQuemPreside } from '../../src/telas/igrejas/QuemPreside.tsx'
import { faixaSemOCargo, historicoDaDiretoria } from '../../src/utilitarios/diretoria.ts'
import type { avisoAoAceitarAAta } from '../../src/utilitarios/quemPreside.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

const ENV = { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' }

const ATA = {
  id: 'ata', igreja_id: 'igreja', tipo: 'ata_diretoria', descricao: null, arquivo_caminho: 'igreja/ata.pdf', situacao: 'conferido', motivo_recusa: null, criado_em: '2025-03-20T12:00:00Z',
  conferido_em: '2025-03-20T13:00:00Z', valido_de: '2025-03-15', valido_ate: '2027-12-31', natureza: null, muda_natureza: false, enviado_por: null, recompoe_id: null, partes: [],
} as DocumentoIgreja
const cargo = (id: string, ordem: number, nomeCargo: string, nome: string, extra: Partial<MembroDiretoriaIgreja> = {}): MembroDiretoriaIgreja => ({
  id, documento_id: 'ata', ordem, cargo: nomeCargo, pessoa_id: null, nome, inicio: '2025-03-15', fim: '2029-03-14', substitui_id: null, encerrado_em: null, acrescentado_em: null, acrescentado_por: null,
  conferencia: null, conferido_em: null, motivo_recusa: null, ...extra,
})
const ELIAS = cargo('d1', 1, 'Presidente', 'Elias Barbosa', { pessoa_id: 'elias' })
const NATAN = cargo('d2', 2, 'Vice-presidente', 'Natan Ribeiro')
const DAVI = cargo('d5', 5, '2º Tesoureiro', 'Davi Moura Lima', { fim: '2027-12-31', acrescentado_em: '2027-01-18T13:00:00Z', conferencia: 'conferido', conferido_em: '2027-01-18T13:00:00Z' })
const VIGOR = [ELIAS, NATAN, DAVI]
const conta = (id: string, extra: Partial<CargoParaTirar> = {}): CargoParaTirar => ({
  id, impede: null, valido_ate: '2027-12-31', volta_id: null, pergunta: false, fica_sem_presidente: false, acesso: 'Elias Barbosa', avisado: 'Elias Barbosa', ...extra,
})
const tirado = (extra: Partial<CargoTirado> = {}): CargoTirado => ({
  id: 't1', tirado_em: '2027-01-20T13:00:00Z', devolvido_em: null, linha: DAVI, tirado_por: 'Rute Almeida', motivo: 'Ele é de outra igreja.', impede: null, valido_ate: '2027-12-31', sai_id: null, pergunta: false,
  acesso: 'Elias Barbosa', avisado: 'Elias Barbosa', ...extra,
})

describe('a faixa de como a diretoria fica sem o cargo', () => {
  it('a validade que cresce, a que não muda, a que encurta e a diretoria sem Presidente', () => {
    assert.deepEqual(faixaSemOCargo(ATA, conta('d5', { valido_ate: '2029-03-14' })), {
      tipo: 'ok',
      titulo: 'A diretoria passa a valer até 14/03/2029',
      texto: 'Hoje ela vale só até 31/12/2027, por causa do cargo lançado por engano.',
    })
    assert.equal(faixaSemOCargo(ATA, conta('d2')).titulo, 'A diretoria continua valendo até 31/12/2027')
    assert.deepEqual([faixaSemOCargo(ATA, conta('d2', { valido_ate: '2027-06-30' })).tipo, faixaSemOCargo(ATA, conta('d2', { valido_ate: '2027-06-30' })).titulo], ['atencao', 'A diretoria passa a valer até 30/06/2027'])
    assert.deepEqual(faixaSemOCargo(ATA, conta('d1', { fica_sem_presidente: true, valido_ate: '2029-03-14' })), {
      tipo: 'atencao',
      titulo: 'A diretoria fica sem Presidente',
      texto: 'Depois de tirar, acrescente o cargo certo à mesma ata.',
    })
  })
})

describe('o histórico da Minha igreja', () => {
  const depois = [ELIAS, NATAN]
  const ata = { ...ATA, valido_ate: '2029-03-14' }
  it('o acréscimo continua, e a retirada vem depois, com o cargo e o nome, sem o motivo', () => {
    assert.deepEqual(historicoDaDiretoria(ata, [ata], depois, [tirado()]).map((e) => [e.tipo, e.titulo, e.detalhe]), [
      ['ata', 'Ata da eleição · a diretoria toda', '15/03/2025 · 2 cargos · mandato até 14/03/2029'],
      ['acrescentados', 'Cargos acrescentados à mesma ata', '18/01/2027 · 2º Tesoureiro'],
      ['tirado', 'Cargo tirado: lançado por engano', '20/01/2027 · 2º Tesoureiro (Davi Moura Lima)'],
    ])
  })
  it('devolvido, o cargo volta para a lista e o histórico diz as duas coisas; o de outra ata não entra', () => {
    const r = historicoDaDiretoria(ata, [ata], VIGOR, [tirado({ devolvido_em: '2027-01-22T13:00:00Z' }), tirado({ id: 't2', linha: { ...DAVI, id: 'x', documento_id: 'outra-ata' } })])
    assert.deepEqual(r.slice(2).map((e) => [e.titulo, e.detalhe]), [
      ['Cargo tirado: lançado por engano', '20/01/2027 · 2º Tesoureiro (Davi Moura Lima)'],
      ['Cargo devolvido à diretoria', '22/01/2027 · 2º Tesoureiro (Davi Moura Lima)'],
    ])
  })
  it('no mesmo dia, o acréscimo vem antes da retirada, e a retirada antes da devolução', () => {
    const r = historicoDaDiretoria(ata, [ata], VIGOR, [tirado({ tirado_em: '2027-01-18T15:00:00Z', devolvido_em: '2027-01-18T16:00:00Z' })])
    assert.deepEqual(r.map((e) => e.titulo).slice(1), ['Cargos acrescentados à mesma ata', 'Cargo tirado: lançado por engano', 'Cargo devolvido à diretoria'])
  })
  it('o eleito da parcial tirado: a eleição continua no histórico com o nome dele', () => {
    const parcial = { ...ata, id: 'parcial', recompoe_id: 'ata', valido_de: '2026-12-01', valido_ate: null }
    const eleito = cargo('e1', 1, 'Vice-presidente', 'Josué Pereira Neto', { documento_id: 'parcial', substitui_id: 'd2', inicio: '2026-12-01' })
    const r = historicoDaDiretoria(ata, [ata, parcial], depois, [tirado({ linha: eleito })])
    assert.deepEqual([r[1].titulo, r[1].detalhe], ['Eleição parcial · Vice-presidente', '01/12/2026 · Natan Ribeiro saiu, Josué Pereira Neto entrou'])
  })
})

type Telas = typeof Tirar & { BlocoQuemPreside: typeof BlocoQuemPreside; avisoAoAceitarAAta: typeof avisoAoAceitarAAta; montarTela: typeof montarTela }
const andar = () => new Promise((ok) => setTimeout(ok, 5))

describe('as telas', () => {
  let m: Telas
  const fetchDeVerdade = globalThis.fetch
  let respostas: Record<string, { corpo: unknown; status?: number }>
  let pedidos: { funcao: string; corpo: unknown }[]
  let concluiu: { erro: string | null; sucesso: string }[]
  let tela: ReturnType<typeof montarTela> | null = null
  const concluir = (r: { erro: string | null }, sucesso: string) => void concluiu.push({ erro: r.erro, sucesso })

  before(async () => {
    m = await montar<Telas>(
      'cargo-por-engano',
      `export * from './src/telas/igrejas/TirarCargo'
       export { BlocoQuemPreside } from './src/telas/igrejas/QuemPreside'
       export { avisoAoAceitarAAta } from './src/utilitarios/quemPreside'
       export { montarTela } from 'react'`,
      ENV,
      { react: 'testes/unidade/apoio/reactDeMentira.ts', 'react-router': 'testes/unidade/apoio/origemDeMentira.ts' },
    )
    // o link da ata se renova sozinho de tempos em tempos
    Object.assign(globalThis, { window: { setInterval, clearInterval } })
    globalThis.fetch = (async (endereco: RequestInfo | URL, init?: RequestInit) => {
      const funcao = new URL(String(endereco)).pathname.replace('/rest/v1/rpc/', '')
      if (!funcao.includes('/')) pedidos.push({ funcao, corpo: init?.body ? JSON.parse(String(init.body)) : null })
      const r = respostas[funcao] ?? { corpo: funcao.includes('/sign/') ? { signedURL: '/ata' } : null }
      return new Response(JSON.stringify(r.corpo), { status: r.status ?? 200, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
    Reflect.deleteProperty(globalThis, 'window')
  })
  beforeEach(() => {
    respostas = {}
    pedidos = []
    concluiu = []
  })
  afterEach(() => {
    tela?.desmontar()
    tela = null
  })
  const texto = () => tela!.texto()
  const campo = () => tela!.achar((n) => n.tipo === 'textarea')[0]
  const escrever = async (v: string) => {
    tela!.escrever(campo(), v)
    await andar()
  }
  const enviar = async () => {
    tela!.enviar()
    await andar()
  }
  const escolher = async (id: string) => {
    tela!.escrever(tela!.achar((n) => n.tipo === 'input' && n.props.value === id)[0], id)
    await andar()
  }

  async function formulario(contas: CargoParaTirar[], diretoria = VIGOR) {
    respostas.cargos_para_tirar = { corpo: contas }
    tela = m.montarTela(h(m.FormTirarCargo, { igrejaId: 'igreja', ata: ATA, vigor: VIGOR, diretoria, aoConcluir: concluir, aoCancelar: () => {} }))
    await andar()
  }

  it('o formulário: os cargos, como fica, o que acontece e a mensagem de quem foi avisado', async () => {
    await formulario([conta('d1'), conta('d2'), conta('d5', { valido_ate: '2029-03-14' })])
    assert.match(texto(), /Só para o cargo que nunca deveria ter entrado\. Se a pessoa saiu do cargo \(renúncia, falecimento\), cancele e registre a eleição parcial\./)
    assert.equal(tela!.botao('Tirar da diretoria').props.disabled, true)
    assert.doesNotMatch(texto(), /O que acontece/)
    await escolher('d5')
    assert.match(texto(), /A diretoria passa a valer até 14\/03\/2029/)
    assert.match(texto(), /Davi Moura Lima sai da diretoria na hora\. A ata não muda\./)
    assert.match(texto(), /Nada se apaga: fica guardado quem tirou, quando e o motivo\./)
    assert.match(texto(), /Elias Barbosa, que preside a igreja, é avisado no sino\./)
    assert.match(texto(), /Se tirar é que foi o engano, dá para devolver\./)
    // o motivo falta: nada vai ao banco
    await enviar()
    assert.match(texto(), /Escreva por que foi engano \(de 3 a 500 letras\): fica na auditoria\./)
    assert.deepEqual(pedidos.map((p) => p.funcao), ['cargos_para_tirar'])
    await escrever('  Ele é de outra igreja.  ')
    respostas.tirar_cargo_por_engano = { corpo: { pergunta: false, avisado: 'Elias Barbosa' } }
    await enviar()
    assert.deepEqual(pedidos.at(-1), { funcao: 'tirar_cargo_por_engano', corpo: { p_id: 'd5', p_motivo: 'Ele é de outra igreja.' } })
    assert.deepEqual(concluiu, [{ erro: null, sucesso: 'Cargo tirado da diretoria. Elias Barbosa, que preside a igreja, foi avisado.' }])
  })

  it('o de Presidente: o acesso continua, a pendência de 7 dias, e a mensagem do que falta', async () => {
    await formulario([conta('d1', { pergunta: true, fica_sem_presidente: true, acesso: 'Rui Prado', avisado: 'Rui Prado' })])
    await escolher('d1')
    assert.match(texto(), /A diretoria fica sem Presidente/)
    assert.match(texto(), /O acesso de presidente da igreja continua com Rui Prado\. Nada muda sozinho\./)
    assert.match(texto(), /Abre a pendência “Quem preside a igreja\?”, para a secretaria e a presidência acertarem em 7 dias\./)
    assert.match(texto(), /Rui Prado é avisado no sino\./)
    await escrever('Escolhi o nome errado.')
    respostas.tirar_cargo_por_engano = { corpo: { pergunta: true, avisado: 'Rui Prado' } }
    await enviar()
    assert.equal(concluiu[0].sucesso, 'Cargo tirado da diretoria. Falta acertar quem preside a igreja.')
  })

  it('quem veio de eleição parcial: antes de tirar, a tela diz quem volta', async () => {
    const ana = cargo('d3', 3, 'Secretária', 'Ana Clara Moreira', { encerrado_em: '2026-12-01' })
    await formulario([conta('d5', { volta_id: 'd3', avisado: null })], [...VIGOR, ana])
    await escolher('d5')
    assert.match(texto(), /Ana Clara Moreira volta para o cargo de Secretária\./)
    assert.doesNotMatch(texto(), /avisado no sino/)
  })

  it('o cargo que não sai: a frase do banco no lugar do que acontece, e o botão desligado; a recusa na hora fica na tela', async () => {
    const PROPRIO = 'É o seu cargo: outra pessoa da secretaria ou da presidência precisa fazer isso.'
    await formulario([conta('d1', { impede: PROPRIO }), conta('d2')])
    await escolher('d1')
    assert.ok(texto().includes(PROPRIO))
    assert.equal(tela!.botao('Tirar da diretoria').props.disabled, true)
    assert.doesNotMatch(texto(), /O que acontece/)
    await escolher('d2')
    await escrever('Engano de quem lançou.')
    respostas.tirar_cargo_por_engano = { status: 400, corpo: { code: 'P0001', message: 'Este cargo já foi tirado. Atualize a página.' } }
    await enviar()
    assert.match(texto(), /Este cargo já foi tirado\. Atualize a página\./)
    assert.deepEqual(concluiu, [])
  })

  it('os tirados: quem, quando e o motivo; o botão só quando dá para devolver; o devolvido não aparece', () => {
    const FRASE = 'Não dá para devolver: o cargo de 2º Tesoureiro já é de Lucas Rocha Nunes.'
    tela = m.montarTela(h(m.CargosTirados, { tirados: [tirado(), tirado({ id: 't2', impede: FRASE }), tirado({ id: 't3', devolvido_em: '2027-01-21T13:00:00Z' })], ata: ATA, diretoria: VIGOR, concluir }))
    assert.match(texto(), /Tirados por engano no lançamento \(2\)/)
    assert.match(texto(), /2º Tesoureiro: Davi Moura LimaRute Almeida tirou em 20\/01\/2027“Ele é de outra igreja\.”/)
    assert.ok(texto().includes(FRASE))
    assert.equal(tela.botoes('Devolver à diretoria').length, 1)
  })

  it('devolver: a janela diz o que volta e o que não volta, pede o motivo e avisa', async () => {
    tela = m.montarTela(h(m.CargosTirados, { tirados: [tirado({ sai_id: 'd2' })], ata: { ...ATA, valido_ate: '2029-03-14' }, diretoria: VIGOR, concluir }))
    tela.tocar(tela.botao('Devolver à diretoria'))
    await andar()
    assert.match(texto(), /Devolver Davi Moura Lima à diretoria\?Use quando tirar o cargo é que foi o engano\./)
    assert.match(texto(), /Volta o cargo de 2º Tesoureiro, com o mesmo mandato: de 15\/03\/2025 a 31\/12\/2027\./)
    assert.match(texto(), /Natan Ribeiro deixa de novo o cargo de Vice-presidente\./)
    assert.match(texto(), /A diretoria passa a valer até 31\/12\/2027, porque vale o menor mandato\./)
    assert.match(texto(), /Elias Barbosa, que preside a igreja, é avisado no sino\./)
    assert.match(texto(), /Não volta o aviso que já foi mandado\. A retirada e a devolução ficam guardadas\./)
    await enviar()
    assert.match(texto(), /Escreva por que devolver \(de 3 a 500 letras\): fica na auditoria\./)
    await escrever('Conferi de novo.')
    respostas.devolver_cargo = { corpo: { pergunta: false, avisado: 'Elias Barbosa' } }
    await enviar()
    assert.deepEqual(pedidos.at(-1), { funcao: 'devolver_cargo', corpo: { p_id: 't1', p_motivo: 'Conferi de novo.' } })
    assert.deepEqual(concluiu, [{ erro: null, sucesso: 'Cargo devolvido à diretoria. Elias Barbosa, que preside a igreja, foi avisado.' }])
  })

  it('a pergunta que nasceu do cargo tirado, no computador e no celular', () => {
    const duvida: DuvidaQuemPreside = {
      id: 'q', documento_id: 'ata', igreja_id: 'igreja', igreja: 'Igreja Missão Rio Verde', cargo: 'Presidente', eleito: 'Josué Pereira Neto', eleito_ligado: true, posse: '2027-01-20', prazo: '2099-01-27',
      conferida_em: '2025-03-20', quem_tem_id: 'elias', quem_tem: 'Elias Barbosa', quem_tem_numero: 21, parcial: false, cargo_tirado: true,
    }
    tela = m.montarTela(h(m.BlocoQuemPreside, { duvida, eu: 'rute', concluir, recarregar: () => {} }))
    assert.ok(
      texto().includes(
        'O cargo de Presidente (Josué Pereira Neto) foi tirado da diretoria em 20/01/2027: tinha sido lançado por engano. Sem esse cargo, o sistema não sabe quem preside a igreja. Hoje o acesso de presidente da igreja é de Elias Barbosa, ministro nº 0021.',
      ),
      texto(),
    )
    assert.ok(texto().includes('foi tirado em 20/01/2027, por engano no lançamento. Hoje o acesso é de Elias Barbosa (nº 0021).'), texto())
    assert.doesNotMatch(texto(), /A ata da diretoria/)
  })

  it('o aviso antes de aceitar a ata: a pergunta de um cargo tirado se fecha também com a posse de antes da retirada', () => {
    const pendente = { ...ATA, id: 'nova', situacao: 'pendente' } as DocumentoIgreja
    const linha = { ...ELIAS, documento_id: 'nova', inicio: '2027-01-02' }
    const duvida = { posse: '2027-01-20', quem_tem: 'Elias Barbosa', quem_tem_id: 'elias', cargo_tirado: false }
    assert.equal(m.avisoAoAceitarAAta([pendente], [linha], duvida, 'rute', '2027-01-21'), null)
    assert.ok(m.avisoAoAceitarAAta([pendente], [linha], { ...duvida, cargo_tirado: true }, 'rute', '2027-01-21'))
  })
})
