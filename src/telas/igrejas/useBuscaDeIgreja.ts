// A busca da igreja (9.26): o texto do campo e a busca no servidor, um pouco depois de a pessoa parar de escrever. O
// estado sai do texto e da última resposta (a busca do texto que já não está no campo fica de lado).
import { useEffect, useState } from 'react'
import { buscarIgrejas, type IgrejaAchada } from '../../dados/buscaDeIgreja'
import { vaiProcurar } from '../../utilitarios/buscaDeIgreja'

/** O que a busca tem agora: nada para procurar, procurando (com a lista de antes), a lista, ou a falha. */
export type EstadoDaBusca =
  | { tipo: 'curto' }
  | { tipo: 'procurando'; anterior: IgrejaAchada[] | null }
  | { tipo: 'pronto'; texto: string; lista: IgrejaAchada[] }
  | { tipo: 'erro'; mensagem: string }

type Resposta = { texto: string; lista: IgrejaAchada[] } | { texto: string; erro: string }

const ESPERA_MS = 300

export function useBuscaDeIgreja(textoInicial = '') {
  const [texto, setTexto] = useState(textoInicial)
  const [resposta, setResposta] = useState<Resposta | null>(null)

  useEffect(() => {
    if (!vaiProcurar(texto)) return
    let ativo = true
    const relogio = window.setTimeout(() => {
      void buscarIgrejas(texto).then((r) => {
        if (ativo) setResposta(r.erro !== null ? { texto, erro: r.erro } : { texto, lista: r.dados })
      })
    }, ESPERA_MS)
    return () => {
      ativo = false
      window.clearTimeout(relogio)
    }
  }, [texto])

  let estado: EstadoDaBusca
  if (!vaiProcurar(texto)) estado = { tipo: 'curto' }
  else if (resposta?.texto === texto) {
    estado = 'erro' in resposta ? { tipo: 'erro', mensagem: resposta.erro } : { tipo: 'pronto', texto, lista: resposta.lista }
  } else estado = { tipo: 'procurando', anterior: resposta && 'lista' in resposta ? resposta.lista : null }

  return { texto, setTexto, estado }
}

export type BuscaDeIgreja = ReturnType<typeof useBuscaDeIgreja>
