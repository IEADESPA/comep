// Os avisos NESTE aparelho (a notificação do próprio navegador, sem custo): pedir a permissão, inscrever o
// aparelho e guardar a inscrição no banco. Quem manda a notificação é a função supabase/functions/enviar-avisos.
//
// A chave PÚBLICA do envio (VAPID) vem de VITE_VAPID_PUBLICA (variável do repositório, como o endereço do
// Supabase; a chave privada fica só nos segredos da função). Sem ela, o aparelho não se inscreve: os avisos
// continuam no sino, e a tela diz que o envio para o celular ainda vai ser ligado.
import { cancelarInscricaoPush, minhasPreferenciasAvisos, registrarInscricaoPush } from '../dados/notificacoes'

export type EstadoNoAparelho =
  /** o navegador não tem a notificação (no iPhone, só com o aplicativo adicionado à tela de início) */
  | 'sem_suporte'
  /** a pessoa (ou o navegador) bloqueou */
  | 'bloqueado'
  /** ainda não perguntou */
  | 'perguntar'
  /** permitido, mas o envio ainda não foi ligado (falta a chave pública) */
  | 'sem_envio'
  /** permitido e inscrito: os avisos chegam aqui */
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

/** "Celular · Chrome", "Computador · Edge": só para a pessoa reconhecer o aparelho na lista. */
export function nomeDoAparelho(): string {
  const ua = navigator.userAgent
  const tipo = /iPad|Tablet/i.test(ua) ? 'Tablet' : /Android|iPhone|iPod|Mobile/i.test(ua) ? 'Celular' : 'Computador'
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
// Sem armazenamento (janela anônima, dados bloqueados), vale só até ela abrir o Início.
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

/** Como estão os avisos neste aparelho agora. */
export async function estadoNoAparelho(): Promise<EstadoNoAparelho> {
  if (!temSuporte()) return 'sem_suporte'
  if (Notification.permission === 'denied') return 'bloqueado'
  if (Notification.permission === 'default') return 'perguntar'
  if (!chavePublicaDoEnvio()) return 'sem_envio'
  return (await inscricaoAtual()) ? 'ativo' : 'parado'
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

/** Quanto o "Sair" espera o aparelho se desligar dos avisos, no máximo. */
const ESPERA_AO_SAIR = 3000

/**
 * Antes de a pessoa sair do sistema: este aparelho deixa de receber os avisos dela (os outros aparelhos continuam).
 * Nunca prende a saída: sem internet, com erro ou sem resposta, a sessão termina do mesmo jeito. Se o banco não soube,
 * a inscrição cancelada no navegador basta: nada chega aqui, e o próximo envio a arquiva (404 ou 410).
 */
export async function desligarAoSair(): Promise<void> {
  if (!temSuporte() || Notification.permission !== 'granted') return
  await Promise.race([desinscrever().catch(() => null), new Promise((fim) => setTimeout(fim, ESPERA_AO_SAIR))])
}

/**
 * A sessão deste aparelho foi encerrada (em outro aparelho, em outra aba ou pelo servidor): sem o login, o banco não
 * aceita o pedido, e só o navegador cancela a inscrição.
 */
export async function desligarNoNavegador(): Promise<void> {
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
 * Ao abrir o sistema: se a pessoa já ativou, não parou de receber aqui e o navegador permite, confere que este aparelho
 * continua inscrito (a inscrição pode ter mudado, ou a chave do envio pode ter chegado depois).
 */
export async function conferirInscricao(pessoaId: string, ativou: boolean): Promise<void> {
  if (!ativou || parouAqui(pessoaId) || !temSuporte() || Notification.permission !== 'granted' || !chavePublicaDoEnvio()) return
  try {
    const reg = await registro()
    if (!reg) return
    const atual = await reg.pushManager.getSubscription()
    const inscricao =
      atual ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: paraBytes(chavePublicaDoEnvio()!) }))
    await guardar(inscricao)
  } catch {
    // sem rede ou o navegador recusou: tenta de novo na próxima vez
  }
}
