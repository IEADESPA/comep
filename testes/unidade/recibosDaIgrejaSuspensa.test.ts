// A igreja suspensa: em quantos dias a secretaria confere o documento (5 dias úteis, coordenação de 31/12/2026).
// E Minha igreja › Recibos › Quem vê, com a igreja suspensa (o R6 da reconferência de 10/12/2026): quem preside vê quem
// tem o acesso e pode tirar, mas o formulário "Dar o acesso" não aparece, porque o banco recusa dar o acesso enquanto a
// igreja estiver suspensa; no lugar dele, a tela diz por quê. Com a igreja regular, o formulário continua lá.
// O teste monta as telas de verdade (testes/unidade/apoio/montar.ts) e as desenha com o React; a busca do "Quem vê"
// chega pronta, pelo useCarregar de mentira (apoio/useCarregarDeMentira.ts). Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import type { QuemVeOsRecibos } from '../../src/dados/recibos.ts'
import type { IgrejaDosMeusRecibos } from '../../src/telas/portal/RecibosDaIgreja.tsx'
import type { cargaPronta } from './apoio/useCarregarDeMentira.ts'
import { montar } from './apoio/montar.ts'

type Telas = {
  QuemVeOsRecibosDaIgreja: ComponentType<{ igreja: IgrejaDosMeusRecibos; meuNome: string }>
  RecibosDaIgrejaSuspensa: ComponentType<{
    igreja: unknown
    reciboId: string
    naQuemVe: boolean
    meuNome: string
    mensagem: { sucesso?: string; erro?: string }
  }>
  IgrejaSuspensa: ComponentType<{ dados: unknown; concluir: () => void }>
  cargaPronta: typeof cargaPronta
}

const SUSPENSA = 'Com a igreja suspensa, dar o acesso a outra pessoa espera a igreja voltar a ser regular.'

/** Quem vê: a Ev. Sara com o acesso (vale até o fim do mandato) e o Pb. Simão, que pode receber; cabe mais uma pessoa. */
const quemVe: QuemVeOsRecibos = {
  maximo: 2,
  ate_maximo: '2028-12-31',
  acessos: [
    { id: 'acesso-1', pessoa_id: 'p-sara', nome: 'Ev. Sara Fictícia', numero_registro: 44, ate: '2028-12-31', dado_em: '2026-12-01', vale: true },
  ],
  candidatos: [{ pessoa_id: 'p-simao', nome: 'Pb. Simão Fictício', numero_registro: 45 }],
}

describe('Minha igreja › Recibos › Quem vê, com a igreja suspensa (R6 da reconferência)', () => {
  let telas: Telas
  before(async () => {
    telas = await montar<Telas>(
      'recibos-suspensa',
      `export { QuemVeOsRecibosDaIgreja } from './src/telas/portal/RecibosDaIgreja'
       export { IgrejaSuspensa } from './src/telas/portal/DocumentosDaIgreja'
       export { RecibosDaIgrejaSuspensa } from './src/telas/portal/MinhaIgreja'
       export { cargaPronta } from './testes/unidade/apoio/useCarregarDeMentira'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { 'src/estado/useCarregar.ts': 'testes/unidade/apoio/useCarregarDeMentira.ts' },
    )
    telas.cargaPronta.atual = { situacao: 'ok', dados: quemVe }
  })

  const desenhar = (tela: ReturnType<typeof h>) => renderToStaticMarkup(h(MemoryRouter, null, tela))

  it('a igreja suspensa (pelo caminho da Minha igreja): quem tem o acesso e o "Tirar" aparecem; o "Dar o acesso", não', () => {
    const html = desenhar(
      h(telas.RecibosDaIgrejaSuspensa, {
        igreja: { id: 'igreja-ficticia', nome: 'Ministério Fictício Monte Sião', cnpj: '45612378000184', bairro: null, denominacao: null },
        reciboId: '',
        naQuemVe: true,
        meuNome: 'Pr. Saulo Fictício',
        mensagem: {},
      }),
    )
    assert.ok(html.includes('Quem vê os recibos da igreja'), 'a lista de quem vê')
    assert.ok(html.includes('Ev. Sara Fictícia'), 'quem tem o acesso')
    assert.match(html, /<button[^>]*aria-label="Tirar o acesso de Ev\. Sara Fictícia aos recibos"[^>]*>Tirar<\/button>/, 'o "Tirar"')
    assert.ok(html.includes(SUSPENSA), 'o porquê, no lugar do formulário')
    assert.ok(!html.includes('<form'), 'sem o formulário')
    assert.ok(!html.includes('Pb. Simão Fictício'), 'sem a lista de quem pode receber')
    assert.ok(!/>Dar o acesso</.test(html), 'sem o botão "Dar o acesso"')
  })

  it('a tela da igreja suspensa diz que a secretaria confere em até 5 dias úteis', () => {
    const html = desenhar(
      h(telas.IgrejaSuspensa, {
        dados: {
          igreja: { id: 'igreja-ficticia', nome: 'Ministério Fictício Monte Sião', natureza_juridica: null },
          situacao: { vencidos: ['alvara'], prazo_ate: '2027-01-31' },
          documentos: [],
          diretoria: [],
        },
        concluir: () => {},
      }),
    )
    assert.match(html, /<strong>A secretaria confere<\/strong><span>em até 5 dias úteis<\/span>/)
  })

  it('a igreja regular: o formulário "Dar o acesso" continua, com quem pode receber', () => {
    const html = desenhar(
      h(telas.QuemVeOsRecibosDaIgreja, { igreja: { id: 'igreja-ficticia', nome: 'Igreja Fictícia Vida Nova', papel: 'preside' }, meuNome: 'Pr. André Fictício' }),
    )
    assert.match(html, /<form[^>]*aria-label="Dar o acesso aos recibos"/)
    assert.ok(html.includes('Pb. Simão Fictício'))
    assert.match(html, /<button type="submit"[^>]*>Dar o acesso<\/button>/)
    assert.ok(!html.includes(SUSPENSA))
  })
})
