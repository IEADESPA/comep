import { useCallback, useEffect, useRef, useState } from 'react'
import {
  marcarNotificacoesLidas,
  marcarTodasNotificacoesLidas,
  minhasNotificacoes,
  type Notificacao,
  type TipoAviso,
} from '../dados/notificacoes'
import type { MinhaConta } from '../dados/perfis'
import type { Area, NomeIcone } from './Icone'

// O sino (telas novas, Fase 5.5): desde a parte 11, os avisos vêm da tabela de notificações do banco, e o "lido"
// fica guardado por pessoa (vale em todos os aparelhos). Os avisos são criados quando as coisas acontecem
// (assembleia convocada, votação aberta, aviso no mural…): supabase/migrations/20261120230000_notificacoes.sql.

export type AvisoDoSino = {
  chave: string
  area: Area
  icone: NomeIcone
  titulo: string
  texto: string
  quando: string
  /** o endereço que o aviso abre (sem endereço: só marca como lido) */
  para: string | null
  urgente: boolean
  /** quem mandou (o recado da secretaria) */
  de: string | null
}

const ASPECTO: Record<TipoAviso, { area: Area; icone: NomeIcone }> = {
  assembleias: { area: 'assembleias', icone: 'assembleia' },
  votacoes: { area: 'assembleias', icone: 'votar' },
  mural: { area: 'eventos', icone: 'aviso' },
  mensalidade: { area: 'financas', icone: 'mensalidade' },
  documentos: { area: 'eventos', icone: 'relogio' },
  pedido: { area: 'pessoas', icone: 'alerta' },
  recado: { area: 'pessoas', icone: 'aviso' },
}

export function avisoDoSino(n: Notificacao): AvisoDoSino {
  const aspecto = ASPECTO[n.tipo] ?? ASPECTO.recado
  return {
    chave: n.id,
    area: n.urgente ? 'pessoas' : aspecto.area,
    icone: n.urgente ? 'alerta' : n.link?.startsWith('/assembleias/pedidos') ? 'pedido' : aspecto.icone,
    titulo: n.titulo,
    texto: n.texto,
    quando: n.quando,
    para: n.link,
    urgente: n.urgente,
    de: n.enviada_por,
  }
}

/** O toque que o banco não gravou (#143): o aviso volta a não lido, e o painel diz que não deu. */
export const NAO_MARCOU = 'Não foi possível marcar como lido. Tente de novo.'

export type Sino = {
  itens: AvisoDoSino[]
  carregado: boolean
  lidos: ReadonlySet<string>
  naoLidos: number
  /** a mensagem do último toque que falhou (some no toque seguinte, ou quando o banco já diz lido o que ele ia marcar) */
  erro: string | null
  marcarLido: (chave: string) => void
  marcarTodos: () => void
  recarregar: () => void
}

export function useSino(conta: MinhaConta | null): Sino {
  const pessoaId = conta?.pessoaId ?? null
  const [itens, setItens] = useState<AvisoDoSino[]>([])
  const [lidos, setLidos] = useState<ReadonlySet<string>>(new Set())
  const [naoLidosNoBanco, setNaoLidosNoBanco] = useState(0)
  // até onde chegou a leitura que a tela mostra: o "Marcar todos" marca só até ali (#143)
  const [ultimaChegada, setUltimaChegada] = useState<string | null>(null)
  const [carregado, setCarregado] = useState(false)
  // o último toque que o banco não gravou: os avisos que ele ia marcar ('todos' = o "Marcar todos"; null = nenhum falhou)
  const [falhou, setFalhou] = useState<string[] | 'todos' | null>(null)
  const [versao, setVersao] = useState(0)
  // Os toques ("lido") e as leituras correm em paralelo. A leitura que o banco atendeu antes de gravar um toque traz o
  // aviso ainda como não lido e, chegando depois do toque, desmarcaria o que a pessoa acabou de ler (#142: abrir o sino
  // lê de novo, e no celular lento essa leitura chega depois do toque). Essa leitura não vale: o sino lê de novo quando
  // os toques terminam de gravar (no banco, o lido nunca volta atrás).
  const toques = useRef({ mandados: 0, gravando: 0, lerDeNovo: false })

  useEffect(() => {
    if (!pessoaId) return
    let ativo = true
    const t = toques.current
    const mandadosNaSaida = t.mandados
    const gravandoNaSaida = t.gravando > 0
    void minhasNotificacoes(30).then((r) => {
      if (!ativo) return
      if (gravandoNaSaida || t.mandados !== mandadosNaSaida) {
        // pode ter sido atendida antes de um toque ser gravado
        if (t.gravando > 0) t.lerDeNovo = true
        else setVersao((v) => v + 1)
        return
      }
      if (r.erro === null) {
        setItens(r.dados.itens.map(avisoDoSino))
        setLidos(new Set(r.dados.itens.filter((n) => n.lida_em !== null).map((n) => n.id)))
        setNaoLidosNoBanco(r.dados.nao_lidas)
        setUltimaChegada(r.dados.ultima_chegada)
        // o banco já diz lido o que o toque ia marcar (gravou depois, ou foi lido em outro aparelho): não há o que
        // tentar de novo, e a mensagem sai (#143)
        const naoLidos = r.dados.itens.filter((n) => n.lida_em === null).map((n) => n.id)
        const aindaFalta = (f: string[] | 'todos') => (f === 'todos' ? r.dados.nao_lidas > 0 : f.some((c) => naoLidos.includes(c)))
        setFalhou((f) => (f !== null && aindaFalta(f) ? f : null))
      }
      setCarregado(true)
    })
    return () => {
      ativo = false
    }
  }, [pessoaId, versao])

  // quem fica com o sistema aberto vê os avisos novos sem recarregar a página (a cada 5 minutos, e ao voltar para a aba)
  useEffect(() => {
    if (!pessoaId) return
    const atualizar = () => {
      if (document.visibilityState === 'visible') setVersao((v) => v + 1)
    }
    const relogio = window.setInterval(atualizar, 5 * 60_000)
    document.addEventListener('visibilitychange', atualizar)
    return () => {
      window.clearInterval(relogio)
      document.removeEventListener('visibilitychange', atualizar)
    }
  }, [pessoaId])

  const marcar = useCallback(
    (chaves: string[] | null) => {
      if (!pessoaId) return
      const alvo = chaves ?? itens.map((i) => i.chave)
      const novos = alvo.filter((c) => !lidos.has(c))
      let gravar: () => ReturnType<typeof marcarNotificacoesLidas>
      if (chaves !== null) {
        if (novos.length === 0) return
        gravar = () => marcarNotificacoesLidas(chaves)
      } else {
        // "Marcar todos": só os avisos que chegaram até a leitura que a tela mostra; o que chegou depois continua não
        // lido, e a próxima leitura o mostra (#143)
        const ate = ultimaChegada
        if (ate === null) return
        gravar = () => marcarTodasNotificacoesLidas(ate)
      }
      // o que este toque tira da contagem (e devolve, se o banco não gravar)
      const descontados = chaves === null ? naoLidosNoBanco : Math.min(naoLidosNoBanco, novos.length)
      setFalhou(null)
      setLidos((atuais) => new Set([...atuais, ...alvo]))
      setNaoLidosNoBanco((n) => Math.max(0, n - descontados))
      const t = toques.current
      t.mandados += 1
      t.gravando += 1
      const terminou = (gravou: boolean) => {
        t.gravando -= 1
        if (!gravou) {
          // #143: sem leitura no ar, nada mostraria a verdade; o toque desfaz na tela o que marcou e diz que não deu
          setLidos((atuais) => new Set([...atuais].filter((c) => !novos.includes(c))))
          setNaoLidosNoBanco((n) => n + descontados)
          setFalhou(chaves ?? 'todos')
        }
        if (t.gravando === 0 && t.lerDeNovo) {
          t.lerDeNovo = false
          setVersao((v) => v + 1)
        }
      }
      void gravar().then(
        (r) => terminou(r.erro === null),
        () => terminou(false),
      )
    },
    [pessoaId, itens, lidos, naoLidosNoBanco, ultimaChegada],
  )

  // os não lidos da lista mais os que ficaram de fora dela (a lista mostra os 30 mais novos)
  const naoLidosNaLista = itens.filter((i) => !lidos.has(i.chave)).length
  return {
    itens,
    carregado,
    lidos,
    naoLidos: Math.max(naoLidosNaLista, naoLidosNoBanco),
    erro: falhou === null ? null : NAO_MARCOU,
    marcarLido: (chave) => marcar([chave]),
    marcarTodos: () => marcar(null),
    recarregar: () => setVersao((v) => v + 1),
  }
}
