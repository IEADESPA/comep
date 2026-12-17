import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { aoMudarSessao, DIAS_CONECTADO, entrouEm, sair as encerrarSessao, sessaoAtual, type Sessao } from '../dados/autenticacao'
import { buscarMinhaConta, type ResultadoConta } from '../dados/perfis'
import { conferirInscricao, desligarAoSair, desligarNoNavegador } from './avisosNoAparelho'
import { ContextoSessao, type EstadoSessao, type ValorSessao } from './contexto'
import { esquecerEscolhas } from './useEscolhas'

export function ProvedorSessao({ children }: { children: ReactNode }) {
  // undefined = ainda verificando se há alguém logado neste aparelho
  const [sessao, setSessao] = useState<Sessao | null | undefined>(undefined)
  const [conta, setConta] = useState<{ usuarioId: string; resultado: ResultadoConta } | null>(null)
  const [recarga, setRecarga] = useState({ versao: 0, manterNaFalha: false })
  const [saindo, setSaindo] = useState(false)

  useEffect(() => {
    let ativo = true
    sessaoAtual().then((s) => {
      if (ativo) setSessao(s)
    })
    const pararDeEscutar = aoMudarSessao((s, encerrou) => {
      setSessao(s)
      if (!encerrou) return
      setSaindo(false)
      // a saída em outra aba pode ser avisada com atraso, com a pessoa já de volta: aí os avisos continuam
      void sessaoAtual().then((agora) => {
        if (!agora) void desligarNoNavegador()
      })
    })
    return () => {
      ativo = false
      pararDeEscutar()
    }
  }, [])

  const usuarioId = sessao?.usuarioId

  /**
   * Sai deste aparelho: primeiro os avisos dele param (o banco só aceita com o login), depois a sessão termina (#101). A resposta
   * do servidor pode chegar com a pessoa já de volta: depois dela, nada muda aqui (#164). Quem apaga o "Saindo…" e a conta é o
   * fim da sessão neste aparelho, que vem antes.
   */
  const sair = useCallback(async () => {
    setSaindo(true)
    try {
      await desligarAoSair()
      await encerrarSessao()
    } catch (erro) {
      setSaindo(false)
      throw erro
    }
  }, [])

  // A pessoa fica conectada no aparelho por 30 dias (parte 13; sem "confiar neste aparelho"): depois, entra de novo
  useEffect(() => {
    if (!usuarioId) return
    let ativo = true
    void entrouEm().then(async (quando) => {
      if (!ativo || !quando) return
      if (Date.now() - quando.getTime() > DIAS_CONECTADO * 86_400_000) {
        try {
          sessionStorage.setItem('comep:sessao-venceu', '1')
        } catch {
          // sem armazenamento: só não mostra o aviso na tela de entrar
        }
        await sair()
      }
    })
    return () => {
      ativo = false
    }
  }, [usuarioId, sair])

  // Mudou quem está conectado (ou a pessoa saiu): a conta de antes não fica, nem as escolhas que esperavam a vez de gravar
  useEffect(
    () => () => {
      setConta(null)
      esquecerEscolhas()
    },
    [usuarioId],
  )

  useEffect(() => {
    if (!usuarioId) return
    let ativo = true
    buscarMinhaConta(usuarioId).then((resultado) => {
      if (!ativo) return
      setConta((antes) => {
        const fica = recarga.manterNaFalha && resultado.tipo === 'erro' && antes?.usuarioId === usuarioId && antes.resultado.tipo === 'ok'
        return fica ? antes : { usuarioId, resultado }
      })
    })
    return () => {
      ativo = false
    }
  }, [usuarioId, recarga])

  // Busca o cadastro de novo SEM apagar o atual: a tela continua aberta até chegar a resposta
  // (senão a tela inteira voltaria a "Carregando…" e perderia, por exemplo, a mensagem de "salvo").
  const recarregarConta = useCallback((opcoes?: { manterNaFalha?: boolean }) => {
    setRecarga((r) => ({ versao: r.versao + 1, manterNaFalha: opcoes?.manterNaFalha === true }))
  }, [])

  const valor = useMemo<ValorSessao>(() => {
    let estado: EstadoSessao
    if (sessao === undefined) estado = { situacao: 'carregando' }
    else if (sessao === null) estado = { situacao: 'deslogado' }
    else {
      // Só usa a conta se for de quem está logado agora (evita mostrar dados de outra pessoa ao trocar de login)
      const resultado = conta && conta.usuarioId === sessao.usuarioId ? conta.resultado : null
      estado = { situacao: 'logado', sessao, conta: resultado }
    }
    return { estado, sair, saindo, recarregarConta }
  }, [sessao, conta, sair, saindo, recarregarConta])

  // Entrou (ou abriu o sistema já conectada), em qualquer tela: este aparelho volta a receber os avisos de quem não parou
  const { estado } = valor
  const pessoaId = estado.situacao === 'logado' && estado.conta?.tipo === 'ok' ? estado.conta.conta.pessoaId : null
  useEffect(() => {
    if (pessoaId && !saindo) void conferirInscricao(pessoaId)
  }, [pessoaId, saindo])

  return <ContextoSessao.Provider value={valor}>{children}</ContextoSessao.Provider>
}
