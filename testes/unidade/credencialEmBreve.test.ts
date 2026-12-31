// A credencial enquanto o módulo está "Em breve" (src/componentes/menu.ts): nenhuma tela de fora do módulo a mostra nem a
// busca. A aba Credencial da ficha do ministro mostra "Em breve", como o resto do
// módulo, e volta sozinha quando o módulo abrir. Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { before, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router'
import type { FichaAssociado } from '../../src/dados/associados.ts'
import type { PacoteCredenciais } from '../../src/dados/credencial.ts'
import { DADOS_EXEMPLO } from '../../src/utilitarios/modeloCredencial.ts'
import { montar } from './apoio/montar.ts'
import type { cargaPronta } from './apoio/useCarregarDeMentira.ts'

const PESSOA = DADOS_EXEMPLO.pessoa_id

const ficha: FichaAssociado = {
  associado: {
    id: 'a1', pessoa_id: PESSOA, numero_registro: 1234, situacao: 'ativo', forma_admissao: 'cadastro_inicial', admitido_em: '2021-06-01', assembleia_data: null,
    assembleia_ata: null, observacoes: null, nome: DADOS_EXEMPLO.nome, email: null, telefone: null, tem_login: false, titulo_id: null, titulo: 'Evangelista',
    igreja_id: null, igreja: null, funcao: null, jubilado: false, pastor_presidente: false, categoria_contribuicao: 'nao_presidente',
  },
  titulos: [],
  vinculos: [],
  identidade: { cpf: null, nome_pai: null, nome_mae: null },
  pendencias: [],
}
const pacote: PacoteCredenciais = { fim_mandato: '2029-12-31', texto_verso: 'Credencial pessoal.', modelo: null, modelos: {}, credenciais: [{ ...DADOS_EXEMPLO }] }

type Telas = { DetalheMinistro: ComponentType; ITENS_MENU: { caminho: string; pronto: boolean }[]; cargaPronta: typeof cargaPronta }

describe('a aba Credencial da ficha do ministro', () => {
  let telas: Telas

  before(async () => {
    telas = await montar<Telas>(
      'credencial-em-breve',
      `export { DetalheMinistro } from './src/telas/ministros/DetalheMinistro'
       export { ITENS_MENU } from './src/componentes/menu'
       export { cargaPronta } from './testes/unidade/apoio/useCarregarDeMentira'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia', BASE_URL: '/' },
      { 'src/estado/useCarregar.ts': 'testes/unidade/apoio/useCarregarDeMentira.ts' },
    )
    Object.assign(globalThis, { window: { location: { origin: 'https://exemplo.invalido' } } })
  })

  /** A aba, com o módulo aberto ou fechado (só nesta cópia do menu; o campo `pronto` do repositório não muda). */
  function aba(aberto: boolean): string {
    telas.ITENS_MENU.find((i) => i.caminho === '/credenciais')!.pronto = aberto
    // a mesma resposta serve à busca da ficha e à da credencial
    telas.cargaPronta.atual = { situacao: 'ok', dados: { ficha, titulos: [], igrejas: [], valores: [], situacao: null, falta: { faltou: [], erro: '' }, aLigar: null, suspensao: null, ...pacote } }
    return renderToStaticMarkup(
      h(MemoryRouter, { initialEntries: [`/ministros/${PESSOA}/credencial`] }, h(Routes, null, h(Route, { path: '/ministros/:pessoaId/:aba', element: h(telas.DetalheMinistro) }))),
    )
  }

  it('com o módulo em "Em breve": a página "Em breve", sem a credencial e sem os botões dela', () => {
    const html = aba(false)
    assert.ok(html.includes(DADOS_EXEMPLO.nome), 'a ficha continua abrindo')
    assert.match(html, />Em breve</)
    assert.match(html, /Esta parte do sistema está sendo preparada e chega numa próxima atualização\./)
    assert.ok(!html.includes('Credencial de '), 'o cartão não aparece')
    assert.ok(!/Imprimir|Gerar nova/.test(html), 'os botões não aparecem')
  })

  it('com o módulo aberto: a aba volta sozinha, com o cartão e os botões', () => {
    const html = aba(true)
    assert.ok(html.includes('Credencial de '))
    assert.match(html, /Imprimir/)
    assert.doesNotMatch(html, />Em breve</)
  })
})

describe('fora do módulo, nenhuma tela busca a credencial sem conferir o "Em breve"', () => {
  it('quem usa a credencial de alguém confere emBreve("/credenciais") no mesmo arquivo', () => {
    const src = new URL('../../src/', import.meta.url)
    const usam = readdirSync(src, { recursive: true, encoding: 'utf8' })
      .map((a) => a.replaceAll('\\', '/'))
      .filter((a) => /\.tsx?$/.test(a) && !a.startsWith('telas/credencial/') && a !== 'dados/credencial.ts')
      .map((a) => ({ a, texto: readFileSync(new URL(a, src), 'utf8') }))
      .filter(({ texto }) => /\b(dadosCredenciais|substituirCredencial|publicarFoto|CredencialNaTela)\b|rpc\('(dados_credenciais|substituir_credencial|registrar_foto_publica|registrar_novo_mandato)'/.test(texto))
    assert.deepEqual(usam.map(({ a }) => a), ['telas/ministros/DetalheMinistro.tsx'])
    for (const { a, texto } of usam) assert.ok(texto.includes("emBreve('/credenciais')"), a)
  })
})
