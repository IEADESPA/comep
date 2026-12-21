import { useEffect, useRef, useState } from 'react'
import type { Resultado } from '../dados/cliente'
import { GRAVACAO_SEM_RESPOSTA, NAO_FOI_POSSIVEL } from '../utilitarios/mensagemDeErro'
import { useCarregar } from './useCarregar'

const NAO_MUDOU = 'A sua escolha não mudou.'
/**
 * O máximo que a aba fica no "Carregando…" (#194): a espera das gravações a caminho e a leitura, juntas. Cada gravação
 * pode esperar o banco até 30 s, e a leitura vem depois delas; sem o limite, eram 30 s por toque, mais a leitura.
 */
const ESPERA_MAXIMA = 30_000

/** Para comparar: o banco devolve as listas em outra ordem. */
const emOrdem = (valor: unknown) => String(Array.isArray(valor) ? [...valor].sort() : valor)

/**
 * As gravações de cada assunto ("privacidade", "avisos"), uma por vez e na ordem dos toques: duas ao mesmo tempo podem
 * chegar trocadas ao banco. Ficam fora da tela, porque seguem depois que a pessoa sai da aba (portão da #181, I-2).
 */
type Fila = {
  ultima: Promise<unknown>
  /** O que não foi gravado, até a tela dizer: o acerto de outro interruptor não apaga o aviso da falha. */
  falhou: { mudanca: object; motivo: string } | null
}
const filas = new Map<string, Fila>()

function filaDe(assunto: string): Fila {
  const fila = filas.get(assunto) ?? { ultima: Promise.resolve(), falhou: null }
  filas.set(assunto, fila)
  return fila
}

/** Mudou quem está conectado: a escolha que esperava a vez não vai com o login da outra pessoa, e o aviso não é dela. */
export const esquecerEscolhas = () => filas.clear()

/**
 * Lê as escolhas do banco depois das gravações a caminho; se entrou outra enquanto lia, lê de novo. Passou da
 * ESPERA_MAXIMA: desiste, com o erro da leitura (a tela mostra o "Tentar de novo").
 */
async function lerEscolhas<T>(assunto: string, ler: () => Promise<Resultado<T>>): Promise<Resultado<T>> {
  const desistiu: Resultado<T> = { dados: null, erro: NAO_FOI_POSSIVEL }
  let esgotou = false
  let relogio: ReturnType<typeof setTimeout> | undefined
  const tempo = new Promise<Resultado<T>>((acabou) => {
    relogio = setTimeout(() => {
      esgotou = true
      acabou(desistiu)
    }, ESPERA_MAXIMA)
  })
  const leitura = (async () => {
    for (;;) {
      const { ultima } = filaDe(assunto)
      await ultima
      // ninguém mais espera esta leitura: não vai ao banco
      if (esgotou) return desistiu
      const lido = await ler()
      if (esgotou || filaDe(assunto).ultima === ultima) return lido
    }
  })()
  try {
    return await Promise.race([leitura, tempo])
  } finally {
    clearTimeout(relogio)
  }
}

/**
 * As escolhas gravadas, para a aba que mostra os interruptores (Privacidade e Avisos): a leitura espera as gravações a
 * caminho, e a aba lê de novo quando a pessoa volta a ela no navegador, porque outra aba (ou outro aparelho) pode ter
 * mudado a escolha (#194; como o Como pagar e o sino). Devolve a carga e o `recarregar`, como o `useCarregar`.
 */
export function useEscolhasGravadas<T>(assunto: string, ler: () => Promise<Resultado<T>>) {
  const [carga, recarregar] = useCarregar(() => lerEscolhas(assunto, ler), { manterNaFalhaDaRecarga: true })
  useEffect(() => {
    const aoVoltar = () => {
      if (document.visibilityState === 'visible') recarregar()
    }
    document.addEventListener('visibilitychange', aoVoltar)
    return () => document.removeEventListener('visibilitychange', aoVoltar)
  }, [recarregar])
  return [carga, recarregar] as const
}

/**
 * Os interruptores que gravam no toque (Meu perfil › Avisos, #179, e Privacidade, #181): mudam na hora e, quando o banco
 * responde, mostram o que está gravado. Se a gravação falhou, voltam, a mensagem diz que a escolha não mudou, e a recarga
 * confere (a gravação sem resposta a tempo pode ter chegado). O `gravado` vem do `useEscolhasGravadas`, com o mesmo
 * assunto. Cada toque muda um campo só, e só ele vai ao banco: o que outra aba mudou nos outros campos fica (#194).
 * Devolve as escolhas, o `escolher` e a mensagem.
 */
export function useEscolhas<E extends object>(
  assunto: string,
  gravado: E,
  { gravar, recarregar, guardou }: { gravar: (mudanca: Partial<E>) => Promise<Resultado<null>>; recarregar: () => void; guardou: string },
) {
  const [escolhas, setEscolhas] = useState<E>(gravado)
  const [retorno, setRetorno] = useState<{ sucesso?: string; erro?: string }>({})
  const gravadas = useRef<E>(gravado)
  /** Os toques que ainda esperam a resposta: no meio deles, a tela fica como a pessoa tocou. */
  const aCaminho = useRef(0)

  useEffect(() => {
    gravadas.current = gravado
    if (aCaminho.current > 0) return
    setEscolhas(gravadas.current)
    const fila = filaDe(assunto)
    if (!fila.falhou) return
    const { mudanca, motivo } = fila.falhou
    fila.falhou = null
    const gravou = Object.entries(mudanca).every(([campo, valor]) => emOrdem(valor) === emOrdem(gravadas.current[campo as keyof E]))
    setRetorno(gravou ? { sucesso: guardou } : { erro: `${motivo} ${NAO_MUDOU}` })
  }, [assunto, gravado, guardou])

  async function escolher(mudanca: Partial<E>) {
    const fila = filaDe(assunto)
    if (aCaminho.current === 0) fila.falhou = null
    aCaminho.current += 1
    setEscolhas((antes) => ({ ...antes, ...mudanca }))
    const gravacao = fila.ultima.then(async () => {
      if (filas.get(assunto) !== fila) return NAO_FOI_POSSIVEL
      const { erro } = await gravar(mudanca)
      if (erro !== null) {
        fila.falhou = { mudanca: { ...fila.falhou?.mudanca, ...mudanca }, motivo: erro === GRAVACAO_SEM_RESPOSTA ? 'Não tivemos resposta a tempo.' : erro }
      } else if (fila.falhou && Object.keys(fila.falhou.mudanca).every((campo) => campo in mudanca)) {
        // o mesmo interruptor, tocado de novo: o que vale é este toque
        fila.falhou = null
      }
      return erro
    })
    fila.ultima = gravacao
    const erro = await gravacao
    aCaminho.current -= 1
    if (erro === null) {
      gravadas.current = { ...gravadas.current, ...mudanca }
      if (!fila.falhou) setRetorno({ sucesso: guardou })
    } else if (erro === GRAVACAO_SEM_RESPOSTA) {
      setRetorno({ erro: 'Não tivemos resposta a tempo: a sua escolha pode ter sido gravada ou não.' })
    } else {
      setRetorno({ erro: `${erro} ${NAO_MUDOU}` })
    }
    if (aCaminho.current > 0) return
    setEscolhas(gravadas.current)
    if (fila.falhou) recarregar()
  }
  return { escolhas, escolher, retorno }
}
