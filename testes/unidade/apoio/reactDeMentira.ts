// Um React de mentira, só com os ganchos (useState, useEffect, useCallback, useMemo, useRef e o contexto), para um teste de unidade
// rodar um gancho de verdade de src/ sem navegador: o gancho é chamado como numa tela; depois de cada desenho, rodam os
// efeitos cujas dependências mudaram (com a limpeza do anterior antes); cada setState que muda o valor pede outro
// desenho, que acontece na fila de promessas, como no React. O teste liga este arquivo no lugar do 'react' ao montar o
// gancho (montar.ts, `trocas`) e pega o `montarGancho` do mesmo módulo montado. Para uma tela inteira, com os componentes
// de dentro, os toques e o foco do teclado, o `montarTela` (no fim).

type Celula = {
  iniciada: boolean
  valor: unknown
  deps: readonly unknown[] | undefined
  limpar: (() => void) | void
  mudar: ((novo: unknown) => void) | undefined
}

type Instancia = { celulas: Celula[]; posicao: number; efeitos: (() => void)[]; pedirDesenho: () => void }

let desenhando: Instancia | null = null

function proximaCelula(): Celula {
  if (!desenhando) throw new Error('Gancho chamado fora do montarGancho.')
  const celula = (desenhando.celulas[desenhando.posicao] ??= {
    iniciada: false,
    valor: undefined,
    deps: undefined,
    limpar: undefined,
    mudar: undefined,
  })
  desenhando.posicao += 1
  return celula
}

const mudaram = (antes: readonly unknown[] | undefined, agora: readonly unknown[] | undefined) =>
  !antes || !agora || antes.length !== agora.length || antes.some((valor, i) => !Object.is(valor, agora[i]))

export function useState<T>(inicial: T | (() => T)): [T, (novo: T | ((antes: T) => T)) => void] {
  const celula = proximaCelula()
  const instancia = desenhando as Instancia
  if (!celula.iniciada) {
    celula.iniciada = true
    celula.valor = typeof inicial === 'function' ? (inicial as () => T)() : inicial
    celula.mudar = (novo) => {
      const valor = typeof novo === 'function' ? (novo as (antes: unknown) => unknown)(celula.valor) : novo
      if (Object.is(valor, celula.valor)) return
      celula.valor = valor
      instancia.pedirDesenho()
    }
  }
  return [celula.valor as T, celula.mudar as (novo: T | ((antes: T) => T)) => void]
}

export function useEffect(efeito: () => (() => void) | void, deps?: readonly unknown[]): void {
  const celula = proximaCelula()
  if (celula.iniciada && !mudaram(celula.deps, deps)) return
  celula.iniciada = true
  celula.deps = deps
  ;(desenhando as Instancia).efeitos.push(() => {
    if (typeof celula.limpar === 'function') celula.limpar()
    celula.limpar = efeito()
  })
}

/** O valor guardado na célula, calculado de novo só quando as dependências mudam (useMemo, useCallback e useRef). */
function guardado<T>(calcular: () => T, deps: readonly unknown[]): T {
  const celula = proximaCelula()
  if (!celula.iniciada || mudaram(celula.deps, deps)) {
    celula.iniciada = true
    celula.deps = deps
    celula.valor = calcular()
  }
  return celula.valor as T
}

export const useMemo = guardado

export function useCallback<T>(funcao: T, deps: readonly unknown[]): T {
  return guardado(() => funcao, deps)
}

export function useRef<T>(inicial: T): { current: T } {
  return guardado(() => ({ current: inicial }), [])
}

export const useLayoutEffect = useEffect

/** Só o valor de agora: nenhum teste muda o que está de fora (ex.: a largura da tela) com a tela montada. */
export const useSyncExternalStore = <T>(_assinar: unknown, agora: () => T): T => agora()

let ids = 0
export const useId = (): string => guardado(() => `id-${(ids += 1)}`, [])

/** O contexto, só com o que um provedor de src/estado usa: o teste lê o valor no elemento que o provedor devolve. */
export const createContext = <T>(valor: T) => ({ Provider: 'provedor' as const, valor })
export const useContext = <T>(contexto: { valor: T }): T => contexto.valor

/**
 * Monta o gancho, como uma tela que o usa: `atual` é o que o gancho devolveu no último desenho. `desmontar` roda as
 * limpezas dos efeitos (como ao sair da tela).
 */
export function montarGancho<A extends unknown[], R>(gancho: (...args: A) => R, ...args: A) {
  let resultado: R | undefined
  let pedido = true
  let montado = true
  const instancia: Instancia = {
    celulas: [],
    posicao: 0,
    efeitos: [],
    pedirDesenho: () => {
      if (pedido || !montado) return
      pedido = true
      queueMicrotask(desenhar)
    },
  }
  function desenhar() {
    for (let voltas = 0; pedido && montado; voltas++) {
      if (voltas > 50) throw new Error('O gancho não para de pedir desenho.')
      pedido = false
      instancia.posicao = 0
      desenhando = instancia
      try {
        resultado = gancho(...args)
      } finally {
        desenhando = null
      }
      for (const efeito of instancia.efeitos.splice(0)) efeito()
    }
  }
  desenhar()
  return {
    get atual(): R {
      return resultado as R
    },
    desmontar() {
      montado = false
      for (const celula of instancia.celulas) if (typeof celula.limpar === 'function') celula.limpar()
    },
  }
}

/** Um elemento de HTML na tela (ou um componente de fora, como o Link), com o que tem dentro. */
export type No = { lugar: string; tipo: unknown; props: Record<string, unknown>; filhos: (No | string)[] }

type Elemento = { type: unknown; key?: string | null; props: Record<string, unknown> & { children?: unknown } }

/**
 * Monta uma tela: cada componente do projeto guarda o seu estado no lugar dele (a chave, ou a posição), como no React, e
 * sai quando some da tela. O foco do teclado segue as regras do navegador: vai para quem é tocado, para quem aparece com
 * `autoFocus` e para quem recebe o `focus()` de um ref (só o que o navegador foca: o botão, o campo e o link, não
 * desligados, e o resto só com `tabIndex`); perde-se quando o elemento sai da tela ou fica desligado. O `document` de
 * mentira só tem o `activeElement` (com o `tagName`, o `focus()`, quem escuta a tecla e o `:focus-visible`: se a pessoa veio pelo
 * teclado), o `body` e os eventos (o `keydown` e o `pointerdown` de quem usa a tela; a aba fica sempre à vista).
 */
export function montarTela(raiz: unknown) {
  const instancias = new Map<string, Instancia>()
  let tela: (No | string)[] = []
  let lugares = new Set<string>()
  /** os elementos do último desenho (para soltar o ref de quem sai da tela) */
  let nos: No[] = []
  let foco: string | null = null
  /** quantas vezes a escolha do arquivo abriu */
  let escolhas = 0
  /** o que a tela rolou sozinha, na ordem: o `scrollBy()` do `main` ("110") ou o `scrollIntoView()` de um ref ("até" e o texto dele) */
  const rolagens: string[] = []
  /** onde cada elemento está na janela (o `getBoundingClientRect()`): o teste diz */
  let onde: (n: No) => { top: number; bottom: number } = () => ({ top: 0, bottom: 0 })
  /** quem escuta o clique na caixa em volta de um ref, fora do React */
  const escutasDoClique = new Set<(e: object) => void>()
  let pedido = true
  let montada = true

  const pedirDesenho = () => {
    if (pedido || !montada) return
    pedido = true
    queueMicrotask(desenhar)
  }

  /** Desenha o que vem embaixo de um lugar; `ordem` junta os componentes, os de dentro antes dos de fora. */
  function descer(no: unknown, lugar: string, ordem: Map<string, Instancia>): (No | string)[] {
    if (no === null || no === undefined || typeof no === 'boolean') return []
    if (Array.isArray(no)) return no.flatMap((n, i) => descer(n, `${lugar}/${(n as Elemento | null)?.key ?? i}`, ordem))
    if (typeof no !== 'object') return [String(no)]
    const { type, props } = no as Elemento
    if (typeof type === 'function') {
      const aqui = `${lugar}<${type.name}>`
      const instancia = instancias.get(aqui) ?? { celulas: [], posicao: 0, efeitos: [], pedirDesenho }
      instancias.set(aqui, instancia)
      instancia.posicao = 0
      desenhando = instancia
      let dentro: unknown
      try {
        dentro = (type as (p: unknown) => unknown)(props)
      } finally {
        desenhando = null
      }
      const filhos = descer(dentro, aqui, ordem)
      ordem.set(aqui, instancia)
      return filhos
    }
    const aqui = `${lugar}<${typeof type === 'string' ? type : '_'}>`
    const filhos = descer(props.children, aqui, ordem)
    return typeof type === 'symbol' ? filhos : [{ lugar: aqui, tipo: type, props, filhos }]
  }

  const todos = (nos: (No | string)[]): No[] => nos.flatMap((n) => (typeof n === 'string' ? [] : [n, ...todos(n.filhos)]))
  /** O que o `focus()` do navegador alcança: um título ou uma caixa só com `tabIndex` (#199). */
  const focavel = (n: No) =>
    !n.props.disabled &&
    (['button', 'input', 'select', 'textarea', 'summary'].includes(n.tipo as string) || (n.tipo === 'a' && n.props.href !== undefined) || n.props.tabIndex !== undefined)
  const texto = (n: No | string): string => (typeof n === 'string' ? n : n.filhos.map(texto).join(''))

  function desenhar() {
    for (let voltas = 0; pedido && montada; voltas++) {
      if (voltas > 50) throw new Error('A tela não para de pedir desenho.')
      pedido = false
      const ordem = new Map<string, Instancia>()
      tela = descer(raiz, '', ordem)
      for (const [lugar, instancia] of instancias) {
        if (ordem.has(lugar)) continue
        instancias.delete(lugar)
        for (const celula of instancia.celulas) if (typeof celula.limpar === 'function') celula.limpar()
      }
      const antes = lugares
      const agora = todos(tela)
      lugares = new Set(agora.map((n) => n.lugar))
      if (!agora.some((n) => n.lugar === foco && !n.props.disabled)) foco = null
      // quem saiu da tela solta o ref (o React põe null), antes de quem está na tela o pegar
      for (const n of nos) if (n.props.ref && !lugares.has(n.lugar)) (n.props.ref as { current: unknown }).current = null
      nos = agora
      for (const n of agora) {
        if (n.props.ref) (n.props.ref as { current: unknown }).current = { focus: () => void (focavel(n) && (foco = n.lugar)), scrollIntoView: () => void rolagens.push(`até ${texto(n)}`), querySelector: () => null, click: () => clicarPeloRef(n), showModal() {}, close() {}, addEventListener: escutaEm(n.lugar), ...naPagina(n) }
        if (n.props.autoFocus && focavel(n) && !antes.has(n.lugar)) foco = n.lugar
      }
      for (const instancia of ordem.values()) for (const efeito of instancia.efeitos.splice(0)) efeito()
    }
  }

  /** O lugar de um ref na página: onde ele está na janela, a caixa em volta (que ouve os cliques) e o `main` que rola. */
  const naPagina = (n: No) => ({
    getBoundingClientRect: () => onde(n),
    parentElement: {
      addEventListener: (_: string, escuta: (e: object) => void) => void escutasDoClique.add(escuta),
      removeEventListener: (_: string, escuta: (e: object) => void) => void escutasDoClique.delete(escuta),
    },
    closest: () => ({ scrollBy: (_: number, quanto: number) => void rolagens.push(String(quanto)) }),
  })

  const corpo = {}
  /** o último foi o teclado, e não o mouse ou o toque: é o que o navegador olha no `:focus-visible` de um botão */
  let doTeclado = false
  /** quem escuta a tecla num elemento, fora do React (o `addEventListener`) */
  const escutas = new Map<string, Set<(e: object) => void>>()
  const escutaEm = (lugar: string) => (_: string, escuta: (e: object) => void) => void escutas.set(lugar, (escutas.get(lugar) ?? new Set()).add(escuta))
  function elementoComFoco() {
    if (foco === null) return corpo
    const lugar = foco
    return {
      lugar,
      tagName: String(todos(tela).find((n) => n.lugar === lugar)?.tipo).toUpperCase(),
      matches: (seletor: string) => seletor === ':focus-visible' && doTeclado,
      focus: () => void (todos(tela).some((n) => n.lugar === lugar && focavel(n)) && (foco = lugar)),
      addEventListener: escutaEm(lugar),
    }
  }
  const documentoDeAntes = Object.getOwnPropertyDescriptor(globalThis, 'document')
  const documento = Object.defineProperties(new EventTarget(), {
    body: { value: corpo },
    visibilityState: { value: 'visible' },
    activeElement: { get: elementoComFoco },
  })
  Object.defineProperty(globalThis, 'document', { configurable: true, value: documento })
  desenhar()
  const apertar = (key: string) => {
    doTeclado = true
    documento.dispatchEvent(Object.assign(new Event('keydown'), { key }))
  }
  const apontar = () => {
    doTeclado = false
    documento.dispatchEvent(new Event('pointerdown'))
  }

  const nome = (n: No) => String(n.props['aria-label'] ?? texto(n)).trim()
  const achar = (serve: (n: No) => boolean) => todos(tela).filter(serve)
  function um(oQue: string, nos: No[]): No {
    if (nos.length !== 1) throw new Error(`${oQue}: ${nos.length} na tela (${todos(tela).filter((n) => n.tipo === 'button').map(nome).join(' | ')})`)
    return nos[0]
  }
  const disparar = (n: No, evento: string, dados: object = {}) => (n.props[evento] as (e: object) => void)({ preventDefault() {}, ...dados })
  /** O `click()` de um ref (o botão que abre um campo de arquivo escondido): o desligado não recebe; no campo de arquivo, se ninguém impediu, a escolha abre. */
  function clicarPeloRef(n: No) {
    if (n.props.disabled) return
    let impedido = false
    if (n.props.onClick) disparar(n, 'onClick', { detail: 0, preventDefault: () => void (impedido = true) })
    if (!impedido && n.props.type === 'file') escolhas += 1
  }
  return {
    achar,
    texto: () => tela.map(texto).join(' ').replaceAll('\u00a0', ' '),
    botoes: (qual: string) => achar((n) => n.tipo === 'button' && nome(n) === qual),
    botao: (qual: string) => um(`o botão "${qual}"`, achar((n) => n.tipo === 'button' && nome(n) === qual)),
    /** O campo dentro do <label> que começa com este texto. */
    campo: (rotulo: string) => {
      const [etiqueta] = achar((n) => n.tipo === 'label' && texto(n).trim().startsWith(rotulo))
      return um(`o campo "${rotulo}"`, etiqueta ? todos(etiqueta.filhos).filter((n) => n.tipo === 'input') : [])
    },
    /** Toca com o teclado (a conta do navegador fica em 0): o foco vai para o botão e ele dispara; o de enviar envia o formulário. */
    tocar(n: No) {
      if (n.props.disabled) throw new Error(`"${nome(n)}" está desligado.`)
      foco = n.lugar
      apertar('Enter')
      if (n.props.onClick) disparar(n, 'onClick', { detail: 0 })
      if (!n.props.onClick || n.props.type === 'submit') this.enviar(n)
    },
    /**
     * Clica com o mouse (`vez`, a conta do navegador: 2 no segundo clique do clique duplo) ou toca com o dedo (`toque`; a
     * conta fica em 1, como no iPhone). Quem está em volta recebe antes (`…Capture`) e pode parar o evento, como no navegador.
     */
    clicar(n: No, { vez = 1, toque = false } = {}) {
      const emVolta = achar((x) => todos(x.filhos).includes(n))
      /** Diz se o navegador segue adiante (ninguém chamou o `preventDefault`). */
      const chegou = (evento: string): boolean => {
        let parado = false
        let impedido = false
        const e = { detail: vez, preventDefault: () => void (impedido = true), stopPropagation: () => void (parado = true) }
        for (const x of emVolta) if (!parado && x.props[`${evento}Capture`]) disparar(x, `${evento}Capture`, e)
        if (!parado && n.props[evento]) disparar(n, evento, e)
        return !impedido
      }
      apontar()
      if (toque && !chegou('onTouchEnd')) return
      if (chegou('onMouseDown')) foco = n.lugar
      for (const escuta of escutasDoClique) escuta({ target: { closest: () => (n.tipo === 'button' ? naPagina(n) : null) } })
      if (chegou('onClick') && n.props.type === 'submit') this.enviar(n)
    },
    /**
     * Aperta o Enter com o foco num botão ou num campo (`segurada`, a repetição da tecla que ninguém soltou): quem está em
     * volta pode parar a tecla; sem isso, o botão dispara e o campo aciona o botão de enviar do formulário, como no navegador.
     */
    enter(n: No, { segurada = false } = {}) {
      let impedido = false
      const e = { key: 'Enter', repeat: segurada, preventDefault: () => void (impedido = true) }
      const emVolta = achar((x) => todos(x.filhos).includes(n)).reverse()
      for (const escuta of escutas.get(n.lugar) ?? []) escuta(e)
      for (const x of [n, ...emVolta]) if (x.props.onKeyDown) disparar(x, 'onKeyDown', e)
      if (impedido) return
      if (n.tipo === 'button') return this.tocar(n)
      const envia = todos(emVolta.find((x) => x.tipo === 'form')?.filhos ?? []).find((x) => x.tipo === 'button' && x.props.type === 'submit')
      if (envia?.props.disabled) return
      if (envia?.props.onClick) disparar(envia, 'onClick', { detail: 0 })
      this.enviar(n)
    },
    /** Clica num ponto da página que não recebe o foco (um texto, o fundo). */
    clicarFora() {
      apontar()
      foco = null
    },
    /** Aperta uma tecla que não envia nada (as setas e o Tab de quem sai andando pela página). */
    apertar,
    /** Muda o campo; o formulário em volta também recebe o `onChange`, como no React. O campo sem `onChange` guarda o próprio valor. */
    escrever(n: No, valor: string) {
      const emVolta = achar((x) => todos(x.filhos).includes(n)).reverse()
      for (const x of [n, ...emVolta]) if (x.props.onChange) disparar(x, 'onChange', { target: { value: valor } })
    },
    /** Envia o formulário, ou o que tem `de` dentro, se a tela tem mais de um (o `required` fica por conta do teste). */
    enviar: (de?: No) => disparar(um('o formulário', achar((n) => n.tipo === 'form' && (!de || todos(n.filhos).includes(de)))), 'onSubmit'),
    /** O nome de quem está com o foco; null quando ele se perdeu (no navegador, volta ao começo da página). */
    get foco(): string | null {
      const n = todos(tela).find((x) => x.lugar === foco)
      if (!n) return null
      const etiqueta = achar((x) => x.tipo === 'label' && (todos(x.filhos).includes(n) || (x.props.htmlFor !== undefined && x.props.htmlFor === n.props.id)))[0]
      return etiqueta ? texto(etiqueta).trim() : nome(n)
    },
    /** Quantas vezes a escolha do arquivo abriu (pelo `click()` de um ref). */
    get escolhas(): number {
      return escolhas
    },
    /** O que a tela rolou sozinha, na ordem: quanto (o `scrollBy()` do `main`) ou até onde (o `scrollIntoView()` de um ref). */
    get rolagens(): string[] {
      return [...rolagens]
    },
    /** Diz onde cada elemento está na janela. */
    porNaJanela: (lugar: typeof onde) => void (onde = lugar),
    /** Desenha de novo: mudou algo de fora do React (o endereço da página, por exemplo). */
    redesenhar: pedirDesenho,
    desmontar() {
      if (!montada) return
      montada = false
      for (const instancia of instancias.values()) for (const celula of instancia.celulas) if (typeof celula.limpar === 'function') celula.limpar()
      if (documentoDeAntes) Object.defineProperty(globalThis, 'document', documentoDeAntes)
      else Reflect.deleteProperty(globalThis, 'document')
    },
  }
}
