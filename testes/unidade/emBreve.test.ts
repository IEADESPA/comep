// O lançamento de 03/12/2026 (decisão do presidente de 26/11/2026): o menu mostra todos os módulos; o que ainda não
// entra abre a página "Em breve", também pelo endereço digitado. A lista fica no código (src/componentes/emBreve.ts).
// Rodar: npm test
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { emBreve, MODULOS_EM_BREVE } from '../../src/componentes/emBreve.ts'
import { ITENS_MENU, modulosDoInicio } from '../../src/componentes/menu.ts'

const ordenado = (lista: readonly string[]) => [...lista].sort()

describe('a lista do lançamento', () => {
  it('em breve: credencial, assembleias, votações, eventos, patrimônio, comissões, mural, diretoria e o resto', () => {
    assert.deepEqual(
      ordenado(MODULOS_EM_BREVE),
      ordenado([
        '/minha-credencial',
        '/credenciais',
        '/minhas-mensalidades',
        '/assembleias',
        '/votacoes',
        '/eventos',
        '/patrimonio',
        '/comissoes',
        '/avisos',
        '/painel-presidencia',
        '/diretoria',
      ]),
    )
  })

  it('cada endereço da lista é um item do menu (sem erro de digitação)', () => {
    for (const caminho of MODULOS_EM_BREVE) {
      assert.ok(
        ITENS_MENU.some((i) => i.caminho === caminho),
        `${caminho} não é item do menu`,
      )
    }
  })

  it('prontos: Início, Ministros e inscrições, Igrejas, Financeiro, Conselho Fiscal, Administração, Meu perfil e Minha igreja', () => {
    // Um item novo no menu cai aqui: decida se ele entra pronto ou "Em breve" (src/componentes/emBreve.ts).
    const prontos = ITENS_MENU.map((i) => i.caminho).filter((c) => !emBreve(c))
    assert.deepEqual(
      ordenado(prontos),
      ordenado([
        '/painel',
        '/meu-pedido',
        '/meu-perfil',
        '/minha-igreja',
        '/cadastrar-minha-igreja',
        '/inscricoes',
        '/ministros',
        '/igrejas',
        '/financeiro',
        '/conselho-fiscal',
        '/configuracoes',
        '/acessos',
        '/auditoria',
      ]),
    )
  })

  it('o menu continua mostrando todos os módulos, sem marca de "em breve"', () => {
    const { grupos, administracao } = modulosDoInicio(['ministro', 'presidencia'])
    const noInicio = [...grupos.flatMap((g) => g.modulos), ...administracao]
    for (const caminho of MODULOS_EM_BREVE) {
      const modulo = noInicio.find((m) => m.caminho === caminho)
      assert.ok(modulo, `${caminho} sumiu do Início`)
      assert.deepEqual(Object.keys(modulo).sort(), ['area', 'caminho', 'curto', 'icone', 'titulo'])
    }
  })
})

describe('o endereço digitado', () => {
  it('as telas de dentro de um módulo "em breve" também ficam em breve', () => {
    for (const endereco of [
      '/assembleias',
      '/assembleias/novo',
      '/assembleias/pedidos',
      '/assembleias/telao/0a1b',
      '/assembleias/presenca/0a1b/portaria',
      '/credenciais/modelos/0a1b/editar',
      '/credenciais/validade',
      '/minha-credencial?qr=1',
      '/patrimonio/emprestimos/0a1b',
      '/painel-presidencia',
      '/avisos#novo',
    ]) {
      assert.equal(emBreve(endereco), true, endereco)
    }
  })

  it('os prontos abrem, mesmo com nome parecido (avisos e diretoria dentro de outro módulo)', () => {
    for (const endereco of [
      '/painel',
      '/painel?codigo',
      '/meu-perfil/avisos',
      '/configuracoes/avisos',
      '/configuracoes/termo',
      '/minha-igreja/diretoria',
      '/igrejas/0a1b/diretoria',
      '/financeiro/caixa/contas',
      '/financeiro/contribuicoes/cobrancas',
      '/conselho-fiscal/parecer',
      '/inscricoes/0a1b',
      '/ministros/novo',
      '/auditoria',
      '/acessos',
      '/meu-pedido',
      '/cadastrar-minha-igreja',
    ]) {
      assert.equal(emBreve(endereco), false, endereco)
    }
  })
})

// ---------------------------------------------------------------------
// As rotas (src/App.tsx): toda rota de um módulo "em breve" passa pela Area do módulo, e a Area desvia para a página.
// ---------------------------------------------------------------------

type Rota = { caminho: string; elemento: string; pais: Rota[] }

/** As <Route> do App.tsx, com o caminho completo e as rotas de fora (lidas do texto, como o estilos.test.ts). */
function rotasDoApp(): Rota[] {
  const app = readFileSync(new URL('../../src/App.tsx', import.meta.url), 'utf8')
  const rotas: Rota[] = []
  const pilha: Rota[] = []
  const marca = /<Route\b|<\/Route>/g
  let achado: RegExpExecArray | null
  while ((achado = marca.exec(app)) !== null) {
    if (achado[0] === '</Route>') {
      pilha.pop()
      continue
    }
    // o fim da etiqueta: o primeiro ">" fora das chaves
    let chaves = 0
    let fim = achado.index
    for (; fim < app.length; fim++) {
      const c = app[fim]
      if (c === '{') chaves++
      else if (c === '}') chaves--
      else if (c === '>' && chaves === 0) break
    }
    const etiqueta = app.slice(achado.index, fim + 1)
    marca.lastIndex = fim + 1
    const fechada = etiqueta.endsWith('/>')
    const caminho = /\spath="([^"]*)"/.exec(etiqueta.replace(/\{[\s\S]*\}/, ''))?.[1]
    const pai = pilha.at(-1)
    const completo = caminho === undefined ? (pai?.caminho ?? '') : `${pai?.caminho ?? ''}/${caminho}`.replace(/\/+/g, '/')
    const rota: Rota = { caminho: completo, elemento: etiqueta, pais: [...pilha] }
    rotas.push(rota)
    if (!fechada) pilha.push(rota)
  }
  return rotas
}

describe('as rotas', () => {
  const rotas = rotasDoApp()

  it('lê as rotas do App.tsx (as de dentro e as de tela inteira)', () => {
    const caminhos = rotas.map((r) => r.caminho)
    for (const c of ['/painel', '/assembleias/telao/:id', '/assembleias/:id/editar', '/configuracoes/avisos', '/financeiro/:parte']) {
      assert.ok(caminhos.includes(c), c)
    }
  })

  it('toda rota de um módulo "em breve" passa pela Area dele (quem digita o endereço não entra)', () => {
    let conferidas = 0
    for (const rota of rotas) {
      const base = MODULOS_EM_BREVE.find((b) => rota.caminho === b || rota.caminho.startsWith(`${b}/`))
      if (!base) continue
      conferidas++
      const naArea = [rota, ...rota.pais].some((r) => r.elemento.includes(`<Area caminho="${base}" />`))
      assert.ok(naArea, `${rota.caminho} não passa pela Area de ${base}`)
    }
    assert.ok(conferidas > 30, `só ${conferidas} rotas conferidas`)
  })

  it('a Area mostra a página "Em breve" no lugar da tela do módulo', () => {
    const app = readFileSync(new URL('../../src/App.tsx', import.meta.url), 'utf8')
    const area = /function Area\b[\s\S]*?\n}\n/.exec(app)?.[0] ?? ''
    assert.match(area, /emBreve\(item\.caminho\)\s*\?\s*<EmBreve item=\{item\} \/>\s*:\s*<Outlet \/>/)
  })
})
