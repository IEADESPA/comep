import type { AuthError, Session } from '@supabase/supabase-js'
import { bancoConfigurado, cliente } from './cliente'

export type Sessao = {
  usuarioId: string
  email: string | null
}

function paraSessao(s: Session | null): Sessao | null {
  return s ? { usuarioId: s.user.id, email: s.user.email ?? null } : null
}

function mensagemDeErro(erro: AuthError): string {
  switch (erro.code) {
    case 'invalid_credentials':
      return 'E-mail ou senha incorretos.'
    case 'email_not_confirmed':
      return 'Confirme o seu e-mail antes de entrar (veja a mensagem que enviamos).'
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
      return 'Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.'
    case 'user_banned':
      return 'Este acesso está bloqueado. Procure a secretaria do Conselho.'
    default:
      return 'Não foi possível entrar agora. Verifique a internet e tente de novo.'
  }
}

export async function entrarComEmail(email: string, senha: string): Promise<{ erro: string | null }> {
  const { error } = await cliente().auth.signInWithPassword({ email: email.trim(), password: senha })
  return { erro: error ? mensagemDeErro(error) : null }
}

/** Sai só deste aparelho (os outros aparelhos da pessoa continuam conectados). */
export async function sair(): Promise<void> {
  await cliente().auth.signOut({ scope: 'local' })
}

/** Sai de todos os OUTROS aparelhos (este continua conectado). */
export async function sairDosOutrosAparelhos(): Promise<{ erro: string | null }> {
  const { error } = await cliente().auth.signOut({ scope: 'others' })
  return { erro: error ? 'Não foi possível sair dos outros aparelhos agora. Tente de novo em instantes.' : null }
}

/**
 * Quanto tempo a pessoa fica conectada no aparelho (telas novas, parte 13): 30 dias; depois, entra de novo. O servidor
 * confere o mesmo prazo (interno.encerrar_sessoes_vencidas): os dois números mudam juntos.
 */
export const DIAS_CONECTADO = 30

/** Os 30 dias deste aparelho já passaram? */
export function passouDoPrazo(entrada: Date): boolean {
  return Date.now() - entrada.getTime() > DIAS_CONECTADO * 86_400_000
}

/** O conteúdo do token do login: o "amr" guarda cada jeito de entrar, com a hora. */
function conteudoDoToken(token: string): { amr?: { method?: string; timestamp?: number }[]; iat?: number } | null {
  try {
    const parte = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(atob(parte + '='.repeat((4 - (parte.length % 4)) % 4)))
  } catch {
    return null
  }
}

/** A hora da entrada, que vem no próprio token do login (a renovação do token não muda essa hora). */
function entradaNoToken(token: string): Date | null {
  const conteudo = conteudoDoToken(token)
  const horas = (conteudo?.amr ?? []).map((a) => a.timestamp).filter((t): t is number => typeof t === 'number')
  const segundos = horas.length > 0 ? Math.min(...horas) : conteudo?.iat
  return typeof segundos === 'number' ? new Date(segundos * 1000) : null
}

/** A pessoa entrou neste aparelho com a digital (#99), e não com a senha? Quem confirma é o banco (confirmar_digital). */
export async function entrouComDigital(): Promise<boolean> {
  const { data } = await cliente().auth.getSession()
  return Boolean(data.session && conteudoDoToken(data.session.access_token)?.amr?.some((a) => a.method === 'passkey'))
}

/** Quando a pessoa entrou neste aparelho (a senha, ou outro jeito de entrar). */
export async function entrouEm(): Promise<Date | null> {
  const { data } = await cliente().auth.getSession()
  return data.session ? entradaNoToken(data.session.access_token) : null
}

const VENCEU = 'comep:sessao-venceu'

// O fim da sessão não diz o motivo, e o token já foi apagado: a hora da entrada fica na memória para a tela de entrar saber
// se foram os 30 dias, tenha o aplicativo saído sozinho ou o servidor encerrado a sessão antes (#206). Tudo desde a carga da
// página: ao abrir o sistema com a sessão já encerrada, o cliente do Supabase apaga o token vencido do aparelho antes das telas.
if (bancoConfigurado) {
  let entrada: Date | null = null
  try {
    // onde o cliente do Supabase guarda a sessão (o nome padrão dele)
    const guardada = localStorage.getItem(`sb-${new URL(import.meta.env.VITE_SUPABASE_URL ?? '').hostname.split('.')[0]}-auth-token`)
    if (guardada) entrada = entradaNoToken((JSON.parse(guardada) as Session).access_token)
  } catch {
    // sem armazenamento: só não mostra o aviso na tela de entrar
  }
  cliente().auth.onAuthStateChange((evento, s) => {
    if (s) entrada = entradaNoToken(s.access_token)
    try {
      if (s) sessionStorage.removeItem(VENCEU)
      else if (evento === 'SIGNED_OUT' && entrada && passouDoPrazo(entrada)) sessionStorage.setItem(VENCEU, '1')
    } catch {
      // idem
    }
  })
}

/** A última sessão deste aparelho terminou pelos 30 dias? Responde uma vez só: a tela de entrar avisa e esquece. */
export function sessaoVenceu(): boolean {
  try {
    const venceu = sessionStorage.getItem(VENCEU) === '1'
    sessionStorage.removeItem(VENCEU)
    return venceu
  } catch {
    return false
  }
}

export async function sessaoAtual(): Promise<Sessao | null> {
  const { data } = await cliente().auth.getSession()
  return paraSessao(data.session)
}

/**
 * Avisa sempre que a pessoa entra ou sai. Devolve uma função para parar de escutar. `encerrou`: a sessão acabou de
 * verdade; a sessão nula sem isso pode ser só o aplicativo aberto sem internet, que volta sozinho com a rede.
 */
export function aoMudarSessao(callback: (sessao: Sessao | null, encerrou: boolean) => void): () => void {
  const { data } = cliente().auth.onAuthStateChange((evento, s) => {
    // Não chamar o banco aqui dentro (recomendação do Supabase): só repassa a sessão.
    callback(paraSessao(s), evento === 'SIGNED_OUT')
  })
  return () => data.subscription.unsubscribe()
}
