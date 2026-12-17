import { useEffect, useRef, useState } from 'react'
import type { Resultado } from '../dados/cliente'
import { GRAVACAO_SEM_RESPOSTA } from '../utilitarios/mensagemDeErro'

const NAO_MUDOU = 'A sua escolha não mudou.'

/** Para comparar: o banco devolve as listas em outra ordem. */
const emOrdem = (valor: unknown) => String(Array.isArray(valor) ? [...valor].sort() : valor)

/**
 * Os interruptores que gravam no toque (Meu perfil › Avisos, #179, e Privacidade, #181): mudam na hora e, quando o banco
 * responde, mostram o que está gravado. Se a gravação falhou, voltam, a mensagem diz que a escolha não mudou, e a recarga
 * confere (a gravação sem resposta a tempo pode ter chegado). Devolve as escolhas, o `escolher` e a mensagem.
 */
export function useEscolhas<E extends object>(
  gravado: E,
  { gravar, recarregar, guardou }: { gravar: (mudanca: Partial<E>) => Promise<Resultado<null>>; recarregar: () => void; guardou: string },
) {
  const [escolhas, setEscolhas] = useState<E>(gravado)
  const [retorno, setRetorno] = useState<{ sucesso?: string; erro?: string }>({})
  const gravadas = useRef<E>(gravado)
  /** O que foi gravado depois de pedir a recarga: a resposta dela pode ser de antes. */
  const depoisDaRecarga = useRef<Partial<E>>({})
  /** Os toques que ainda esperam a resposta: no meio deles, a tela fica como a pessoa tocou. */
  const aCaminho = useRef(0)
  /** Uma gravação por vez, na ordem dos toques: duas ao mesmo tempo podem chegar trocadas ao banco. */
  const fila = useRef<Promise<unknown>>(Promise.resolve())
  /** O que não foi gravado nos toques seguidos: o acerto de outro interruptor não apaga o aviso da falha. */
  const falhou = useRef<{ mudanca: Partial<E>; motivo: string } | null>(null)

  useEffect(() => {
    gravadas.current = { ...gravado, ...depoisDaRecarga.current }
    if (aCaminho.current > 0) return
    setEscolhas(gravadas.current)
    if (!falhou.current) return
    const { mudanca, motivo } = falhou.current
    const gravou = (Object.keys(mudanca) as (keyof E)[]).every((c) => emOrdem(mudanca[c]) === emOrdem(gravadas.current[c]))
    setRetorno(gravou ? { sucesso: guardou } : { erro: `${motivo} ${NAO_MUDOU}` })
  }, [gravado, guardou])

  async function escolher(mudanca: Partial<E>) {
    if (aCaminho.current === 0) falhou.current = null
    aCaminho.current += 1
    setEscolhas((antes) => ({ ...antes, ...mudanca }))
    const gravacao = fila.current.then(() => gravar(mudanca))
    fila.current = gravacao
    const { erro } = await gravacao
    aCaminho.current -= 1
    if (erro === null) {
      gravadas.current = { ...gravadas.current, ...mudanca }
      depoisDaRecarga.current = { ...depoisDaRecarga.current, ...mudanca }
      // o mesmo interruptor, tocado de novo: o que vale é este toque
      if (falhou.current && Object.keys(falhou.current.mudanca).every((c) => c in mudanca)) falhou.current = null
      if (!falhou.current) setRetorno({ sucesso: guardou })
    } else {
      const semResposta = erro === GRAVACAO_SEM_RESPOSTA
      falhou.current = { mudanca: { ...falhou.current?.mudanca, ...mudanca }, motivo: semResposta ? 'Não tivemos resposta a tempo.' : erro }
      setRetorno({ erro: semResposta ? 'Não tivemos resposta a tempo: a sua escolha pode ter sido gravada ou não.' : `${erro} ${NAO_MUDOU}` })
    }
    if (aCaminho.current > 0) return
    setEscolhas(gravadas.current)
    if (!falhou.current) return
    depoisDaRecarga.current = {}
    recarregar()
  }
  return { escolhas, escolher, retorno }
}
