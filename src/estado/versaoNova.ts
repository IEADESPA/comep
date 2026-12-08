// A versão nova do aplicativo nas telas (rodada 40, tela 13.12; issue #132). A decisão (nada, o aviso no alto ou a
// recarga) é do vigia de utilitarios/versaoNova.ts, sem o navegador; aqui ficam o vigia da página, os campos mexidos e
// os ganchos das telas. Quem liga o service worker é o ligarVersaoNova.ts (só no site publicado: main.tsx).
import { useEffect, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router'
import { criarVigiaDaVersao, type ModoDaArea } from '../utilitarios/versaoNova'

/** Os campos em que a pessoa digitou ou escolheu algo (saem da conta quando somem da tela). */
const mexidos = new Set<Element>()

export function anotarCampoMexido(evento: Event): void {
  if (!evento.isTrusted || !(evento.target instanceof Element)) return
  const campo = evento.target.closest('input, textarea, select, [contenteditable]')
  if (!campo) return
  mexidos.add(campo)
  vigiaDaVersao.anotarDigitacao()
}

function haCampoMexido(): boolean {
  for (const campo of mexidos) {
    if (campo.isConnected) return true
    mexidos.delete(campo)
  }
  return false
}

const CHAVE_RECARGA = 'comep:recarregou-pela-versao-nova'

export const vigiaDaVersao = criarVigiaDaVersao({
  recarregar: () => window.location.reload(),
  agora: () => Date.now(),
  lerUltimaRecarga() {
    try {
      return Number(sessionStorage.getItem(CHAVE_RECARGA) ?? 0) || 0
    } catch {
      return 0 // sem o armazenamento da aba (modo privado de alguns navegadores)
    }
  },
  gravarUltimaRecarga(instante) {
    try {
      sessionStorage.setItem(CHAVE_RECARGA, String(instante))
    } catch {
      // sem o armazenamento da aba: recarrega assim mesmo
    }
  },
  haCampoMexido,
})

/**
 * A tela é área crítica (um cadastro em passos, um formulário de documento, entrar e senha): a versão nova nunca
 * recarrega sozinha enquanto ela estiver aberta com algo digitado; aparece o aviso no alto. `oQue` entra no texto do
 * aviso ("Termine o cadastro e mande primeiro"; "A ata já foi").
 */
export function useAreaCritica(modo: ModoDaArea = 'cadastro', oQue = 'o cadastro'): void {
  useEffect(() => vigiaDaVersao.entrarNaArea(modo, oQue), [modo, oQue])
}

/** O cadastro foi mandado: com a versão nova esperando, o aviso diz que agora dá para atualizar sem perder nada. */
export function avisarQueMandou(): void {
  vigiaDaVersao.mandou()
}

export function useAvisoDaVersao() {
  return useSyncExternalStore(vigiaDaVersao.assinar, vigiaDaVersao.aviso)
}

/** A troca de tela leva a versão nova que está esperando (fora de um cadastro). Fica dentro do roteador. */
export function VigiaDaTrocaDeTela(): null {
  const { pathname } = useLocation()
  useEffect(() => {
    vigiaDaVersao.trocouDeTela()
  }, [pathname])
  return null
}
