// O app guardado no aparelho e a chegada da versão nova (issue #132; o service worker do vite-plugin-pwa, com o
// registerType 'autoUpdate': o novo assume sozinho). Só no site publicado (main.tsx); no `npm run dev` não há service
// worker. O que fazer com a página na tela quem decide é o vigia (estado/versaoNova.ts).
import { registerSW } from 'virtual:pwa-register'
import { anotarCampoMexido, vigiaDaVersao } from './versaoNova'

const PROCURA_NO_MAXIMO_A_CADA_MS = 60_000

/**
 * A versão publicada é outra que a desta página? O versao.json fica fora do que o aparelho guarda e vem sempre da rede.
 * Sem resposta (sem internet), conta como outra: no pior caso, a versão nova entra na troca de tela.
 */
async function ehOutraVersao(): Promise<boolean> {
  try {
    const resposta = await fetch(`${import.meta.env.BASE_URL}versao.json`, { cache: 'no-store' })
    if (!resposta.ok) return true
    const { versao } = (await resposta.json()) as { versao?: string }
    return versao !== __VERSAO_DO_APP__
  } catch {
    return true
  }
}

export function ligarVersaoNova(): void {
  if (!('serviceWorker' in navigator)) return
  document.addEventListener('input', anotarCampoMexido, true)
  document.addEventListener('change', anotarCampoMexido, true)
  // O service worker novo assumiu a página: a versão publicada é outra que a desta página? (o primeiro service worker,
  // a primeira publicação vinda pela rede e o ambiente de teste com o app oficial guardado não são: B1/B2)
  let conferindo = false
  const assumiu = () => {
    if (conferindo) return
    conferindo = true
    void ehOutraVersao()
      .then((outra) => vigiaDaVersao.versaoNovaAssumiu(outra))
      .finally(() => {
        conferindo = false
      })
  }
  // dois sinais do mesmo fato: o do Workbox (o service worker novo ativado) e o do navegador (a página mudou de dono);
  // o vigia conta um só
  navigator.serviceWorker.addEventListener('controllerchange', assumiu)
  registerSW({
    onNeedReload: assumiu,
    onRegisteredSW(_endereco, registro) {
      if (!registro) return
      // ao voltar para o app que estava em segundo plano (o celular não abre de novo, só mostra), procura a versão nova
      let ultimaProcura = 0
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible' || !navigator.onLine || registro.installing) return
        if (Date.now() - ultimaProcura < PROCURA_NO_MAXIMO_A_CADA_MS) return
        ultimaProcura = Date.now()
        // sem internet ou com o site fora do ar, tenta na próxima volta
        registro.update().catch(() => undefined)
      })
    },
  })
}
