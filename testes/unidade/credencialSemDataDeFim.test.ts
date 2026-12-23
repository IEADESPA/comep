// A credencial sem a data do fim do mandato (issue #163): o cartão dizia "Válida até enquanto ativo". Sem a data, diz
// "Válida enquanto associado ativo" no cartão (na tela e na impressa), na Minha credencial e na página pública do QR Code;
// com a data, nada muda, e quem não é mais associado ativo nunca lê "válida". As versões gravadas do desenho não mudam: o
// "até" sai ao desenhar. As telas são as de verdade, com a busca já respondida. Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { before, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router'
import { emBreve } from '../../src/componentes/menu.ts'
import type { DadosCredencial, PacoteCredenciais, Validacao } from '../../src/dados/credencial.ts'
import type { ContextoSessao } from '../../src/estado/contexto.ts'
import {
  DADOS_EXEMPLO,
  desenhoDoModelo,
  MODELO_EM_BRANCO,
  MODELO_PADRAO,
  MODELO_READEQUACAO,
  preencher,
  PRONTOS,
  valoresDaCredencial,
  type ModeloCredencial,
} from '../../src/utilitarios/modeloCredencial.ts'
import { montar } from './apoio/montar.ts'
import type { cargaPronta } from './apoio/useCarregarDeMentira.ts'

const FRASE = 'Válida enquanto associado ativo'
/** O que não casa: "até enquanto", e o "Válida até" sem data nenhuma depois. */
const NAO_CASA = /até:?\s+enquanto|enquanto ativo|v[áa]lidas? até(?!:? (?:\d{2}\/\d{2}\/\d{4}|o fim do mandato))/i

const semData = valoresDaCredencial({ ...DADOS_EXEMPLO, valida_ate: null }, 'Texto do verso')
const comData = valoresDaCredencial(DADOS_EXEMPLO, 'Texto do verso')

/** Os textos da frente, na ordem do desenho. */
const textos = (m: ModeloCredencial, valores: typeof semData) =>
  m.frente.elementos.flatMap((e) => (e.tipo === 'texto' ? [preencher(e.texto, valores)] : [])).join(' ')

describe('o cartão sem a data do fim do mandato', () => {
  const modelos = { MODELO_PADRAO, MODELO_READEQUACAO, MODELO_EM_BRANCO, ...Object.fromEntries(PRONTOS.map((p) => [p.nome, p.modelo])) }

  it(`todos os modelos do sistema dizem "${FRASE}"`, () => {
    for (const [nome, modelo] of Object.entries(modelos)) {
      assert.ok(textos(modelo, semData).includes(FRASE), `${nome}: ${textos(modelo, semData)}`)
      assert.doesNotMatch(textos(modelo, semData), NAO_CASA, nome)
    }
  })

  it('com a data, continuam dizendo "Válida até" e a data', () => {
    for (const [nome, modelo] of Object.entries(modelos)) assert.ok(textos(modelo, comData).includes('Válida até 31/12/2029'), nome)
  })

  it('o modelo já gravado, com o texto escrito de outro jeito, também casa; o resto do texto fica', () => {
    for (const [escrito, sem, com] of [
      ['Válida até {validade}', 'Válida enquanto associado ativo', 'Válida até 31/12/2029'],
      ['VÁLIDA ATÉ: {validade}', 'VÁLIDA enquanto associado ativo', 'VÁLIDA ATÉ: 31/12/2029'],
      ['Nº {numero} · válido até {validade} · {igreja}', 'Nº 1234 · válido enquanto associado ativo · IEADMEP', 'Nº 1234 · válido até 31/12/2029 · IEADMEP'],
      ['Validade: {validade}', 'Validade: enquanto associado ativo', 'Validade: 31/12/2029'],
      ['Validade até {validade}', 'Validade enquanto associado ativo', 'Validade até 31/12/2029'],
      ['Vale até {validade}', 'Vale enquanto associado ativo', 'Vale até 31/12/2029'],
      ['Válida até', 'Válida', 'Válida até'],
      ['Válida até:', 'Válida', 'Válida até:'],
      // não é a validade: fica como está
      ['Nº {numero} · prazo até {prazo}', 'Nº 1234 · prazo até 02/04/2027', 'Nº 1234 · prazo até 02/04/2027'],
      ['Válida até o fim do mandato', 'Válida até o fim do mandato', 'Válida até o fim do mandato'],
    ]) {
      assert.equal(preencher(escrito, semData), sem)
      assert.equal(preencher(escrito, comData), com)
    }
  })

  it('a versão gravada do desenho não muda', () => {
    const gravado = structuredClone(MODELO_PADRAO)
    textos(desenhoDoModelo('padrao', gravado), semData)
    assert.deepEqual(gravado, MODELO_PADRAO)
  })
})

/** O texto do verso que o banco traz de fábrica: o último "set default" das migrações. */
function versoPadraoDoBanco(): string {
  const pasta = new URL('../../supabase/migrations/', import.meta.url)
  const achados = readdirSync(pasta)
    .sort()
    .flatMap((f) => [...readFileSync(new URL(f, pasta), 'utf8').matchAll(/alter column texto_verso set default\s+((?:'[^']*'(?:\s*\|\|\s*)?)+);/g)])
  const ultimo = achados.at(-1)
  assert.ok(ultimo, 'o texto padrão do verso não foi achado nas migrações')
  return [...ultimo[1].matchAll(/'([^']*)'/g)].map((parte) => parte[1]).join('')
}

type Tela = 'GaleriaModelos' | 'MinhaCredencial' | 'ImprimirMinhaCredencial' | 'CredencialDe' | 'ImprimirCredenciais' | 'ValidarCredencial' | 'ValidadeEVerso'
type Telas = Record<Tela, ComponentType> & { cargaPronta: typeof cargaPronta; ContextoSessao: typeof ContextoSessao }

const PESSOA = DADOS_EXEMPLO.pessoa_id

/** Todas de associado ativo (no banco, situacao = 'ativo'): a credencial vale nas cinco. */
const ATIVOS: Record<string, Partial<DadosCredencial>> = {
  'em dia': {},
  jubilado: { jubilado: true },
  'com a contribuição em atraso': { em_dia: false },
  'em readequação': { readequacao: true, modelo_id: 'readequacao' },
  'com o título suspenso': { titulo_suspenso: true },
}

describe('as telas sem a data do fim do mandato', () => {
  let telas: Telas

  before(async () => {
    telas = await montar<Telas>(
      'credencial-sem-data',
      `export { MinhaCredencial, ImprimirMinhaCredencial, CredencialDe, ImprimirCredenciais } from './src/telas/credencial/Credenciais'
       export { ValidarCredencial } from './src/telas/credencial/ValidarCredencial'
       export { GaleriaModelos } from './src/telas/credencial/Modelos'
       export { ValidadeEVerso } from './src/telas/credencial/ValidadeEVerso'
       export { ContextoSessao } from './src/estado/contexto'
       export { cargaPronta } from './testes/unidade/apoio/useCarregarDeMentira'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia', BASE_URL: '/' },
      { 'src/estado/useCarregar.ts': 'testes/unidade/apoio/useCarregarDeMentira.ts' },
    )
    Object.assign(globalThis, { window: { location: { origin: 'https://exemplo.invalido' } } })
  })

  /** O texto da tela, sem as marcas do HTML. */
  function desenhar(tela: Tela, dados: unknown, rota = '/', endereco = '/'): string {
    telas.cargaPronta.atual = dados === undefined ? { situacao: 'carregando' } : { situacao: 'ok', dados }
    const sessao = { estado: { situacao: 'logado', sessao: {}, conta: { tipo: 'ok', conta: { pessoaId: PESSOA, nome: DADOS_EXEMPLO.nome, perfis: ['ministro'] } } }, sair: async () => {}, recarregarConta: () => {} }
    return renderToStaticMarkup(
      h(
        telas.ContextoSessao.Provider,
        { value: sessao as never },
        h(MemoryRouter, { initialEntries: [endereco] }, h(Routes, null, h(Route, { path: rota, element: h(telas[tela]) }))),
      ),
    )
      .replace(/<[^>]+>/g, ' ')
      .replaceAll('&quot;', '"')
      .replace(/\s+/g, ' ')
  }

  const pacote = (mudancas: Partial<DadosCredencial>): PacoteCredenciais => ({
    fim_mandato: null,
    texto_verso: 'Credencial pessoal e intransferível.',
    modelo: null,
    modelos: { readequacao: { nome: 'Ministro em readequação', tipo: 'readequacao', desenho: null } },
    credenciais: [{ ...DADOS_EXEMPLO, valida_ate: null, ...mudancas }],
  })
  const DO_CARTAO = [
    ['MinhaCredencial', '/', '/'],
    ['ImprimirMinhaCredencial', '/', '/'],
    ['CredencialDe', '/credenciais/:pessoaId', `/credenciais/${PESSOA}`],
    ['ImprimirCredenciais', '/credenciais/imprimir', `/credenciais/imprimir?p=${PESSOA}`],
  ] as const

  const conferir = (v: Partial<Validacao>) =>
    desenhar('ValidarCredencial', { situacao: 'valida', consultado_em: '2026-12-22T12:00:00Z', ...v }, '/validar/:codigo', `/validar/${DADOS_EXEMPLO.codigo}`)
  const publica = (d: Partial<DadosCredencial> = {}): Partial<Validacao> => ({
    nome: DADOS_EXEMPLO.nome,
    titulo: 'Evangelista',
    numero_registro: 1234,
    igreja: 'IEADMEP',
    foto_publica: null,
    em_dia: d.em_dia ?? true,
    valida_ate: null,
    readequacao: d.readequacao ?? false,
    prazo_readequacao: d.readequacao ? '2027-04-02' : null,
    titulo_suspenso: d.titulo_suspenso ?? false,
  })

  for (const [situacao, mudancas] of Object.entries(ATIVOS)) {
    it(`associado ativo ${situacao}: "${FRASE}" no cartão, na digital, na impressa e na página do QR Code`, () => {
      for (const [tela, rota, endereco] of DO_CARTAO) {
        const texto = desenhar(tela, pacote(mudancas), rota, endereco)
        assert.ok(texto.includes(FRASE), `${tela}: ${texto}`)
        assert.doesNotMatch(texto, NAO_CASA, tela)
      }
      const doQr = conferir(publica(mudancas))
      assert.match(doQr, /Nº 1234 · válida enquanto associado ativo/)
      assert.ok(doQr.includes(`Validade ${FRASE}`), doQr)
      assert.doesNotMatch(doQr, NAO_CASA)
    })
  }

  it('a Minha credencial e a página do QR Code não falam de uma data que não existe', () => {
    const minha = desenhar('MinhaCredencial', pacote({}))
    assert.doesNotMatch(minha, /mandato/)
    // a linha abaixo do cartão, e não só o cartão
    assert.match(minha, /Válida enquanto associado ativo · emitida em 13\/11\/2026/)
    assert.doesNotMatch(conferir(publica()), /mandato/)
  })

  it('a página do QR Code só explica o mandato quando há data: nem ao carregar, nem na que não vale', () => {
    const carregando = desenhar('ValidarCredencial', undefined, '/validar/:codigo', `/validar/${DADOS_EXEMPLO.codigo}`)
    assert.match(carregando, /Esta página mostra a situação no momento da consulta/)
    assert.doesNotMatch(carregando, /mandato/)
    for (const situacao of ['inativa', 'substituida', 'inexistente'] as const) assert.doesNotMatch(conferir({ situacao }), /mandato/, situacao)
  })

  // O verso que o banco traz diz "válida até o fim do mandato da diretoria", e a frente, sem a data, "Válida enquanto
  // associado ativo". O texto novo espera a aprovação (#163): a falha só é tolerada ("todo") com o módulo em "Em breve".
  // Aberto o módulo, a contradição derruba a suíte.
  const ATE_ABRIR = emBreve('/minha-credencial') ? { todo: 'o texto novo do verso espera a aprovação (#163)' } : {}
  const comVersoPadrao = (mudancas: Partial<DadosCredencial>) => ({ ...pacote(mudancas), texto_verso: versoPadraoDoBanco() })

  it('com o verso padrão do banco e com a data, a frente e o verso dizem o mesmo', () => {
    const minha = desenhar('MinhaCredencial', comVersoPadrao({ valida_ate: '2099-12-31' }))
    assert.match(minha, /Válida até 31\/12\/2099/)
    assert.match(minha, /Credencial pessoal e intransferível de associado/)
    assert.doesNotMatch(minha, /enquanto associado ativo/)
  })

  // um caso por tela: a digital que falha não esconde a impressa
  for (const [tela, qual] of [['MinhaCredencial', 'digital'], ['ImprimirMinhaCredencial', 'impressa']] as const) {
    it(`a ${qual}, com o verso padrão do banco e sem a data: o verso não contradiz a frente`, ATE_ABRIR, () => {
      const texto = desenhar(tela, comVersoPadrao({}))
      assert.ok(texto.includes(FRASE), texto)
      assert.doesNotMatch(texto, /até o fim do mandato/)
    })
  }

  it('quem não é mais associado ativo, e a credencial trocada ou que não existe: não vale, e a frase não aparece', () => {
    for (const v of [{ situacao: 'inativa', nome: DADOS_EXEMPLO.nome }, { situacao: 'substituida', substituida_em: '2026-12-01T12:00:00Z' }, { situacao: 'inexistente' }] as const) {
      const texto = conferir(v)
      assert.match(texto, /NÃO VALE/, v.situacao)
      assert.doesNotMatch(texto, /enquanto associado ativo|válida enquanto/i, v.situacao)
    }
  })

  it('com a data já passada: vencida, com a data, e sem a frase', () => {
    const vencida = pacote({ valida_ate: '2020-12-31' })
    const minha = desenhar('MinhaCredencial', vencida)
    assert.match(minha, /Válida até 31\/12\/2020 .*Vencida: aguardando a renovação/)
    const doQr = conferir({ ...publica(), situacao: 'vencida', valida_ate: '2020-12-31' })
    assert.match(doQr, /VENCIDA .*Venceu em 31\/12\/2020 \(fim do mandato\)/)
    for (const texto of [minha, doQr]) assert.doesNotMatch(texto, /enquanto associado ativo/)
  })

  it('com a data no prazo, nada muda: a data e a explicação do mandato', () => {
    const minha = desenhar('MinhaCredencial', pacote({ valida_ate: '2099-12-31' }))
    assert.match(minha, /Válida até 31\/12\/2099 \(fim do mandato\)/)
    assert.match(minha, /A impressa vale até a data que está nela/)
    const doQr = conferir({ ...publica(), valida_ate: '2099-12-31' })
    assert.match(doQr, /Nº 1234 · válida até 31\/12\/2099/)
    assert.match(doQr, /Até 31\/12\/2099 \(fim do mandato\)/)
    assert.match(doQr, /A credencial vale até o fim do mandato da diretoria/)
  })

  it('Validade e verso: "Válidas" enquanto ativo, sem data; "Válidas até", com ela', () => {
    const sem = desenhar('ValidadeEVerso', { fim_mandato: null, texto_verso: 'Texto' })
    assert.match(sem, /Válidas enquanto o associado estiver ativo/)
    assert.doesNotMatch(sem, /Todas valem até/)
    const com = desenhar('ValidadeEVerso', { fim_mandato: '2099-12-31', texto_verso: 'Texto' })
    assert.match(com, /Todas valem até o fim do mandato da diretoria ?\./)
    assert.match(com, /Válidas até 31\/12\/2099/)
    // mudar o fim do mandato aqui não muda as datas dos perfis de acesso (#102)
    for (const html of [sem, com]) assert.match(html, /As datas já dadas em Perfis de acesso não mudam/)
  })

  it('Modelos: "válidas enquanto o associado estiver ativo", sem data; "válidas até", com ela', () => {
    const galeria = (fim_mandato: string | null) => desenhar('GaleriaModelos', { modelos: [], associados: 3, fim_mandato })
    assert.match(galeria(null), /3 associados · válidas enquanto o associado estiver ativo/)
    assert.match(galeria('2099-12-31'), /3 associados · válidas até 31\/12\/2099/)
  })
})
