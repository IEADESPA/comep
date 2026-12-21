// O obrigatório não sai da credencial, por nenhum caminho do editor (PROJETO.md, 4.5): nem tirando o item, nem apagando o
// dado do texto, nem deixando pequeno, transparente, da cor do fundo, coberto ou fora do cartão. O salvar diz o que falta.
// O banco confere a mesma lista (testes/banco/credencial_obrigatorios.test.ts). Rodar: npm test

import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  conferirModelo,
  faltasDoModelo,
  MODELO_PADRAO,
  MODELO_READEQUACAO,
  obrigatoriosQueFaltam,
  papelDoItem,
  podeTirar,
  type Elemento,
  type ModeloCredencial,
} from '../../src/utilitarios/modeloCredencial.ts'
import { ACEITOS, mudar, RECUSADOS } from './apoio/desenhosSemObrigatorio.ts'
import { montar } from './apoio/montar.ts'

const itens = (m: ModeloCredencial) => [...m.frente.elementos, ...m.verso.elementos]
const item = (m: ModeloCredencial, id: string) => itens(m).find((e) => e.id === id)!
const noNome = (mudanca: object) => mudar(MODELO_PADRAO, (e) => (e.id === 'nome' ? ({ ...e, ...mudanca } as Elemento) : e))

describe('o obrigatório que saiu, ou que não dá para ler', () => {
  for (const [nome, { tipo, desenho, faltam }] of Object.entries(RECUSADOS)) {
    it(nome, () => {
      assert.deepEqual(obrigatoriosQueFaltam(desenho, tipo).sort(), [...faltam].sort())
      const faltas = faltasDoModelo(desenho, tipo)
      assert.equal(faltas.length, faltam.length)
      // a tela do editor mostra o mesmo aviso, uma vez só
      for (const aviso of faltas) assert.equal(conferirModelo(desenho, tipo).filter((a) => a === aviso).length, 1, aviso)
    })
  }
  for (const [nome, { tipo, desenho }] of Object.entries(ACEITOS)) {
    it(`aceita: ${nome}`, () => assert.deepEqual(faltasDoModelo(desenho, tipo), []))
  }

  it('a cor do fundo: o nome branco no branco e o QR Code claro não contam', () => {
    assert.deepEqual(obrigatoriosQueFaltam(noNome({ cor: '#ffffff' }), 'padrao'), ['nome'])
    assert.deepEqual(obrigatoriosQueFaltam(noNome({ cor: '#e4e4e7' }), 'padrao'), ['nome'])
    assert.deepEqual(obrigatoriosQueFaltam(mudar(MODELO_PADRAO, (e) => (e.tipo === 'qr' ? { ...e, cor: '#fde68a' } : e)), 'padrao'), ['qr'])
    assert.deepEqual(obrigatoriosQueFaltam(mudar(MODELO_READEQUACAO, (e) => (e.tipo === 'faixa' ? { ...e, corTexto: e.cor2 } : e)), 'readequacao'), ['faixa'])
    // o nome do COMEP é branco em cima da faixa do alto: sem ela, some
    assert.deepEqual(obrigatoriosQueFaltam(mudar(MODELO_PADRAO, (e) => (e.id === 'faixa-topo' ? null : e)), 'padrao'), ['comep'])
    // com uma imagem de fundo, a cor não se confere (a tela mostra)
    const comImagem = noNome({ cor: '#ffffff' })
    comImagem.frente.imagem = '0f0e0d0c-0b0a-4908-8706-050403020100.png'
    assert.deepEqual(obrigatoriosQueFaltam(comImagem, 'padrao'), [])
  })

  it('coberto por outro item: não conta; por baixo dele ou só encostado, conta', () => {
    const tampa = (mudanca: object = {}): Elemento =>
      ({ id: 'tampa', tipo: 'forma', forma: 'retangulo', x: 26, y: 14, w: 57, h: 6, rotacao: 0, cor: '#ffffff', cor2: null, angulo: 90, raio: 0, borda: 0, corBorda: '#000000', opacidade: 1, ...mudanca }) as Elemento
    const com = (...elementos: Elemento[]) => ({ ...MODELO_PADRAO, frente: { ...MODELO_PADRAO.frente, elementos } })
    const daFrente = MODELO_PADRAO.frente.elementos
    assert.deepEqual(obrigatoriosQueFaltam(com(...daFrente, tampa()), 'padrao'), ['nome'])
    assert.deepEqual(obrigatoriosQueFaltam(com(tampa(), ...daFrente), 'padrao'), [])
    assert.deepEqual(obrigatoriosQueFaltam(com(...daFrente, tampa({ opacidade: 0.3 })), 'padrao'), [])
    assert.deepEqual(obrigatoriosQueFaltam(com(...daFrente, tampa({ y: 12, h: 3 })), 'padrao'), [])
  })

  it('o aviso diz o que falta e o que fazer, em português simples', () => {
    const avisos = (caso: string) => faltasDoModelo(RECUSADOS[caso].desenho, RECUSADOS[caso].tipo).join(' ')
    assert.equal(avisos('o {nome} apagado do texto'), 'O nome do associado não aparece.')
    assert.equal(avisos('sem o símbolo do COMEP'), 'O símbolo do COMEP (o logo do sistema) não aparece.')
    assert.equal(avisos('a readequação sem a faixa'), 'A faixa “Em readequação” não aparece.')
    assert.equal(avisos('o QR Code com 14,9 mm'), 'Verso: o QR Code tem menos de 15 mm e pode não ser lido pela câmera.')
    assert.equal(avisos('a foto com 17,9 mm de largura'), 'Frente: a foto tem menos de 18 × 24 mm.')
    assert.match(avisos('a foto fora do cartão'), /^Frente: Foto do associado passa da borda do cartão/)
    assert.match(avisos('o nome com letra de 5,1 pt'), /tem a letra menor que 5,2 pt/)
    assert.match(avisos('o nome numa caixa estreita'), /não cabe na caixa dele/)
  })
})

describe('o botão "Tirar da credencial"', () => {
  it('cada obrigatório sozinho não sai; a faixa, só no modelo de readequação', () => {
    for (const id of ['nome', 'validade', 'qr', 'foto', 'logo', 'sigla']) assert.equal(podeTirar(MODELO_PADRAO, item(MODELO_PADRAO, id), 'padrao'), false, id)
    assert.equal(podeTirar(MODELO_READEQUACAO, item(MODELO_READEQUACAO, 'faixa'), 'readequacao'), false)
    assert.equal(podeTirar(MODELO_READEQUACAO, item(MODELO_READEQUACAO, 'faixa'), 'grupo'), true)
    assert.equal(papelDoItem(item(MODELO_READEQUACAO, 'faixa'), 'readequacao'), 'obrigatorio')
    assert.equal(papelDoItem(item(MODELO_READEQUACAO, 'faixa'), 'grupo'), 'opcional')
  })

  it('sai se houver outro que conte; o outro fora do cartão não serve', () => {
    assert.equal(podeTirar(MODELO_PADRAO, item(MODELO_PADRAO, 'numero'), 'padrao'), true, 'o nº está também no rodapé do verso')
    const { desenho } = ACEITOS['um nome a mais, fora do cartão, com o outro inteiro']
    assert.equal(podeTirar(desenho, item(desenho, 'foto'), 'padrao'), false)
    assert.equal(podeTirar(desenho, item(desenho, 'foto-2'), 'padrao'), true)
  })

  it('a assinatura do presidente é padrão (vem pronta, mas pode sair), e não o nome do COMEP', () => {
    assert.equal(papelDoItem(item(MODELO_PADRAO, 'assinatura')), 'padrao')
    assert.equal(podeTirar(MODELO_PADRAO, item(MODELO_PADRAO, 'assinatura'), 'padrao'), true)
  })
})

describe('a janela de salvar do editor', () => {
  let Salvar: ComponentType<Record<string, unknown>>

  before(async () => {
    ;({ Salvar } = await montar<{ Salvar: typeof Salvar }>('credencial-salvar', `export { Salvar } from './src/telas/credencial/EditorModelo'`, {
      VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia', BASE_URL: '/',
    }))
  })

  const janela = (modelo: ModeloCredencial) =>
    renderToStaticMarkup(h(Salvar, { m: { id: 'm1', nome: 'Ministro (padrão)', tipo: 'padrao', em_uso: true, pessoas: 3 }, modelo, avisos: conferirModelo(modelo, 'padrao'), aoFechar() {}, aoSalvar() {} }))
  const fechados = (html: string) => [...html.matchAll(/<button[^>]*disabled=""[^>]*>([^<]*)/g)].map((b) => b[1])

  it('com tudo no lugar, salva', () => {
    const html = janela(MODELO_PADRAO)
    assert.deepEqual(fechados(html), [])
    assert.doesNotMatch(html, /Ainda não dá para salvar/)
  })

  it('faltando um obrigatório, diz o que falta e não salva (nem para usar, nem sem usar)', () => {
    const html = janela(RECUSADOS['o {nome} apagado do texto'].desenho)
    assert.match(html, /Ainda não dá para salvar/)
    assert.match(html, /O nome do associado não aparece\./)
    assert.deepEqual(fechados(html), ['Salvar e usar', 'Salvar sem usar ainda'])
  })

  it('o aviso que não é de obrigatório não impede', () => {
    const html = janela(mudar(MODELO_PADRAO, (e) => (e.id === 'titulo' ? ({ ...e, x: 60 }) : e)))
    assert.match(html, /Confira antes de salvar/)
    assert.deepEqual(fechados(html), [])
  })
})
