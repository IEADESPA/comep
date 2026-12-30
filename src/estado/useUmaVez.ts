import { useCallback, useRef, useState, type FormEvent, type KeyboardEvent as TeclaDoReact } from 'react'
import { semEnterSegurado } from '../utilitarios/teclado'

/**
 * Evita o clique duplo nas ações que gravam (lançar, transferir, autorizar…):
 * enquanto uma ação está rodando, as outras chamadas são ignoradas.
 * Devolve [ocupado, executar]; use `ocupado` para desabilitar o botão.
 */
export function useUmaVez(): [boolean, <T>(acao: () => Promise<T>) => Promise<T | undefined>] {
  const travado = useRef(false)
  const [ocupado, setOcupado] = useState(false)
  const executar = useCallback(async <T>(acao: () => Promise<T>): Promise<T | undefined> => {
    if (travado.current) return undefined
    travado.current = true
    setOcupado(true)
    try {
      return await acao()
    } finally {
      travado.current = false
      setOcupado(false)
    }
  }, [])
  return [ocupado, executar]
}

type PropsDoFormulario = {
  onKeyDown: (e: TeclaDoReact) => void
  onChange: () => void
  onSubmit: (e: FormEvent<HTMLFormElement>) => void
}

/**
 * useUmaVez para o formulário que continua na tela depois de gravar (#260): o Enter segurado não envia de novo e, gravado, um
 * Enter ou um toque a mais também não. Volta a enviar quando um campo muda. Recusado, dá para tentar de novo.
 * `<form {...formulario(async () => …)}>`, com a ação dizendo se gravou; `executar` serve ao botão fora do formulário.
 */
export function useFormularioUmaVez(): [
  boolean,
  (gravar: (e: FormEvent<HTMLFormElement>) => Promise<boolean>) => PropsDoFormulario,
  ReturnType<typeof useUmaVez>[1],
] {
  const [ocupado, executar] = useUmaVez()
  const gravado = useRef(false)
  const formulario = (gravar: (e: FormEvent<HTMLFormElement>) => Promise<boolean>): PropsDoFormulario => ({
    onKeyDown: semEnterSegurado,
    onChange: () => {
      gravado.current = false
    },
    onSubmit: (e) => {
      e.preventDefault()
      if (gravado.current) return
      void executar(async () => {
        // já no começo: o campo mudado enquanto grava vale para o próximo envio
        gravado.current = true
        let gravou = false
        try {
          gravou = await gravar(e)
        } finally {
          if (!gravou) gravado.current = false
        }
      })
    },
  })
  return [ocupado, formulario, executar]
}
