// Os avisos NESTE aparelho (a notificação do próprio navegador, sem custo): pedir a permissão, inscrever o
// aparelho e guardar a inscrição no banco. Quem manda a notificação é a função supabase/functions/enviar-avisos.
//
// A chave PÚBLICA do envio (VAPID) vem de VITE_VAPID_PUBLICA (variável do repositório, como o endereço do
// Supabase; a chave privada fica só nos segredos da função). Sem ela, o aparelho não se inscreve: os avisos
// continuam no sino, e a tela diz que o envio para o celular ainda vai ser ligado.
import type { Resultado } from '../dados/cliente'
import { cancelarInscricaoPush, minhasPreferenciasAvisos, registrarInscricaoPush, type PreferenciasAvisos } from '../dados/notificacoes'

export type EstadoNoAparelho =
  /** o navegador não tem a notificação (no iPhone, só com o aplicativo adicionado à tela de início) */
  | 'sem_suporte'
  /** a pessoa (ou o navegador) bloqueou */
  | 'bloqueado'
  /** ainda não perguntou */
  | 'perguntar'
  /** permitido, mas o envio ainda não foi ligado (falta a chave pública) */
  | 'sem_envio'
  /** permitido e inscrito, no navegador e no banco: os avisos chegam aqui */
  | 'ativo'
  /** permitido, mas este aparelho não está inscrito */
  | 'parado'

export function chavePublicaDoEnvio(): string | null {
  const chave = import.meta.env.VITE_VAPID_PUBLICA?.trim()
  return chave ? chave : null
}

export function temSuporte(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window
}

/** iPhone ou iPad fora do aplicativo instalado (lá a notificação só funciona depois de "Adicionar à Tela de Início"). */
export function ehIphoneSemInstalar(): boolean {
  if (typeof navigator === 'undefined') return false
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent)
  const instalado = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
  return ios && !instalado
}

/**
 * O tipo do aparelho, pelo que o navegador diz dele (a largura da tela engana: a janela estreita, o tablet). O Android só diz
 * "Mobile" no celular. O iPad se apresenta como um Mac, e só a tela de toque, que o Mac não tem, mostra que é ele.
 */
function tipoDoAparelho(ua: string, toques = 0): 'Celular' | 'Tablet' | 'Computador' {
  if (/iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) || (/Macintosh/i.test(ua) && toques > 1)) return 'Tablet'
  return /Android|iPhone|iPod|Mobile/i.test(ua) ? 'Celular' : 'Computador'
}

export const tipoDesteAparelho = () => tipoDoAparelho(navigator.userAgent, navigator.maxTouchPoints)

/** "Celular · Chrome", "Computador · Edge": só para a pessoa reconhecer o aparelho (este, ou o do navegador dado). */
export function nomeDoAparelho(navegadorDado?: string): string {
  const ua = navegadorDado ?? navigator.userAgent
  const tipo = navegadorDado === undefined ? tipoDesteAparelho() : tipoDoAparelho(ua)
  const navegador = /Edg\//.test(ua)
    ? 'Edge'
    : /SamsungBrowser/.test(ua)
      ? 'Samsung Internet'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /OPR\//.test(ua)
          ? 'Opera'
          : /Chrome\//.test(ua)
            ? 'Chrome'
            : /Safari\//.test(ua)
              ? 'Safari'
              : 'navegador'
  return `${tipo} · ${navegador}`
}

/** A chave pública (base64 de URL) no formato que o navegador pede. */
function paraBytes(base64: string): Uint8Array<ArrayBuffer> {
  const completo = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const texto = atob(completo)
  const bytes = new Uint8Array(new ArrayBuffer(texto.length))
  for (let i = 0; i < texto.length; i++) bytes[i] = texto.charCodeAt(i)
  return bytes
}

/** O registro do aplicativo (service worker); null se não houver (por exemplo, no modo de desenvolvimento). */
async function registro(): Promise<ServiceWorkerRegistration | null> {
  if (!temSuporte()) return null
  const atual = await navigator.serviceWorker.getRegistration()
  if (atual) return atual
  return Promise.race([navigator.serviceWorker.ready, new Promise<null>((fim) => setTimeout(() => fim(null), 4000))])
}

/** A inscrição deste aparelho no navegador (null = não está inscrito). */
async function inscricaoAtual(): Promise<PushSubscription | null> {
  const reg = await registro()
  return reg ? reg.pushManager.getSubscription() : null
}

// "Parar de receber neste aparelho" é uma escolha guardada no aparelho, separada por pessoa (quem divide o computador não
// herda a escolha do outro), como em src/componentes/menuRecolhido.ts. Dura até a pessoa ativar de novo (#159).
// Sem armazenamento (janela anônima, dados bloqueados), vale só até ela abrir o Início ou entrar de novo.
const chaveParado = (pessoaId: string) => `comep-avisos-parados:${pessoaId}`

function parouAqui(pessoaId: string): boolean {
  try {
    return localStorage.getItem(chaveParado(pessoaId)) === 'sim'
  } catch {
    return false
  }
}

function guardarEscolha(pessoaId: string, parar: boolean): void {
  try {
    if (parar) localStorage.setItem(chaveParado(pessoaId), 'sim')
    else localStorage.removeItem(chaveParado(pessoaId))
  } catch {
    // sem armazenamento: os avisos param ou ligam agora, mas a escolha não fica guardada
  }
}

/**
 * A conferência deste aparelho desde que a pessoa entrou (conferirInscricao): quem pede de novo não a repete. Sair ou parar de
 * receber a encerra: a que ainda está no meio do caminho não termina.
 */
let conferencia: { pessoaId: string; deuCerto: Promise<boolean> } | null = null

/** Espera o aparelho por 3 segundos, no máximo (ao sair e ao abrir Meu perfil › Avisos): a pessoa nunca fica presa. */
async function noMaximo(pedido: Promise<unknown>): Promise<void> {
  await Promise.race([pedido, new Promise((fim) => setTimeout(fim, 3000))])
}

/**
 * Meu perfil › Avisos: as preferências e os aparelhos que recebem. Quem acabou de entrar pode estar voltando a receber aqui:
 * espera, para a tela não dizer que este aparelho está parado nem mostrar a lista sem ele.
 */
export async function meusAvisos(): Promise<Resultado<PreferenciasAvisos>> {
  // a conferência começa junto com a tela, logo depois dela (ProvedorSessao)
  await Promise.resolve()
  if (conferencia) await noMaximo(conferencia.deuCerto)
  return minhasPreferenciasAvisos()
}

/** Como estão os avisos neste aparelho agora. `aparelhos`: os que o banco diz que recebem. */
export async function estadoNoAparelho(aparelhos: { endpoint: string }[]): Promise<EstadoNoAparelho> {
  if (!temSuporte()) return 'sem_suporte'
  if (Notification.permission === 'denied') return 'bloqueado'
  if (Notification.permission === 'default') return 'perguntar'
  if (!chavePublicaDoEnvio()) return 'sem_envio'
  const este = await inscricaoAtual()
  return aparelhos.some((a) => a.endpoint === este?.endpoint) ? 'ativo' : 'parado'
}

async function guardar(inscricao: PushSubscription): Promise<string | null> {
  const json = inscricao.toJSON()
  const p256dh = json.keys?.p256dh
  const auth = json.keys?.auth
  if (!json.endpoint || !p256dh || !auth) return 'O navegador não deu os dados da inscrição. Tente de novo.'
  const r = await registrarInscricaoPush({ endpoint: json.endpoint, p256dh, auth, aparelho: nomeDoAparelho() })
  return r.erro
}

/**
 * "Sim, ativar": pede a permissão do navegador e inscreve este aparelho.
 * Devolve o estado final e, se deu errado, a mensagem.
 */
export async function ativarNoAparelho(pessoaId: string): Promise<{ estado: EstadoNoAparelho; erro: string | null }> {
  if (!temSuporte()) return { estado: 'sem_suporte', erro: null }
  const permissao = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission
  if (permissao === 'denied') return { estado: 'bloqueado', erro: null }
  if (permissao !== 'granted') return { estado: 'perguntar', erro: null }
  guardarEscolha(pessoaId, false)
  const chave = chavePublicaDoEnvio()
  if (!chave) return { estado: 'sem_envio', erro: null }
  try {
    const reg = await registro()
    if (!reg)
      return { estado: 'parado', erro: 'O aplicativo ainda está carregando neste aparelho. Feche e abra de novo, e tente outra vez.' }
    const inscricao =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: paraBytes(chave) }))
    const erro = await guardar(inscricao)
    return { estado: erro ? 'parado' : 'ativo', erro }
  } catch {
    return { estado: 'parado', erro: 'Não foi possível ativar os avisos neste aparelho agora. Tente de novo em instantes.' }
  }
}

/** Tira a inscrição deste aparelho, no banco e no navegador. */
async function desinscrever(): Promise<string | null> {
  conferencia = null
  const inscricao = await inscricaoAtual()
  if (!inscricao) return null
  // os dois ao mesmo tempo: com o banco lento ou fora do ar, o navegador já não recebe
  const [r] = await Promise.all([
    cancelarInscricaoPush({ endpoint: inscricao.endpoint }),
    inscricao.unsubscribe().catch(() => false),
  ])
  return r.erro
}

/** "Parar de receber neste aparelho": dura até a pessoa ativar de novo. */
export function desativarNoAparelho(pessoaId: string): Promise<string | null> {
  guardarEscolha(pessoaId, true)
  return desinscrever()
}

/** "Tirar", na lista dos aparelhos que recebem: se é este, é o mesmo que parar de receber aqui. */
export async function tirarAparelho(pessoaId: string, aparelho: { id: string; endpoint: string }): Promise<string | null> {
  const este = await inscricaoAtual().catch(() => null)
  if (aparelho.endpoint === este?.endpoint) return desativarNoAparelho(pessoaId)
  return (await cancelarInscricaoPush({ id: aparelho.id })).erro
}

/**
 * Antes de a pessoa sair do sistema: este aparelho deixa de receber os avisos dela (os outros aparelhos continuam).
 * Nunca prende a saída: sem internet, com erro ou sem resposta, a sessão termina do mesmo jeito. Se o banco não soube,
 * a inscrição cancelada no navegador basta: nada chega aqui, e o próximo envio a arquiva (404 ou 410).
 */
export async function desligarAoSair(): Promise<void> {
  if (!temSuporte() || Notification.permission !== 'granted') return
  await noMaximo(desinscrever().catch(() => null))
}

/**
 * A sessão deste aparelho foi encerrada (em outro aparelho, em outra aba ou pelo servidor): sem o login, o banco não
 * aceita o pedido, e só o navegador cancela a inscrição.
 */
export async function desligarNoNavegador(): Promise<void> {
  conferencia = null
  if (!temSuporte() || Notification.permission !== 'granted') return
  try {
    await (await inscricaoAtual())?.unsubscribe()
  } catch {
    // o navegador recusou: não há mais o que fazer sem o login
  }
}

/**
 * "Sair de todos os outros aparelhos": os avisos param neles na hora, no banco, sem esperar que alguém abra o sistema
 * ali; este aparelho continua. Devolve se deu certo em todos (sem saber qual é este aparelho, não desliga nenhum).
 */
export async function desligarOsOutros(): Promise<boolean> {
  try {
    const este = (await inscricaoAtual())?.endpoint
    const prefs = await minhasPreferenciasAvisos()
    if (prefs.erro !== null) return false
    const outros = prefs.dados.aparelhos.filter((a) => a.endpoint !== este)
    const respostas = await Promise.all(outros.map((a) => cancelarInscricaoPush({ id: a.id })))
    return respostas.every((r) => r.erro === null)
  } catch {
    return false
  }
}

/**
 * A pessoa entrou, ou abriu o sistema já conectada, em qualquer tela (ProvedorSessao): se ela já ativou, não parou de receber
 * aqui e o navegador permite (aqui nunca se pergunta), este aparelho volta a receber. Sair o desliga (#101); a inscrição também
 * pode ter mudado, ou a chave do envio pode ter chegado depois. Uma vez só, desde que ela entrou: o Início chama de novo, e só
 * há outro pedido se este falhou ou se o navegador perdeu a inscrição.
 */
export async function conferirInscricao(pessoaId: string): Promise<void> {
  const chave = chavePublicaDoEnvio()
  if (parouAqui(pessoaId) || !temSuporte() || Notification.permission !== 'granted' || !chave) return
  const antes = conferencia
  if (antes?.pessoaId === pessoaId) {
    const inscrito = (await antes.deuCerto) && (await inscricaoAtual().catch(() => null))
    // enquanto esperava, ela pode ter saído ou parado de receber
    if (inscrito || conferencia !== antes) return
  }
  const esta = { pessoaId, deuCerto: Promise.resolve(false) }
  conferencia = esta
  // sem rede ou o navegador recusou: o Início tenta de novo
  esta.deuCerto = reinscrever(chave, () => conferencia === esta).catch(() => false)
  await esta.deuCerto
}

/**
 * Inscreve este aparelho de novo, para quem já ativou, e diz se o banco guardou. O navegador pode demorar: `aindaVale` diz se a
 * pessoa não saiu nem parou de receber nesse meio-tempo (o login já pode ser de outra).
 */
async function reinscrever(chave: string, aindaVale: () => boolean): Promise<boolean> {
  const prefs = await minhasPreferenciasAvisos()
  if (prefs.erro !== null || prefs.dados.ativou_em === null) return false
  const reg = await registro()
  if (!reg || !aindaVale()) return false
  const inscricao =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: paraBytes(chave) }))
  return aindaVale() && (await guardar(inscricao)) === null
}
