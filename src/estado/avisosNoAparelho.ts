// Os avisos NESTE aparelho (a notificação do próprio navegador, sem custo): pedir a permissão, inscrever o
// aparelho e guardar a inscrição no banco. Quem manda a notificação é a função supabase/functions/enviar-avisos.
//
// A chave PÚBLICA do envio (VAPID) vem de VITE_VAPID_PUBLICA (variável do repositório, como o endereço do
// Supabase; a chave privada fica só nos segredos da função). Sem ela, o aparelho não se inscreve: os avisos
// continuam no sino, e a tela diz que o envio para o celular ainda vai ser ligado.
import type { Resultado } from '../dados/cliente'
import { cancelarInscricaoPush, minhasPreferenciasAvisos, registrarInscricaoPush, type PreferenciasAvisos } from '../dados/notificacoes'
import { NAO_FOI_POSSIVEL } from '../utilitarios/mensagemDeErro'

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

/** Quanto o sistema espera o navegador: a pessoa nunca fica presa. */
const ESPERA_MS = 3000

/** O navegador que não responde a tempo é como o que dá erro. */
function semDemorar<T>(pedido: Promise<T>): Promise<T> {
  const demorou = new Promise<never>((_, desistir) => setTimeout(() => desistir(new Error('O navegador não respondeu.')), ESPERA_MS))
  return Promise.race([pedido, demorou])
}

/** O registro do aplicativo (service worker); null se não houver (por exemplo, no modo de desenvolvimento). */
async function registro(): Promise<ServiceWorkerRegistration | null> {
  if (!temSuporte()) return null
  const atual = await semDemorar(navigator.serviceWorker.getRegistration())
  if (atual) return atual
  return Promise.race([navigator.serviceWorker.ready, new Promise<null>((fim) => setTimeout(() => fim(null), 4000))])
}

/** A inscrição deste aparelho no navegador (null = não está inscrito). */
async function inscricaoAtual(): Promise<PushSubscription | null> {
  const reg = await registro()
  return reg && semDemorar(reg.pushManager.getSubscription())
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

// A saída guardada no aparelho (#210), num lugar que o service worker (public/avisos-sw.js) também lê (o localStorage ele não
// lê): o endereço da inscrição de quem saiu, ou nada, se o navegador não deixou olhá-la. Enquanto o banco não registra este
// aparelho de novo, o aviso que chega para essa inscrição não aparece, e o service worker a cancela ali mesmo. Uma marca para cada
// endereço do sistema: o site oficial e o de teste dividem o mesmo armazenamento do navegador. O nome da caixa e a chave são os
// mesmos do service worker.
const CAIXA_DA_SAIDA = 'comep-avisos-saida'
const chaveDaSaida = (reg: ServiceWorkerRegistration) => new URL('avisos-saiu', reg.scope).href

/** Quantas vezes alguém saiu nesta página: o registro que ainda estava a caminho não desfaz a saída que veio depois dele. */
let saidas = 0

/** Quantas vezes o banco registrou quem está conectado: a saída que ainda estava a caminho não mexe nos avisos de quem entrou depois. */
let registros = 0

/** Guarda a saída de quem estava inscrito neste aparelho. `antes`: os registros de quando ela começou. */
async function guardarASaida(endpoint: string, antes: number): Promise<void> {
  const reg = await registro()
  if (!reg) return
  const caixa = await caches.open(CAIXA_DA_SAIDA)
  if (registros === antes) await caixa.put(chaveDaSaida(reg), new Response(endpoint))
}

/** A inscrição de quem está saindo. Se o navegador não deixa olhá-la, a saída fica guardada para qualquer inscrição daqui. */
async function inscricaoDeQuemSai(antes: number): Promise<PushSubscription | null> {
  try {
    const inscricao = await inscricaoAtual()
    return registros === antes ? inscricao : null
  } catch (erro) {
    await guardarASaida('', antes).catch(() => {})
    throw erro
  }
}

/** Alguém entrou neste aparelho: a inscrição de quem saiu, se o navegador ainda a tem, é cancelada antes de qualquer outra. */
async function terminarASaida(): Promise<void> {
  const reg = await registro()
  if (!reg) return
  const marca = await (await caches.open(CAIXA_DA_SAIDA)).match(chaveDaSaida(reg))
  if (!marca) return
  const deQuemSaiu = await marca.text()
  const inscricao = await reg.pushManager.getSubscription()
  if (inscricao && (!deQuemSaiu || inscricao.endpoint === deQuemSaiu)) await inscricao.unsubscribe()
}

/**
 * O banco registrou este aparelho para quem está conectado, e com isso arquivou a inscrição de quem saiu, mesmo que o endereço
 * seja o mesmo: daqui em diante só chegam os avisos de quem entrou, e a marca sai. Antes disso, nunca.
 */
async function esquecerASaida(aindaVale: () => boolean): Promise<void> {
  const reg = await registro()
  if (!reg) return
  const caixa = await caches.open(CAIXA_DA_SAIDA)
  if (aindaVale()) await caixa.delete(chaveDaSaida(reg))
}

/**
 * A conferência deste aparelho desde que a pessoa entrou (conferirInscricao): quem pede de novo não a repete. Sair ou parar de
 * receber a encerra: a que ainda está no meio do caminho não termina.
 */
let conferencia: { pessoaId: string; deuCerto: Promise<boolean> } | null = null

/** Espera o aparelho por 3 segundos, no máximo: ao sair, ao parar de receber e ao abrir Meu perfil › Avisos. */
async function noMaximo(pedido: Promise<unknown>): Promise<void> {
  await Promise.race([pedido, new Promise((fim) => setTimeout(fim, ESPERA_MS))])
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

/** Registra este aparelho no banco. `aindaVale`: a pessoa não saiu enquanto o registro ia. */
async function guardar(inscricao: PushSubscription, aindaVale: () => boolean): Promise<string | null> {
  const json = inscricao.toJSON()
  const p256dh = json.keys?.p256dh
  const auth = json.keys?.auth
  if (!json.endpoint || !p256dh || !auth) return 'O navegador não deu os dados da inscrição. Tente de novo.'
  const r = await registrarInscricaoPush({ endpoint: json.endpoint, p256dh, auth, aparelho: nomeDoAparelho() })
  if (r.erro === null && aindaVale()) {
    registros++
    await noMaximo(esquecerASaida(aindaVale).catch(() => {}))
  }
  return r.erro
}

const NAO_ATIVOU = 'Não foi possível ativar os avisos neste aparelho agora. Tente de novo em instantes.'

/** O navegador ainda está cancelando a inscrição daqui: a que fosse registrada agora sairia junto. */
let cancelando = false

/**
 * "Sim, ativar": pede a permissão do navegador e inscreve este aparelho.
 * Devolve o estado final e, se deu errado, a mensagem.
 */
export async function ativarNoAparelho(pessoaId: string): Promise<{ estado: EstadoNoAparelho; erro: string | null }> {
  if (!temSuporte()) return { estado: 'sem_suporte', erro: null }
  const antes = saidas
  const permissao = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission
  if (permissao === 'denied') return { estado: 'bloqueado', erro: null }
  if (permissao !== 'granted') return { estado: 'perguntar', erro: null }
  if (cancelando) return { estado: 'parado', erro: NAO_ATIVOU }
  guardarEscolha(pessoaId, false)
  const chave = chavePublicaDoEnvio()
  if (!chave) return { estado: 'sem_envio', erro: null }
  try {
    const reg = await registro()
    if (!reg)
      return { estado: 'parado', erro: 'O aplicativo ainda está carregando neste aparelho. Feche e abra de novo, e tente outra vez.' }
    const inscricao =
      (await inscricaoAtual()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: paraBytes(chave) }))
    const erro = await guardar(inscricao, () => saidas === antes)
    return { estado: erro ? 'parado' : 'ativo', erro }
  } catch {
    return { estado: 'parado', erro: NAO_ATIVOU }
  }
}

/** Tira a inscrição deste aparelho, no banco e no navegador. `saindo`: a pessoa sai do sistema, e o aparelho guarda (#210). */
async function desinscrever(saindo = false): Promise<string | null> {
  conferencia = null
  const antes = registros
  const inscricao = await (saindo ? inscricaoDeQuemSai(antes) : inscricaoAtual())
  if (!inscricao) return null
  cancelando = true
  const cancelou = inscricao
    .unsubscribe()
    .catch(() => false)
    .finally(() => (cancelando = false))
  // ao mesmo tempo: com o banco lento ou fora do ar, o navegador já não recebe
  const [r] = await Promise.all([
    cancelarInscricaoPush({ endpoint: inscricao.endpoint }),
    noMaximo(cancelou),
    saindo ? guardarASaida(inscricao.endpoint, antes).catch(() => {}) : null,
  ])
  return r.erro
}

/** "Parar de receber neste aparelho": dura até a pessoa ativar de novo. Se o navegador dá erro, devolve a mensagem, como o banco. */
export function desativarNoAparelho(pessoaId: string): Promise<string | null> {
  guardarEscolha(pessoaId, true)
  return desinscrever().catch(() => NAO_FOI_POSSIVEL)
}

/** "Tirar", na lista dos aparelhos que recebem: se é este, é o mesmo que parar de receber aqui. */
export async function tirarAparelho(pessoaId: string, aparelho: { id: string; endpoint: string }): Promise<string | null> {
  const este = await inscricaoAtual().catch(() => undefined)
  // sem saber qual é este aparelho, nada muda: tirado só do banco, ele voltaria sozinho ao abrir o sistema
  if (este === undefined) return NAO_FOI_POSSIVEL
  if (aparelho.endpoint === este?.endpoint) return desativarNoAparelho(pessoaId)
  return (await cancelarInscricaoPush({ id: aparelho.id })).erro
}

/**
 * Antes de a pessoa sair do sistema: este aparelho deixa de receber os avisos dela (os outros aparelhos continuam).
 * Nunca prende a saída: sem internet, com erro ou sem resposta, a sessão termina do mesmo jeito. Se o banco não soube,
 * a inscrição cancelada no navegador basta: nada chega aqui, e o próximo envio a arquiva (404 ou 410). Se nem o navegador
 * cancelou na hora, a saída guardada no aparelho faz o resto (#210).
 */
export async function desligarAoSair(): Promise<void> {
  saidas++
  if (!temSuporte() || Notification.permission !== 'granted') return
  await noMaximo(desinscrever(true).catch(() => null))
}

/**
 * A sessão deste aparelho foi encerrada (em outro aparelho, em outra aba ou pelo servidor): sem o login, o banco não
 * aceita o pedido, e só o navegador cancela a inscrição.
 */
export async function desligarNoNavegador(): Promise<void> {
  saidas++
  conferencia = null
  if (!temSuporte() || Notification.permission !== 'granted') return
  try {
    const antes = registros
    const inscricao = await inscricaoDeQuemSai(antes)
    if (inscricao) await Promise.all([guardarASaida(inscricao.endpoint, antes).catch(() => {}), inscricao.unsubscribe()])
  } catch {
    // o navegador recusou: sem o login, fica a saída guardada no aparelho (#210)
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
  // antes de tudo: cancelar a inscrição enquanto a primeira conferência ainda a registra a tiraria de quem entrou (#210)
  const antes = conferencia
  if (antes?.pessoaId === pessoaId) {
    const inscrito = (await antes.deuCerto) && (await inscricaoAtual().catch(() => null))
    // enquanto esperava, ela pode ter saído ou parado de receber
    if (inscrito || conferencia !== antes) return
  }
  // quem saiu antes sem o navegador cancelar a inscrição: termina primeiro, também para quem não recebe aqui (#210)
  const saida = temSuporte() ? noMaximo(terminarASaida().catch(() => {})) : null
  const chave = chavePublicaDoEnvio()
  if (parouAqui(pessoaId) || !temSuporte() || Notification.permission !== 'granted' || !chave) return
  const esta = { pessoaId, deuCerto: Promise.resolve(false) }
  conferencia = esta
  // sem rede ou o navegador recusou: o Início tenta de novo
  esta.deuCerto = Promise.resolve(saida)
    .then(() => reinscrever(chave, () => conferencia === esta))
    .catch(() => false)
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
  return aindaVale() && (await guardar(inscricao, aindaVale)) === null
}
