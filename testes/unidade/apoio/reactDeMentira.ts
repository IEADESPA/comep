// Um React de mentira, só com os ganchos (useState, useEffect, useCallback, useMemo, useRef e o contexto), para um teste de unidade
// rodar um gancho de verdade de src/ sem navegador: o gancho é chamado como numa tela; depois de cada desenho, rodam os
// efeitos cujas dependências mudaram (com a limpeza do anterior antes); cada setState que muda o valor pede outro
// desenho, que acontece na fila de promessas, como no React. O teste liga este arquivo no lugar do 'react' ao montar o
// gancho (montar.ts, `trocas`) e pega o `montarGancho` do mesmo módulo montado.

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
