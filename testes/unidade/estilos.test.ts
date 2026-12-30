// O estilos.css é um arquivo só: uma classe nova com o mesmo nome de outra passa por cima dela em todo o sistema.
// Foi o defeito D-08 (22/11/2026): a etiqueta "NOVO" do termo ganhou o nome do Selo da secretaria (.selo-novo), e
// todos os selos (Conferido, Esperando, Recusado, Aprovado) ficaram laranja e quase ilegíveis no escuro.
// Este teste pega de novo: no nível de cima do arquivo (fora de @media), a mesma classe não recebe duas cores.
// Rodar: npm test
import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

const CSS = readFileSync(new URL('../../src/estilos.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

type Regra = { seletor: string; corpo: string; linha: number }

/** As regras do nível de cima (as de dentro de @media e afins ficam de fora: elas mudam a tela de propósito). */
function regrasDeCima(css: string): Regra[] {
  const regras: Regra[] = []
  let profundidade = 0
  let comeco = 0
  let abertura = 0
  for (let i = 0; i < css.length; i++) {
    if (css[i] === '{') {
      if (profundidade === 0) abertura = i
      profundidade++
    } else if (css[i] === '}') {
      profundidade--
      if (profundidade === 0) {
        regras.push({ seletor: css.slice(comeco, abertura).trim(), corpo: css.slice(abertura + 1, i), linha: css.slice(0, abertura).split('\n').length })
        comeco = i + 1
      }
    }
  }
  return regras
}

/** O que está entre a chave que abre em `inicio - 1` e a que fecha com ela. */
function dentroDoBloco(css: string, inicio: number): string {
  let profundidade = 1
  for (let i = inicio; i < css.length; i++) {
    if (css[i] === '{') profundidade++
    else if (css[i] === '}' && --profundidade === 0) return css.slice(inicio, i)
  }
  return css.slice(inicio)
}

/** As regras de todos os @media print do arquivo. */
const regrasDaImpressao = () => [...CSS.matchAll(/@media print\s*\{/g)].flatMap((bloco) => regrasDeCima(dentroDoBloco(CSS, bloco.index + bloco[0].length)))

/** As regras do bloco do toque no celular, só na tela (#183): `@media screen and (max-width: 899.98px)`. */
const regrasDoCelular = () =>
  [...CSS.matchAll(/@media screen and \(max-width: 899\.98px\)\s*\{/g)].flatMap((bloco) => regrasDeCima(dentroDoBloco(CSS, bloco.index + bloco[0].length)))

const temSeletor = (r: Regra, seletor: string) => r.seletor.split(',').map((s) => s.trim().replace(/\s+/g, ' ')).includes(seletor)

/** Alguma regra dá ao seletor 44 px de altura (height ou min-height)? */
const com44 = (regras: Regra[], seletor: string) =>
  regras.some((r) => temSeletor(r, seletor) && /(?:^|;)\s*(?:min-)?height\s*:\s*44px\s*(?:;|$)/.test(r.corpo))

/** O último valor da propriedade nas regras do seletor. */
const valor = (regras: Regra[], seletor: string, propriedade: string) =>
  regras
    .filter((r) => temSeletor(r, seletor))
    .map((r) => r.corpo.match(new RegExp(`(?:^|;)\\s*${propriedade}\\s*:\\s*([^;]+)`))?.[1].trim())
    .filter(Boolean)
    .at(-1)

const px = (texto: string | undefined) => Number.parseFloat(String(texto))

const CORES = new Set(['color', 'background', 'background-color'])

describe('estilos.css', () => {
  it('nenhuma classe recebe duas cores diferentes no nível de cima (o nome repetido passa por cima)', () => {
    const vistas = new Map<string, { valor: string; linha: number }>()
    const conflitos: string[] = []
    for (const r of regrasDeCima(CSS)) {
      if (r.seletor.startsWith('@')) continue
      for (const seletor of r.seletor.split(',').map((s) => s.trim())) {
        if (!/^\.[a-z0-9-]+$/.test(seletor)) continue
        for (const declaracao of r.corpo.split(';')) {
          const par = declaracao.match(/^\s*([a-z-]+)\s*:\s*([\s\S]+?)\s*$/)
          if (!par || !CORES.has(par[1])) continue
          const chave = `${seletor} ${par[1]}`
          const antes = vistas.get(chave)
          if (antes && antes.valor !== par[2]) conflitos.push(`${seletor} { ${par[1]} }: "${antes.valor}" e "${par[2]}"`)
          vistas.set(chave, { valor: par[2], linha: r.linha })
        }
      }
    }
    assert.deepEqual(conflitos, [])
  })

  it('o Selo da secretaria tem a cor do assunto (verde, laranja ou vermelho), no claro e no escuro', () => {
    const selo = regrasDeCima(CSS).filter((r) => r.seletor.split(',').map((s) => s.trim()).includes('.selo-novo'))
    assert.ok(selo.length > 0)
    for (const r of selo) {
      const cor = r.corpo.match(/(?:^|;)\s*color\s*:\s*([^;]+)/)?.[1].trim()
      const fundo = r.corpo.match(/(?:^|;)\s*background\s*:\s*([^;]+)/)?.[1].trim()
      if (cor) assert.equal(cor, 'var(--area-cor)')
      if (fundo) assert.equal(fundo, 'var(--area-fundo)')
    }
  })

  it('.alinhar-esquerda só tira o recuo do botão de texto, não o do botão cheio (revisão da parte 14, achado 10)', () => {
    // .alinhar-esquerda vem depois de .botao no arquivo: um padding nela passava por cima do recuo de todo .botao com
    // essa classe ("Abrir a tela da portaria", "Encerrar e apurar" e outros, com o texto colado na borda)
    const sozinha = regrasDeCima(CSS).filter((r) => r.seletor.split(',').map((s) => s.trim()).includes('.alinhar-esquerda'))
    assert.ok(sozinha.length > 0)
    for (const r of sozinha) assert.doesNotMatch(r.corpo, /(?:^|;)\s*padding(?:-left|-inline-start|-inline)?\s*:/, `linha ${r.linha}`)
    const texto = regrasDeCima(CSS).filter((r) => r.seletor.split(',').map((s) => s.trim()).includes('.botao-texto.alinhar-esquerda'))
    assert.ok(texto.some((r) => /(?:^|;)\s*padding-left\s*:\s*0\s*(?:;|$)/.test(r.corpo)))
  })

  it('na impressão some o que é da tela, também o seletor de função do celular (o recibo, rodada 39)', () => {
    // A folha A4 tem uns 794 px de largura: menos que 900, então a página impressa pega o leiaute do celular. Sem
    // esconder o seletor de função ("Contribuições · Situação dos ministros · 6 funções"), o recibo saía com uma
    // primeira página só com ele.
    const escondidos = new Set<string>()
    for (const r of regrasDaImpressao()) {
      if (!/(?:^|;)\s*display\s*:\s*none\s*!important/.test(r.corpo)) continue
      for (const s of r.seletor.split(',')) escondidos.add(s.trim())
    }
    for (const seletor of ['.faixa-teste', '.topo', '.lateral', '.nao-imprimir', '.seletor-funcao']) {
      assert.ok(escondidos.has(seletor), `${seletor} não some na impressão`)
    }
  })
  it('no celular, os botões de texto, os links, os interruptores e os botões de contorno têm 44 px de altura (#183)', () => {
    // a altura do toque vem só da regra do celular, na tela: no computador (900 px ou mais) a tela fica como estava, e
    // no papel também (a folha A4 tem menos de 900 px e pegaria a regra: o recibo impresso cresceria)
    const doCelular = regrasDoCelular()
    const ALVOS = [
      '.botao-texto',
      '.botao-link',
      '.link-forte',
      '.link-pequeno',
      '.botao-secundario',
      '.botao-perigo',
      '.botao-branco',
      '.botao-linha',
      '.caixa-marcar',
      '.aba-tela',
      '.voltar-celular',
      '.interruptor',
      'button.config-item-nome',
      '.perfis-trocar',
      '.linha-mes-recibo',
      '.abas-topo a',
      '.topo-marca',
      // "Ver a credencial (digital e impressão)" de Meu perfil e "Enviar a foto do ministro": links sozinhos na linha
      "[aria-labelledby='titulo-pendencias-credencial'] > p:not(.detalhe) > a",
    ]
    const faltam = ALVOS.filter((s) => !com44(doCelular, s))
    assert.deepEqual(faltam, [], 'sem 44 px no celular')
    const deCima = regrasDeCima(CSS)
    const noComputador = ALVOS.filter((s) => com44(deCima, s))
    assert.deepEqual(noComputador, [], 'os 44 px ficam só no celular')
    // o interruptor cresce com uma borda transparente, e o fundo fica dentro dela; o ligado também, porque a regra dele
    // usa o atalho `background:`, que volta o recorte ao padrão (nas fotos de 21/12, o ligado ficou maior que o desligado)
    for (const seletor of ['.interruptor', ".interruptor[aria-checked='true']"]) {
      const recorta = doCelular.some((r) => temSeletor(r, seletor) && /(?:^|;)\s*background-clip\s*:\s*padding-box/.test(r.corpo))
      assert.ok(recorta, `${seletor} sem o background-clip no celular`)
    }
  })

  it('no celular, o anel do foco da seta de voltar fica inteiro na tela (#183)', () => {
    // a seta cresce para a esquerda até a beira da tela (margem negativa do tamanho da calha); o anel de 3 px, afastado
    // 2 px, saía 5 px para fora e o <main> cortava o lado esquerdo (revisão de 21/12/2026)
    const doCelular = regrasDoCelular()
    const deCima = regrasDeCima(CSS)
    const calha = px(valor(deCima, '.conteudo', 'padding')?.split(/\s+/)[1])
    const margens = String(valor(doCelular, '.voltar-celular', 'margin')).split(/\s+/)
    const margemEsquerda = px(margens[margens.length === 4 ? 3 : margens.length === 1 ? 0 : 1])
    const largura = px(valor(deCima, 'a:focus-visible', 'outline'))
    const afastamento = px(valor(doCelular, '.voltar-celular:focus-visible', 'outline-offset') ?? valor(deCima, 'a:focus-visible', 'outline-offset'))
    for (const n of [calha, margemEsquerda, largura, afastamento]) assert.ok(Number.isFinite(n), 'medida não encontrada')
    const bordaDoAnel = calha + margemEsquerda - afastamento - largura
    assert.ok(bordaDoAnel >= 0, `o anel começa em x = ${bordaDoAnel}`)
  })

  it('no celular, o título ao lado não fica com o toque da seta de voltar (#183, portão da #202)', () => {
    // a caixa da seta passa da margem para a direita, mais do que o vão até o título; o título vem depois e é pintado
    // por cima: sem a seta posicionada, ele ficava com os 2 px da direita (toque de 41,5 × 44; revisão de 21/12/2026)
    const doCelular = regrasDoCelular()
    const margens = String(valor(doCelular, '.voltar-celular', 'margin')).split(/\s+/)
    const passa = -px(margens[margens.length === 1 ? 0 : 1])
    const vao = px(valor(regrasDeCima(CSS), '.titulo-com-voltar', 'gap'))
    for (const n of [passa, vao]) assert.ok(Number.isFinite(n), 'medida não encontrada')
    if (passa > vao) assert.equal(valor(doCelular, '.voltar-celular', 'position'), 'relative', `o título cobre ${passa - vao} px da seta`)
    // sem z-index: os véus e as janelas continuam por cima da seta
    assert.equal(valor(doCelular, '.voltar-celular', 'z-index'), undefined)
  })

  it('no celular, os alvos das outras telas também têm 44 px, e no computador nada muda (#202)', () => {
    const doCelular = regrasDoCelular()
    const deCima = regrasDeCima(CSS)
    // "Eu presido esta igreja" do Meu pedido (41 px), os "abrir e fechar" de Configurações › Mensalidade (24 px), a
    // trilha "← Ministros" da ficha e o "← Voltar para o site" de Entrar (os dois, links sozinhos na linha)
    const ALVOS = ['.opcao-pedido', '.acao-recolhida > summary', '.trilha > a', '.acesso-voltar a']
    assert.deepEqual(ALVOS.filter((s) => !com44(doCelular, s)), [], 'sem 44 px no celular')
    assert.deepEqual(ALVOS.filter((s) => com44(deCima, s)), [], 'os 44 px ficam só no celular')
    // o link é de linha: sem virar caixa, a altura não vale
    for (const s of ['.trilha > a', '.acesso-voltar a']) assert.equal(valor(doCelular, s, 'display'), 'inline-flex', s)
  })

  it('no celular, a pílula de filtro de Ministros tem 44 px de toque e o desenho de 34 px (#202)', () => {
    // o alvo cresce para fora do desenho por um ::after; a faixa das pílulas rola para o lado (overflow-x: auto) e
    // cortaria o que passa da borda dela: ela ganha o mesmo espaço por dentro, e a margem negativa devolve o lugar
    const doCelular = regrasDoCelular()
    const deCima = regrasDeCima(CSS)
    const desenho = px(valor(deCima, '.pilula', 'height'))
    const borda = px(valor(deCima, '.pilula', 'border'))
    assert.equal(valor(doCelular, '.pilula', 'height'), undefined, 'o desenho da pílula muda no celular')
    assert.equal(valor(doCelular, '.pilula', 'position'), 'relative')
    assert.equal(valor(doCelular, '.pilula::after', 'position'), 'absolute')
    const inset = String(valor(doCelular, '.pilula::after', 'inset')).split(/\s+/)
    const [cima, baixo] = [px(inset[0]), px(inset[inset.length >= 3 ? 2 : 0])]
    for (const n of [desenho, borda, cima, baixo]) assert.ok(Number.isFinite(n), 'medida não encontrada')
    assert.ok(desenho - 2 * borda - cima - baixo >= 44, `o toque da pílula tem ${desenho - 2 * borda - cima - baixo} px`)
    const passa = Math.max(-cima, -baixo) - borda
    const folga = px(valor(doCelular, '.pilulas', 'padding-block'))
    assert.ok(folga >= passa, `a faixa corta ${passa - folga} px do toque`)
    assert.equal(px(valor(doCelular, '.pilulas', 'margin-block')), -folga, 'a faixa das pílulas sai do lugar')
    assert.equal(valor(deCima, '.pilula::after', 'inset'), undefined, 'o toque maior vale também no computador')
  })

  it('no papel, a credencial não sai enquanto a foto dela não está pronta, nem pelo Ctrl+P (16/12/2026, #163)', () => {
    const escondem = regrasDaImpressao()
      .filter((r) => /(?:^|;)\s*visibility\s*:\s*hidden/.test(r.corpo))
      .map((r) => r.seletor.replace(/\s+/g, ' '))
    const oCartao = escondem.find((s) => s.endsWith(':has(.cr-foto:not(.cr-foto-pronta))'))
    assert.ok(oCartao, escondem.join(' | '))
    // a folha de impressão, a credencial da ficha (e a da secretaria) e a Minha credencial
    for (const classe of ['.par-impressao', '.credencial-dupla', '.credencial-nova']) assert.ok(oCartao.includes(classe), classe)
    // o "sem foto" some por uma regra à parte: o navegador que não conhece :has() ignora a regra inteira em que ele está
    assert.ok(escondem.includes('.cr-foto span'), escondem.join(' | '))
  })

  it('o formulário em linha não fica em coluna por causa de outra classe (#248, #250, #251)', () => {
    // o .bloco e o .linha-corpo põem as peças em coluna; o alinhamento "embaixo" do formulário em linha passa a jogar tudo
    // para a direita, e a largura do rótulo vira altura vazia. Com o mesmo peso, vale a direção escrita por último no arquivo
    const comDirecao = regrasDeCima(CSS).flatMap((r) => {
      const direcao = r.corpo.match(/(?:^|;)\s*flex-direction\s*:\s*([a-z-]+)/)?.[1]
      return direcao && !r.seletor.startsWith('@') ? [{ r, direcao }] : []
    })
    const direcaoDe = (classes: string[]) => comDirecao.filter(({ r }) => classes.some((c) => temSeletor(r, `.${c}`))).at(-1)?.direcao
    const raiz = new URL('../../src/', import.meta.url)
    const formularios = globSync('**/*.tsx', { cwd: raiz }).flatMap((arquivo) =>
      [...readFileSync(new URL(arquivo.replaceAll('\\', '/'), raiz), 'utf8').matchAll(/(["'`])([\w -]*)\1/g)]
        .map((m) => m[2].split(' '))
        .filter((classes) => classes.includes('form-linha') || classes.includes('fin-form-linha'))
        .map((classes) => ({ onde: `${arquivo.split(/[\\/]/).at(-1)}: ${classes.join(' ')}`, direcao: direcaoDe(classes) })),
    )
    assert.ok(formularios.length > 40, `só ${formularios.length} formulários em linha: o teste deixou de achá-los`)
    assert.deepEqual(formularios.filter((f) => f.direcao === 'column').map((f) => f.onde), [])
  })

  it('no orçamento, com a mensagem da recusa no pé da tela, o que recebe o foco para acima dela (#263)', () => {
    // a mensagem tem até 91 px no celular (três linhas) e fica a 8 px do pé: sem a folga, o Tab parava no campo coberto por ela. A
    // folga é da área que rola, para valer também para o botão de salvar, e só enquanto há mensagem
    const folga = valor(regrasDeCima(CSS), '.area-conteudo:has(.fin-cartoes-orcamento ~ .mensagem-no-cartao > *)', 'scroll-padding-bottom') ?? ''
    assert.ok(Number(folga.match(/(\d+)px/)?.[1]) >= 99, `folga: ${folga || 'nenhuma'}`)
    assert.match(folga, /safe-area-inset-bottom/, 'a barra do celular também empurra a mensagem para cima')
  })
})
