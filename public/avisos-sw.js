/* Os avisos no celular (telas novas, Fase 5.5, parte 11): o pedaço do service worker que mostra a notificação
   do navegador e abre o sistema no lugar certo ao tocar nela. Entra no service worker do aplicativo pelo
   "importScripts" (vite.config.ts). O conteúdo vem da função supabase/functions/enviar-avisos:
   { "titulo": "...", "texto": "...", "link": "/votacoes/...", "id": "<id da notificação>", "urgente": false } */

/* A saída guardada pelo aplicativo (src/estado/avisosNoAparelho.ts, issue #210): o endereço da inscrição de quem saiu do
   sistema neste aparelho, ou nada, se o navegador não deixou olhá-la. Enquanto o banco não registra o aparelho de novo (aí o
   aplicativo tira a marca), o aviso que chega para essa inscrição não aparece, e ela é cancelada aqui mesmo, sem precisar de
   internet. Uma marca para cada endereço do sistema (o site oficial e o de teste dividem o armazenamento); o nome da caixa e a
   chave são os mesmos do aplicativo. Sem como ler a marca, vale o de antes. */
async function avisoDeQuemSaiu() {
  let deQuemSaiu
  try {
    const marca = await (await caches.open('comep-avisos-saida')).match(new URL('avisos-saiu', self.registration.scope).href)
    if (!marca) return false
    deQuemSaiu = await marca.text()
  } catch {
    return false
  }
  const inscricao = await self.registration.pushManager.getSubscription().catch(() => null)
  // a inscrição nova, de quem entrou depois, recebe normalmente
  if (inscricao && deQuemSaiu && inscricao.endpoint !== deQuemSaiu) return false
  if (inscricao) await inscricao.unsubscribe().catch(() => false)
  return true
}

self.addEventListener('push', (evento) => {
  let dados = {}
  try {
    dados = evento.data ? evento.data.json() : {}
  } catch {
    dados = { texto: evento.data ? evento.data.text() : '' }
  }
  const titulo = dados.titulo || 'COMEP'
  evento.waitUntil(
    avisoDeQuemSaiu().then((saiu) =>
      saiu
        ? undefined
        : self.registration.showNotification(titulo, {
            body: dados.texto || '',
            icon: 'pwa-192x192.png',
            badge: 'pwa-64x64.png',
            lang: 'pt-BR',
            tag: dados.id || undefined,
            requireInteraction: Boolean(dados.urgente),
            data: { link: dados.link || '/painel' },
          }),
    ),
  )
})

self.addEventListener('notificationclick', (evento) => {
  evento.notification.close()
  const link = (evento.notification.data && evento.notification.data.link) || '/painel'
  // só endereços do próprio sistema (nunca um site de fora)
  const caminho = /^\/(?!\/)/.test(link) ? link.slice(1) : 'painel'
  const destino = new URL(caminho, self.registration.scope).href
  evento.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((janelas) => {
      for (const janela of janelas) {
        if (janela.url.startsWith(self.registration.scope) && 'focus' in janela) {
          return janela.navigate(destino).then((j) => (j || janela).focus())
        }
      }
      return self.clients.openWindow(destino)
    }),
  )
})
