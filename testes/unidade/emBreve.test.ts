// O "Em breve" do lançamento de 03/12/2026 (em-breve-2, rodada 38, aprovada pelo presidente em 27/11/2026): o menu e o
// Início mostram todos os módulos, sem marca nenhuma; o módulo que ainda não entrou abre a página "Em breve", também
// para quem digita o endereço. Sem interruptor em Configurações: quem decide é o campo `pronto` de cada item do menu
// (src/componentes/menu.ts), que cada atualização do sistema muda. Rodar: npm test
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { emBreve, ITENS_MENU, modulosDoInicio } from '../../src/componentes/menu.ts'

const ordenado = (lista: readonly string[]) => [...lista].sort()
const naoProntos = () => ITENS_MENU.filter((i) => !i.pronto).map((i) => i.caminho)
const NOVOS = ['/relatorios', '/comunicacao', '/educacao', '/assessoria']

describe('a lista do lançamento', () => {
  it('em breve: Credenciais, Assembleias, Votações, Eventos, Patrimônio, Comissões, Mural, Diretoria, o Painel da presidência e os quatro novos', () => {
    assert.deepEqual(
      ordenado(naoProntos()),
      ordenado([
        '/minha-credencial',
        '/credenciais',
        '/assembleias',
        '/votacoes',
        '/eventos',
        '/patrimonio',
        '/comissoes',
        '/avisos',
        '/diretoria',
        '/painel-presidencia',
        ...NOVOS,
      ]),
    )
  })

  it('prontos: Início, Ministros e inscrições, Igrejas, Financeiro (com as Minhas mensalidades), Conselho Fiscal, Administração, Meu perfil e Minha igreja', () => {
    // Um item novo no menu cai aqui: decida se ele entra pronto ou "Em breve" (o campo `pronto` do item).
    const prontos = ITENS_MENU.filter((i) => i.pronto).map((i) => i.caminho)
    assert.deepEqual(
      ordenado(prontos),
      ordenado([
        '/painel',
        '/meu-pedido',
        '/meu-perfil',
        '/minhas-mensalidades',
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

  it('Relatórios, Comunicação, Educação e Assessoria entram no menu agora, com o nome e o ícone dos desenhos aprovados', () => {
    assert.deepEqual(
      NOVOS.map((c) => {
        const item = ITENS_MENU.find((i) => i.caminho === c)
        return item ? [item.titulo, item.icone] : c
      }),
      [
        ['Relatórios', 'grade'],
        ['Comunicação', 'enviar'],
        ['Educação', 'educacao'],
        ['Assessoria', 'assessoria'],
      ],
    )
  })

  it('no Início: a diretoria vê os quatro novos; o ministro, a Educação; o pastor presidente, também a Assessoria', () => {
    const doInicio = (perfis: Parameters<typeof modulosDoInicio>[0]) => {
      const { grupos, administracao } = modulosDoInicio(perfis)
      return [...grupos.flatMap((g) => g.modulos), ...administracao].map((m) => m.caminho).filter((c) => NOVOS.includes(c))
    }
    assert.deepEqual(ordenado(doInicio(['presidencia'])), ordenado(NOVOS))
    assert.deepEqual(ordenado(doInicio(['secretaria'])), ordenado(NOVOS))
    assert.deepEqual(doInicio(['ministro']), ['/educacao'])
    assert.deepEqual(ordenado(doInicio(['presidente_igreja'])), ['/assessoria', '/educacao'])
    assert.deepEqual(doInicio([]), [])
  })

  it('o Início continua mostrando todos os módulos, sem marca de "em breve"', () => {
    const { grupos, administracao } = modulosDoInicio(['ministro', 'presidente_igreja', 'presidencia'])
    const noInicio = [...grupos.flatMap((g) => g.modulos), ...administracao]
    for (const caminho of naoProntos()) {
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
      '/relatorios',
      '/educacao/cursos',
    ]) {
      assert.equal(emBreve(endereco), true, endereco)
    }
  })

  it('os prontos abrem, mesmo com nome parecido (avisos e diretoria dentro de outro módulo)', () => {
    for (const endereco of [
      '/painel',
      '/painel?codigo',
      '/meu-perfil/avisos',
      '/meu-perfil/seguranca',
      '/configuracoes/avisos',
      '/configuracoes/termo',
      '/minha-igreja/diretoria',
      '/igrejas/0a1b/diretoria',
      '/minhas-mensalidades',
      '/financeiro/caixa/contas',
      '/financeiro/contribuicoes/cobrancas',
      '/conselho-fiscal/parecer',
      '/inscricoes/0a1b',
      '/ministros/novo',
      '/auditoria',
      '/acessos',
      '/meu-pedido',
      '/cadastrar-minha-igreja',
      '/modulos',
      '/diretoria-do-comep',
    ]) {
      assert.equal(emBreve(endereco), false, endereco)
    }
  })
})

// ---------------------------------------------------------------------
// As rotas (src/App.tsx): toda rota de um módulo "em breve" passa pela Area do módulo, e a Area desvia para a página.
// ---------------------------------------------------------------------

type Rota = { caminho: string; elemento: string; pais: Rota[] }

const APP = readFileSync(new URL('../../src/App.tsx', import.meta.url), 'utf8')

/** As <Route> do App.tsx, com o caminho completo e as rotas de fora (lidas do texto, como o estilos.test.ts). */
function rotasDoApp(): Rota[] {
  const rotas: Rota[] = []
  const pilha: Rota[] = []
  const marca = /<Route\b|<\/Route>/g
  let achado: RegExpExecArray | null
  while ((achado = marca.exec(APP)) !== null) {
    if (achado[0] === '</Route>') {
      pilha.pop()
      continue
    }
    // o fim da etiqueta: o primeiro ">" fora das chaves
    let chaves = 0
    let fim = achado.index
    for (; fim < APP.length; fim++) {
      const c = APP[fim]
      if (c === '{') chaves++
      else if (c === '}') chaves--
      else if (c === '>' && chaves === 0) break
    }
    const etiqueta = APP.slice(achado.index, fim + 1)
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

  it('cada módulo "em breve" tem rota (os quatro novos também), e toda rota dele passa pela Area do módulo', () => {
    let conferidas = 0
    for (const base of naoProntos()) {
      assert.ok(
        rotas.some((r) => r.caminho === base),
        `${base} não tem rota`,
      )
      for (const rota of rotas.filter((r) => r.caminho === base || r.caminho.startsWith(`${base}/`))) {
        conferidas++
        const naArea = [rota, ...rota.pais].some((r) => r.elemento.includes(`<Area caminho="${base}"`))
        assert.ok(naArea, `${rota.caminho} não passa pela Area de ${base}`)
      }
    }
    assert.ok(conferidas > 30, `só ${conferidas} rotas conferidas`)
  })

  it('a Area mostra a página "Em breve" no lugar da tela do módulo que não está pronto', () => {
    const area = /function Area\b[\s\S]*?\n}\n/.exec(APP)?.[0] ?? ''
    assert.match(area, /item\.pronto/)
    assert.match(area, /<EmBreve item=\{item\} \/>/)
  })

  it('a página "Em construção" saiu: todo módulo que não entrou abre o "Em breve"', () => {
    assert.ok(!APP.includes('EmConstrucao'), 'o App.tsx ainda usa a página "Em construção"')
  })
})
